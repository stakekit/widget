import { Effect, Option, Queue, Schema, type Scope } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";

import { MemoryStorage } from "../../src/services/persistence/page-storage.ts";
import {
  makeWalletConnectPresentation,
  type WalletConnectModal,
  type WalletConnectPresentation,
} from "../../src/services/wallet/internal/platform/wallet-connect-presentation.ts";
import {
  makeWalletConnectProtocol,
  type WalletConnectNamespace,
  WalletConnectNamespaceSchema,
  type WalletConnectProtocol,
  type WalletConnectSignClient,
  WalletConnectTopic,
  walletConnectSessionOwners,
  subscribeSessionEvents,
} from "../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import type { WalletIntegrationError } from "../../src/services/wallet/wallet-errors.ts";
import type { WalletModal } from "../../src/services/wallet/wallet-modal.ts";
import { makeEvents } from "./wallet-sdk-fakes.ts";

type ConnectInput = Parameters<WalletConnectSignClient["connect"]>[0];
type RequestInput = Parameters<WalletConnectSignClient["request"]>[0];

/**
 * For tests whose subject must never reach WalletConnect (connector
 * construction, signing through other transports). Any use is a defect.
 */
export const unusedWalletConnectProtocol: WalletConnectProtocol = {
  connect: () => Effect.die(new Error("Unexpected WalletConnect proposal")),
  sessions: () => Effect.die(new Error("Unexpected WalletConnect sessions")),
  request: () => Effect.die(new Error("Unexpected WalletConnect request")),
  disconnect: () =>
    Effect.die(new Error("Unexpected WalletConnect disconnect")),
  subscribe: () => {
    throw new Error("Unexpected WalletConnect subscription");
  },
};

/** A stored session in the shape `SignClient.session.getAll()` returns. */
export const walletConnectSession = (input: {
  readonly topic: string;
  readonly namespace: string;
  readonly accounts: ReadonlyArray<string>;
  readonly methods?: ReadonlyArray<string>;
  /** What the wallet may emit. Defaults to its account changes. */
  readonly events?: ReadonlyArray<string>;
  /** Seconds since epoch. Defaults to 2100-01-01. */
  readonly expiry?: number;
}) => ({
  topic: input.topic,
  expiry: input.expiry ?? 4_102_444_800,
  namespaces: {
    [input.namespace]: {
      accounts: [...input.accounts],
      methods: [...(input.methods ?? [])],
      events: [...(input.events ?? ["accountsChanged"])],
    },
  },
});

const decodeTopic = Schema.decodeUnknownOption(
  Schema.Struct({ topic: Schema.String })
);
const toTopic = Schema.decodeSync(WalletConnectTopic);
const decodeNamespaced = Schema.decodeUnknownOption(
  Schema.Struct({
    topic: Schema.String,
    namespaces: Schema.Record(Schema.String, Schema.Unknown),
  })
);
/** The events the wallet approved, which are all the SDK lets it emit. */
const decodeApprovedEvents = Schema.decodeUnknownOption(
  Schema.Struct({
    namespaces: Schema.Record(
      Schema.String,
      Schema.Struct({ events: Schema.Array(Schema.String) })
    ),
  })
);
const decodeNamespace = Schema.decodeUnknownOption(
  WalletConnectNamespaceSchema
);

export type FakeSignClient = Readonly<{
  client: WalletConnectSignClient;
  state: {
    /** Raw stored sessions; may contain malformed entries. */
    sessions: ReadonlyArray<unknown>;
    readonly proposals: Array<ConnectInput>;
    readonly requests: Array<RequestInput>;
    readonly disconnects: Array<string>;
    respond: (input: RequestInput) => Promise<unknown>;
  };
  /** Listeners left on the SDK's session events. */
  sessionListeners: () => number;
  /** Approves the oldest unsettled proposal and persists its session. */
  approve: (session: unknown) => void;
  /** Rejects the oldest unsettled proposal. */
  reject: (cause: unknown) => void;
  /** Simulates a wallet-side `session_delete` for `topic`. */
  end: (topic: string) => void;
  /** Simulates the wallet's `accountsChanged` event on `topic`, if approved. */
  changeAccounts: (
    topic: string,
    chainId: string,
    addresses: ReadonlyArray<string>
  ) => void;
  /** Simulates a `session_update` that stored `session` in place of its topic's. */
  update: (session: unknown) => void;
}>;

