import {
  type Config,
  type Connector,
  ConnectorAlreadyConnectedError,
  type Storage,
} from "@wagmi/core";
import {
  getConnectorClient,
  signMessage,
  signTypedData,
  switchChain,
} from "@wagmi/core/actions";
import {
  Context,
  Duration,
  Array as EArray,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Schema,
  type Scope,
  Semaphore,
} from "effect";
import {
  type Address,
  type Client,
  type Hash,
  type Hex,
  MethodNotFoundRpcError,
  MethodNotSupportedRpcError,
} from "viem";
import { sendTransaction } from "viem/actions";

import type {
  WalletConnectInput,
  WalletDisconnectInput,
  WalletSignMessageInput,
  WalletSignTypedDataInput,
  WalletSwitchChainInput,
} from "../../wallet-commands.ts";
import type { WalletEvmTransactionInput } from "../../wallet-transactions.ts";
import { connectedStorageKey } from "../adapters/cardano/cardano-connector-meta.ts";
import { sharedProvider } from "../adapters/evm/injected-connector.ts";
import { canDisconnect } from "../runtime/capabilities.ts";

export class WagmiOperationsError extends Schema.TaggedError<
  WagmiOperationsError,
  { readonly brand: unique symbol }
>()("WagmiOperationsError", {
  cause: Schema.Defect(),
  operation: Schema.Literals([
    "connect",
    "disconnect",
    "send-transaction",
    "sign-message",
    "sign-typed-data",
    "switch-chain",
  ]),
}) {}

class WagmiStorageError extends Schema.TaggedError<
  WagmiStorageError,
  { readonly brand: unique symbol }
>()("WagmiStorageError", { cause: Schema.Defect() }) {}

/** The wallet was not connected here before, or cannot connect by itself. */
class WalletNotRestored extends Schema.TaggedError<
  WalletNotRestored,
  { readonly brand: unique symbol }
>()("WalletNotRestored", {}) {}
const notRestored = WalletNotRestored.make({});

/** How long a wallet has to answer what the user did not ask it for. */
export const answerLimit = Duration.seconds(5);

export type WalletRestore = Readonly<{
  /** Whether one connected in the end: a late one, or none. */
  settled: Effect.Effect<boolean>;
  /** The wallets that may connect without the user choosing them. */
  offered: ReadonlyArray<Connector>;
}>;

type ConnectionOwner = {
  /** The latest connect: another one, or a restored wallet, interrupts it. */
  connecting: Fiber.Fiber<unknown, WagmiOperationsError> | undefined;
  /** The restore, until the user's own choice ends it. */
  restoring: Fiber.Fiber<boolean> | undefined;
  readonly connectors: Map<Connector, () => void>;
};

const connectionOwners = new WeakMap<Config, ConnectionOwner>();

const connectionOwner = (config: Config) => {
  const current = connectionOwners.get(config);
  if (current) return current;
  const owner: ConnectionOwner = {
    connecting: undefined,
    restoring: undefined,
    connectors: new Map(),
  };
  connectionOwners.set(config, owner);
  return owner;
};

const detachCoreListeners = (config: Config, connector: Connector) => {
  const events = config._internal.events;
  // oxlint-disable-next-line typescript/unbound-method -- wagmi's core listeners are plain functions that never read `this`
  connector.emitter.off("connect", events.connect);
  // oxlint-disable-next-line typescript/unbound-method -- wagmi's core listeners are plain functions that never read `this`
  connector.emitter.off("change", events.change);
  // oxlint-disable-next-line typescript/unbound-method -- wagmi's core listeners are plain functions that never read `this`
  connector.emitter.off("disconnect", events.disconnect);
};

const ownConnector = (config: Config, connector: Connector) => {
  const owner = connectionOwner(config);
  detachCoreListeners(config, connector);
  if (owner.connectors.has(connector)) return;
  const events = config._internal.events;
  // Native approvals carry connector identity, not request identity. Only the
  // connector whose Promise we accepted may publish account or session changes.
  const onChange: typeof events.change = (data) => {
    if (config.state.current === connector.uid) events.change(data);
  };
  const onDisconnect: typeof events.disconnect = (data) => {
    if (config.state.current !== connector.uid) return;
    events.disconnect(data);
    detachCoreListeners(config, connector);
  };
  connector.emitter.on("change", onChange);
  connector.emitter.on("disconnect", onDisconnect);
  owner.connectors.set(connector, () => {
    connector.emitter.off("change", onChange);
    connector.emitter.off("disconnect", onDisconnect);
    detachCoreListeners(config, connector);
  });
};