/**
 * In-memory stand-in for `@walletconnect/sign-client`. Proposal `n` emits
 * `wc:proposal-<n>@2?...` and waits for `approve`/`reject`.
 */
export const makeFakeSignClient = (
  options: {
    // Forwarded from fixtures' own optional options.
    readonly sessions?: ReadonlyArray<unknown> | undefined;
    readonly request?: ((input: RequestInput) => Promise<unknown>) | undefined;
  } = {}
): FakeSignClient => {
  /** The SDK's own emitter, over its event shapes. */
  const events = makeEvents();
  const pending: Array<PromiseWithResolvers<unknown>> = [];
  const state: FakeSignClient["state"] = {
    sessions: options.sessions ?? [],
    proposals: [],
    requests: [],
    disconnects: [],
    respond:
      options.request ??
      (async (input) => {
        throw new Error(`Unexpected request ${input.request.method}`);
      }),
  };
  const removeSession = (topic: string) => {
    state.sessions = state.sessions.filter((session) =>
      Option.match(decodeTopic(session), {
        onNone: () => true,
        onSome: (stored) => stored.topic !== topic,
      })
    );
  };
  const nextApproval = () => {
    const approval = pending.shift();
    if (!approval) throw new Error("No pending WalletConnect proposal");
    return approval;
  };
  return {
    client: {
      connect: async (input) => {
        state.proposals.push(input);
        const approval = Promise.withResolvers<unknown>();
        pending.push(approval);
        return {
          uri: `wc:proposal-${state.proposals.length}@2?relay-protocol=irn&symKey=00`,
          approval: () => approval.promise,
        };
      },
      sessions: () => state.sessions,
      request: (input) => {
        state.requests.push(input);
        return state.respond(input);
      },
      disconnect: async (topic) => {
        state.disconnects.push(topic);
        removeSession(topic);
      },
      subscribe: (listener) => subscribeSessionEvents(events, listener),
    },
    state,
    sessionListeners: events.count,
    approve: (session) => {
      const approval = nextApproval();
      state.sessions = [...state.sessions, session];
      approval.resolve(session);
    },
    reject: (cause) => nextApproval().reject(cause),
    end: (topic) => {
      removeSession(topic);
      events.emit("session_delete", { id: 1, topic });
    },
    changeAccounts: (topic, chainId, accounts) => {
      const approved = state.sessions
        .filter(
          (session) =>
            Option.getOrUndefined(decodeTopic(session))?.topic === topic
        )
        .flatMap((session) => Option.toArray(decodeApprovedEvents(session)))
        .flatMap(({ namespaces }) => Object.values(namespaces))
        .some((namespace) => namespace.events.includes("accountsChanged"));
      if (!approved) return;
      events.emit("session_event", {
        id: 1,
        topic,
        params: { chainId, event: { name: "accountsChanged", data: accounts } },
      });
    },
    update: (session) => {
      const topic = Option.getOrThrow(decodeTopic(session)).topic;
      removeSession(topic);
      state.sessions = [...state.sessions, session];
      events.emit("session_update", { id: 1, topic });
    },
  };
};

type FakeWalletConnectModal = Readonly<{
  modal: WalletConnectModal;
  /** URIs passed to `open`, in order. */
  opened: Queue.Queue<string>;
  state: { visible: string | undefined };
}>;

/** In-memory stand-in for the AppKit modal used by WalletConnectPresentation. */
const makeFakeWalletConnectModal: Effect.Effect<FakeWalletConnectModal> =
  Effect.gen(function* () {
    const opened = yield* Queue.unbounded<string>();
    const listeners = new Set<(state: unknown) => void>();
    const state: FakeWalletConnectModal["state"] = { visible: undefined };
    return {
      modal: {
        open: async ({ uri }) => {
          state.visible = uri;
          for (const listener of listeners) listener({ open: true });
          Queue.offerUnsafe(opened, uri);
        },
        close: async () => {
          state.visible = undefined;
          for (const listener of listeners) listener({ open: false });
        },
        resetWcConnection: () => {},
        subscribeState: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      },
      opened,
      state,
    };
  });

export type TestWalletConnect = Readonly<{
  signClient: FakeSignClient;
  modal: FakeWalletConnectModal;
  presentation: WalletConnectPresentation;
  protocol: WalletConnectProtocol;
  /** The page storage; pass it to another call to model a reload. */
  store: WalletConnectTestStore;
  /** How many times the protocol loaded its SignClient. */
  clientLoads: () => number;
}>;

/**
 * The real WalletConnectPresentation + WalletConnectProtocol over fake AppKit
 * and SignClient SDKs. Requires `WalletModal` (provide `WalletModal.layer`).
 *
 * `store` is the browser storage of the page. Share one store between two
 * calls to model a reload. Without one, a fresh store is used, and initial
 * fake-client sessions count as approved during an earlier page load for
 * their first namespace. `loadClient` replaces handing out `signClient.client`.
 */
export const makeTestWalletConnect = (
  signClient: FakeSignClient = makeFakeSignClient(),
  options: {
    readonly store?: WalletConnectTestStore;
    readonly loadClient?: Effect.Effect<
      WalletConnectSignClient,
      WalletIntegrationError
    >;
  } = {}
): Effect.Effect<TestWalletConnect, never, Scope.Scope | WalletModal> =>
  Effect.gen(function* () {
    const modal = yield* makeFakeWalletConnectModal;
    const presentation = yield* makeWalletConnectPresentation(
      Effect.succeed(modal.modal),
      // Tests never follow deep links out of the page.
      () => {}
    );
    const store =
      options.store ??
      (yield* makeWalletConnectTestStore(
        // Each seeded session is owned by its first namespace key
        // (`cosmos`, `cosmos:cosmoshub-4`).
        Object.fromEntries(
          signClient.state.sessions.flatMap((session) =>
            Option.toArray(decodeNamespaced(session)).flatMap(
              ({ topic, namespaces }) =>
                Object.keys(namespaces)
                  .flatMap((key) =>
                    Option.toArray(decodeNamespace(key.split(":")[0]))
                  )
                  .slice(0, 1)
                  .map((namespace) => [topic, namespace] as const)
            )
          )
        )
      ));
    let loads = 0;
    const protocol = yield* makeWalletConnectProtocol({
      loadClient: Effect.suspend(() => {
        loads += 1;
        return options.loadClient ?? Effect.sync(() => signClient.client);
      }),
      presentation,
      storedKeys: store.keys,
    }).pipe(Effect.provideService(KeyValueStore.KeyValueStore, store.items));
    return {
      signClient,
      modal,
      presentation,
      protocol,
      store,
      clientLoads: () => loads,
    };
  });

type WalletConnectTestStore = Readonly<{
  items: KeyValueStore.KeyValueStore;
  keys: () => ReadonlyArray<string>;
  /** The namespace each topic was approved for. */
  owners: ReturnType<typeof walletConnectSessionOwners>;
}>;

/**
 * In-memory page storage. `approved` models sessions approved during an
 * earlier page load: topic → namespace it was proposed for. They expire at
 * `expiry`, in seconds since epoch; by default in 2100.
 */
export const makeWalletConnectTestStore = (
  approved: Readonly<Record<string, WalletConnectNamespace>> = {},
  expiry = 4_102_444_800
) =>
  Effect.gen(function* () {
    const storage = new MemoryStorage();
    const items = yield* KeyValueStore.KeyValueStore.pipe(
      Effect.provide(KeyValueStore.layerStorage(() => storage))
    );
    const keys = () =>
      Array.from(
        { length: storage.length },
        (_, index) => storage.key(index) ?? ""
      );
    const owners = walletConnectSessionOwners(items, keys);
    for (const [topic, namespace] of Object.entries(approved))
      yield* owners
        .set(toTopic(topic), { expiry, namespace })
        .pipe(Effect.orDie);
    return { items, keys, owners } satisfies WalletConnectTestStore;
  });