export const ownWagmiConnections = (config: Config) => {
  for (const connector of config.connectors) ownConnector(config, connector);
  const unsubscribe = config._internal.connectors.subscribe((connectors) => {
    for (const connector of connectors) ownConnector(config, connector);
  });
  return () => {
    unsubscribe();
    const owner = connectionOwners.get(config);
    owner?.connectors.forEach((dispose) => dispose());
    connectionOwners.delete(config);
  };
};

type HeldConnection = Readonly<{
  accounts: readonly [Address, ...Address[]];
  chainId: number;
  connector: Connector;
}>;

const connectedWallets = ({ state }: Config): ReadonlyArray<Connector> =>
  Array.from(state.connections.values(), ({ connector }) => connector);

/** Uses wagmi's storage; without a working one nothing is remembered. */
const withStorage = <A>(
  { storage }: Config,
  use: (storage: Storage) => A | Promise<A>
) =>
  storage === null
    ? Effect.succeedNone
    : Effect.tryPromise({
        try: async () => use(storage),
        catch: (cause) => WagmiStorageError.make({ cause }),
      }).pipe(
        Effect.tapError((cause) =>
          Effect.logWarning("Wallet storage failed").pipe(
            Effect.annotateLogs({ cause })
          )
        ),
        Effect.option
      );

/**
 * Marks a wallet whose connection the widget ended, so `restore` leaves it
 * alone until the user connects it again. wagmi's `injected` reads and writes
 * the same marker for its own wallets.
 */
const endedKey = ({ id }: Pick<Connector, "id">) => `${id}.disconnected`;

/** Marks `wallets`, but for those the user could never connect again here. */
const markEnded = (storage: Storage, wallets: ReadonlyArray<Connector>) =>
  Promise.all(
    wallets
      .filter(canDisconnect)
      .map(async (wallet) => storage.setItem(endedKey(wallet), true))
  );

/**
 * Set by the user's Disconnect until they connect a wallet: no wallet of
 * theirs connects by itself meanwhile, whatever the extensions approved.
 */
const loggedOutKey = "loggedOut";

/**
 * The wallets the last page had connected. wagmi reads them after the config
 * is made, and an unreadable store never reports back: `deadline` ends the wait.
 */
const storedWallets = Effect.fn("storedWallets")(function* (
  config: Config,
  deadline: Effect.Effect<void>
) {
  if (config.storage === null) return [];
  // wagmi's own type for its store resolves to `never`.
  const store: {
    readonly persist: {
      readonly hasHydrated: () => boolean;
      readonly onFinishHydration: (listener: () => void) => () => void;
    };
  } = config._internal.store;
  const { persist } = store;
  yield* Effect.callback<void>((resume) => {
    if (persist.hasHydrated()) return resume(Effect.void);
    const stop = persist.onFinishHydration(() => resume(Effect.void));
    return Effect.sync(stop);
  }).pipe(Effect.raceFirst(deadline));
  return connectedWallets(config);
});

/**
 * Makes `connection` the only one, and its wallet the one used last. `rival`,
 * the connect or restore still waiting for another wallet, ends.
 */
const hold = (
  config: Config,
  connection: HeldConnection,
  rival: Fiber.Fiber<unknown, unknown> | undefined
) =>
  Effect.suspend(() => {
    const { connector } = connection;
    const replaced = connectedWallets(config).filter(
      ({ id }) => id !== connector.id
    );
    config.setState((state) => ({
      ...state,
      connections: new Map([[connector.uid, connection]]),
      current: connector.uid,
      status: "connected",
    }));
    rival?.interruptUnsafe();
    return withStorage(config, async (storage) => {
      await storage.setItem("recentConnectorId", connector.id);
      await storage.removeItem(endedKey(connector));
      await markEnded(storage, replaced);
    });
  }).pipe(Effect.uninterruptible);

/**
 * The client for one send, asked nothing more once the wallet refused. viem
 * would ask again with `wallet_sendTransaction` after some refusals and tell
 * only the second answer: a transaction the node already knows then reads as
 * not sent, and WalletConnect asks a public node instead of the wallet. Only a
 * wallet that lacks `eth_sendTransaction` is asked with the other method.
 */
const firstRefusalDecides = <C extends Pick<Client, "request">>(
  client: C
): C => {
  let refusal: { readonly cause: unknown } | undefined;
  return {
    ...client,
    request: new Proxy(client.request, {
      apply: async (request, self, args): Promise<unknown> => {
        if (refusal) throw refusal.cause;
        try {
          return await Reflect.apply(request, self, args);
        } catch (cause) {
          const lacksMethod =
            cause instanceof MethodNotFoundRpcError ||
            cause instanceof MethodNotSupportedRpcError;
          if (!lacksMethod) refusal = { cause };
          throw cause;
        }
      },
    }),
  };
};

/** Another wallet was chosen or this one disconnected: a late answer is moot. */
const endRestore = ({ restoring }: ConnectionOwner) =>
  restoring ? Fiber.interrupt(restoring) : Effect.void;

export const wagmiOperations = {
  connect: Effect.fn("connect")(function* (
    config: Config,
    {
      background = false,
      ...input
    }: WalletConnectInput & {
      /**
       * The user did not ask for it: the pages go on without the answer, and
       * of it and a late restore the first to connect is kept.
       */
      readonly background?: boolean;
    }
  ): Effect.fn.Return<
    { readonly accounts: readonly Address[]; readonly chainId: number },
    WagmiOperationsError
  > {
    const owner = connectionOwner(config);
    if (config.state.current === input.connector.uid) {
      return yield* WagmiOperationsError.make({
        cause: new ConnectorAlreadyConnectedError(),
        operation: "connect",
      });
    }

    if (!background) yield* endRestore(owner);
    const previous = owner.connecting;
    const attempt = yield* Effect.gen(function* () {
      // Uninterruptible: a third connect waits for both to end.
      if (previous)
        yield* Fiber.interrupt(previous).pipe(Effect.uninterruptible);
      for (const connector of config.connectors)
        ownConnector(config, connector);
      ownConnector(config, input.connector);
      if (!background)
        config.setState((state) => ({ ...state, status: "connecting" }));
      input.connector.emitter.emit("message", { type: "connecting" });
      // Wagmi's connect action commits after awaiting the non-abortable SDK
      // Promise. Await the connector directly so cancellation precedes all
      // connection state writes and listener ownership stays here.
      const result = yield* Effect.tryPromise({
        try: () =>
          input.connector.connect({
            chainId: input.chainId,
            withCapabilities: false,
          }),
        catch: (cause) =>
          WagmiOperationsError.make({ cause, operation: "connect" }),
      });
      const accounts = result.accounts;
      // Wagmi records a connection only with at least one account.
      if (!EArray.isReadonlyArrayNonEmpty(accounts)) {
        return yield* WagmiOperationsError.make({
          cause: new Error("Connector returned no accounts"),
          operation: "connect",
        });
      }
      yield* hold(
        config,
        { accounts, chainId: result.chainId, connector: input.connector },
        owner.restoring
      );
      if (!background)
        yield* withStorage(config, (storage) =>
          storage.removeItem(loggedOutKey)
        );
      return result;
    }).pipe(
      Effect.ensuring(
        Effect.sync(() =>
          config.setState((state) => ({
            ...state,
            status: state.current ? "connected" : "disconnected",
          }))
        )
      ),
      Effect.forkChild({ startImmediately: true })
    );
    owner.connecting = attempt;
    return yield* Fiber.join(attempt).pipe(
      Effect.onInterrupt(() => Fiber.interrupt(attempt))
    );
  }),
  /**
   * Ends the connection of `connector`. Without it the user logs out: every
   * connection ends, and none is restored until they connect again. The widget
   * lets go of the wallet first, so a wallet or relay that fails or never
   * answers changes nothing for the user; that is only logged.
   */
  disconnect: Effect.fn("disconnect")(function* (
    config: Config,
    { connector }: WalletDisconnectInput = {}
  ): Effect.fn.Return<void> {
    yield* endRestore(connectionOwner(config));
    const ended = connectedWallets(config).filter(
      ({ uid }) => connector === undefined || uid === connector.uid
    );
    if (ended.length === 0) return;
    config.setState((state) => ({
      ...state,
      connections: new Map(),
      current: null,
      status: "disconnected",
    }));
    // Written before the wallets answer: by then another one can be connected.
    yield* withStorage(config, (storage) =>
      Promise.all([
        markEnded(storage, ended),
        ...(connector === undefined
          ? [
              storage.removeItem("recentConnectorId"),
              storage.setItem(loggedOutKey, true),
            ]
          : []),
      ])
    );
    yield* Effect.forEach(
      ended,
      (wallet) =>
        Effect.tryPromise({
          try: () => wallet.disconnect(),
          catch: (cause) =>
            WagmiOperationsError.make({ cause, operation: "disconnect" }),
        }).pipe(
          Effect.timeout(answerLimit),
          Effect.catch((cause) =>
            Effect.logWarning("The wallet was not told to disconnect").pipe(
              Effect.annotateLogs({ cause, connectorId: wallet.id })
            )
          )
        ),
      { concurrency: "unbounded", discard: true }
    );
  }),
  /**
   * Restores the wallet used last without asking the user. When none is known,
   * or the widget no longer offers it, every wallet is asked at once and the
   * first to connect is kept, so a silent one holds up nobody. After
   * `answerLimit` the start goes on: a wallet that answers later still
   * connects, until `connect` or `disconnect` decides otherwise. After a
   * logout only the wallets the user cannot disconnect are asked. A last
   * Cardano wallet not offered yet is waited for until `lateListing` ends.
   */
  restore: Effect.fn("restore")(function* (
    config: Config,
    lateListing: Effect.Effect<void>
  ): Effect.fn.Return<WalletRestore, never, Scope.Scope> {
    const owner = connectionOwner(config);
    // One limit for all the start waits for.
    const deadline = yield* Effect.sleep(answerLimit).pipe(
      Effect.forkScoped({ startImmediately: true }),
      Effect.map(Fiber.join)
    );
    for (const connector of config.connectors) ownConnector(config, connector);
    // The last page's connections, whose connectors are gone.
    const stored = yield* storedWallets(config, deadline);
    config.setState((state) => ({
      ...state,
      connections: new Map(),
      current: null,
      status: "disconnected",
    }));

    // Connectors can share one extension or WalletConnect provider: those
    // take turns, and once one connected the others leave it alone.
    const turns = new Map<unknown, Semaphore.Semaphore>();
    const taken = new Set<unknown>();
    const turnOf = (provider: unknown) => {
      const turn = turns.get(provider) ?? Semaphore.makeUnsafe(1);
      turns.set(provider, turn);
      return turn;
    };
    const answer = <A>(ask: () => Promise<A>) =>
      Effect.tryPromise({ try: ask, catch: () => notRestored });
    const restoreFrom = Effect.fnUntraced(function* (connector: Connector) {
      const ended = yield* withStorage(config, (storage) =>
        storage.getItem(endedKey(connector))
      );
      if (canDisconnect(connector) && Option.exists(ended, Boolean))
        return yield* notRestored;
      if (!(yield* answer(() => connector.isAuthorized())))
        return yield* notRestored;
      const provider = yield* answer(() => connector.getProvider()).pipe(
        Effect.map(sharedProvider)
      );
      if (!provider) return yield* notRestored;
      return yield* Effect.gen(function* () {
        if (taken.has(provider)) return yield* notRestored;
        const { accounts, chainId } = yield* answer(() =>
          connector.connect({ isReconnecting: true })
        );
        if (!EArray.isReadonlyArrayNonEmpty(accounts))
          return yield* notRestored;
        taken.add(provider);
        return { accounts, chainId, connector };
      }).pipe(turnOf(provider).withPermits(1));
    });

    const lastId = yield* withStorage(config, (storage) =>
      storage.getItem("recentConnectorId")
    );
    const loggedOut = yield* withStorage(config, (storage) =>
      storage.getItem(loggedOutKey)
    );
    const offeredNow = () =>
      Option.exists(loggedOut, Boolean)
        ? config.connectors.filter((connector) => !canDisconnect(connector))
        : config.connectors;
    const lastOffered = () =>
      offeredNow().filter(({ id }) => Option.contains(lastId, id));
    // An earlier version kept several connections: only one goes on.
    const retireOthers = (kept: string) =>
      withStorage(config, (storage) =>
        markEnded(
          storage,
          stored.filter(({ id }) => id !== kept)
        )
      );
    const restoring = yield* Effect.gen(function* () {
      if (lastOffered().length === 0) {
        const wasCardano = yield* withStorage(config, (storage) =>
          Option.match(Option.flatMap(lastId, Option.fromNullishOr), {
            onNone: () => null,
            onSome: (id) => storage.getItem(connectedStorageKey(id)),
          })
        );
        if (Option.exists(wasCardano, Boolean)) yield* lateListing;
      }
      const last = lastOffered();
      for (const { id } of last) yield* retireOthers(id);
      return yield* Effect.raceAll([
        ...(last.length > 0 ? last : offeredNow()).map(restoreFrom),
        // A race without contenders never ends.
        Effect.fail(notRestored),
      ]);
    }).pipe(
      Effect.flatMap((connection) =>
        // Only what the user did not ask for can still be connecting.
        hold(config, connection, owner.connecting).pipe(
          Effect.andThen(retireOthers(connection.connector.id))
        )
      ),
      Effect.as(true),
      Effect.orElseSucceed(() => false),
      Effect.forkScoped({ startImmediately: true })
    );
    owner.restoring = restoring;
    const settled = Fiber.await(restoring).pipe(
      Effect.map((exit) => Exit.isSuccess(exit) && exit.value)
    );
    yield* Effect.raceFirst(settled, deadline);
    return { settled, offered: offeredNow() };
  }),
  sendTransaction: Effect.fn("sendTransaction")(function* (
    config: Config,
    { chainId, connector, ...transaction }: WalletEvmTransactionInput
  ): Effect.fn.Return<Hash, WagmiOperationsError> {
    return yield* Effect.tryPromise({
      // As wagmi's own action, which takes no client.
      try: async () => {
        const client = await getConnectorClient(config, {
          account: transaction.account,
          assertChainId: false,
          chainId,
          connector,
        });
        return sendTransaction(firstRefusalDecides(client), {
          ...transaction,
          assertChainId: chainId !== undefined,
        });
      },
      catch: (cause) =>
        WagmiOperationsError.make({ cause, operation: "send-transaction" }),
    });
  }),
  signMessage: Effect.fn("signMessage")(function* (
    config: Config,
    input: WalletSignMessageInput
  ): Effect.fn.Return<Hex, WagmiOperationsError> {
    return yield* Effect.tryPromise({
      try: () => signMessage(config, input),
      catch: (cause) =>
        WagmiOperationsError.make({ cause, operation: "sign-message" }),
    });
  }),
  signTypedData: Effect.fn("signTypedData")(function* (
    config: Config,
    input: WalletSignTypedDataInput
  ): Effect.fn.Return<Hex, WagmiOperationsError> {
    return yield* Effect.tryPromise({
      try: () => signTypedData(config, input),
      catch: (cause) =>
        WagmiOperationsError.make({ cause, operation: "sign-typed-data" }),
    });
  }),
  switchChain: Effect.fn("switchChain")(function* (
    config: Config,
    input: WalletSwitchChainInput
  ): Effect.fn.Return<{ readonly id: number }, WagmiOperationsError> {
    return yield* Effect.tryPromise({
      try: () => switchChain(config, input),
      catch: (cause) =>
        WagmiOperationsError.make({ cause, operation: "switch-chain" }),
    });
  }),
};

export type WagmiOperationsService = typeof wagmiOperations;

export class WagmiOperations extends Context.Service<
  WagmiOperations,
  WagmiOperationsService
>()(
  "@stakekit/widget/services/wallet/internal/platform/wagmi-operations/WagmiOperations"
) {
  static readonly layer = Layer.succeed(
    WagmiOperations,
    WagmiOperations.of(wagmiOperations)
  );
}
