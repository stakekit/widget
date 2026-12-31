import type { ChainNamespace } from "@reown/appkit/networks";
import {
  Clock,
  Context,
  Effect,
  Fiber,
  FiberSet,
  Layer,
  Option,
  Schema,
  type Scope,
  Semaphore,
  Stream,
  SubscriptionRef,
  Struct,
} from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";

import { config } from "../../../../shared/config/widget-defaults.ts";
import {
  pageKeyValueStoreLayer,
  pageStoreKeys,
} from "../../../persistence/page-storage.ts";
import {
  isClosedConnectMessage,
  isWalletRejection,
} from "../../wallet-cancellation.ts";
import { WalletIntegrationError } from "../../wallet-errors.ts";
import { WalletModal } from "../../wallet-modal.ts";
import {
  asWalletRejection,
  isWordedDecline,
} from "../adapters/wallet-decline.ts";
import { walletAppChoice } from "./wallet-connect-deep-link.ts";
import { memoizeForPage } from "./wallet-connect-page-clients.ts";
import {
  makeWalletConnectConnection,
  type WalletConnectConnection,
  type WalletConnectPresentation,
  WalletConnectPresentationPlatform,
} from "./wallet-connect-presentation.ts";
import {
  walletConnectStorage,
  walletConnectStoragePrefixes,
} from "./wallet-storage.ts";

export const WalletConnectNamespaceSchema = Schema.Literals([
  "solana",
  "stellar",
  "tron",
  "cosmos",
  "polkadot",
]);
export type WalletConnectNamespace = typeof WalletConnectNamespaceSchema.Type;

/** A WalletConnect session topic. */
export const WalletConnectTopic = Schema.String.pipe(
  Schema.brand("WalletConnectTopic")
);
export type WalletConnectTopic = typeof WalletConnectTopic.Type;

/** CAIP-2 chain id: `<namespace>:<reference>`. */
export const CaipChainId = Schema.String.check(
  Schema.isPattern(/^[-a-z0-9]{3,8}:[-_a-zA-Z0-9]{1,32}$/)
).pipe(Schema.brand("CaipChainId"));
export type CaipChainId = typeof CaipChainId.Type;

/** CAIP-10 account id: `<namespace>:<chain reference>:<address>`. */
export const CaipAccountId = Schema.String.check(
  Schema.isPattern(/^[-a-z0-9]{3,8}:[-_a-zA-Z0-9]{1,32}:[-.%a-zA-Z0-9]{1,128}$/)
).pipe(Schema.brand("CaipAccountId"));
export type CaipAccountId = typeof CaipAccountId.Type;

const decodeCaipChainId = Schema.decodeOption(CaipChainId);

/** The CAIP-2 id of `reference` in `namespace`, if it is well-formed. */
export const caipChainId = (
  namespace: WalletConnectNamespace,
  reference: string
): Option.Option<CaipChainId> => decodeCaipChainId(`${namespace}:${reference}`);

/** The bare addresses of `accounts` on `chainId`, in order. */
export const caipAddresses = (
  accounts: ReadonlyArray<CaipAccountId>,
  chainId: CaipChainId
): ReadonlyArray<string> =>
  accounts.flatMap((account) =>
    account.startsWith(`${chainId}:`) ? [account.slice(chainId.length + 1)] : []
  );

export type WalletConnectProposal = Readonly<{
  namespace: WalletConnectNamespace;
  chains: readonly [CaipChainId, ...CaipChainId[]];
  /** Empty: the namespace is proposed through optionalNamespaces only. */
  requiredMethods: ReadonlyArray<string>;
  optionalMethods?: ReadonlyArray<string>;
  events?: ReadonlyArray<string>;
  /** Events a wallet may leave out and still satisfy `requiredMethods`. */
  optionalEvents?: ReadonlyArray<string>;
  /** Wallet-specific handoff for this request; not part of the pending key. */
  deepLink?: (uri: string) => string | undefined;
  /** Picks a live session to connect with instead of proposing one. */
  reuse?: (
    sessions: ReadonlyArray<WalletConnectSession>
  ) => WalletConnectSession | undefined;
}>;

/** An approved session narrowed to one namespace. */
export type WalletConnectSession = Readonly<{
  topic: WalletConnectTopic;
  namespace: WalletConnectNamespace;
  /** Accounts of `namespace` only. */
  accounts: ReadonlyArray<CaipAccountId>;
  methods: ReadonlyArray<string>;
  /** Seconds since epoch. */
  expiry: number;
  /** Wallet-declared session properties; empty when absent or malformed. */
  sessionProperties: Readonly<Record<string, string>>;
}>;

export type WalletConnectRequest<A> = Readonly<{
  topic: WalletConnectTopic;
  chainId: CaipChainId;
  method: string;
  params: unknown;
  response: Schema.Decoder<A>;
}>;

export type WalletConnectSessionListener = Readonly<{
  /** The wallet deleted or expired the session. */
  onEnded: () => void;
  /** The session's accounts now, each chain's selected account first. */
  onAccounts: (accounts: ReadonlyArray<CaipAccountId>) => void;
}>;

export type WalletConnectProtocol = Readonly<{
  /**
   * Resolves with the session `reuse` picks. Otherwise it proposes one, or
   * resumes the still-pending proposal for the same namespace and chains,
   * presents its pairing URI and resolves with the approved session. A session
   * approved for the same namespace and chains after its presentation was
   * dismissed is adopted without a new proposal. Closing the picker cancels
   * the attempt from its start, while the client still loads too.
   */
  connect: (
    proposal: WalletConnectProposal
  ) => Effect.Effect<WalletConnectSession, WalletIntegrationError>;
  /**
   * Unexpired persisted sessions this widget approved for `namespace`, with
   * their `namespace` accounts only.
   */
  sessions: (
    namespace: WalletConnectNamespace
  ) => Effect.Effect<
    ReadonlyArray<WalletConnectSession>,
    WalletIntegrationError
  >;
  /**
   * Sends a JSON-RPC request on a session and decodes its response. Wallet
   * rejections fail with a cause `isWalletRejection` recognizes.
   */
  request: <A>(
    input: WalletConnectRequest<A>
  ) => Effect.Effect<A, WalletIntegrationError>;
  /** Deletes only this topic's session. */
  disconnect: (
    topic: WalletConnectTopic
  ) => Effect.Effect<void, WalletIntegrationError>;
  /** Follows what the wallet does to `topic`. Returns the unsubscribe function. */
  subscribe: (
    topic: WalletConnectTopic,
    listener: WalletConnectSessionListener
  ) => () => void;
}>;

type ProposalNamespace = Readonly<{
  chains: ReadonlyArray<string>;
  methods: ReadonlyArray<string>;
  events: ReadonlyArray<string>;
}>;

/** The owned subset of `@walletconnect/sign-client` the protocol drives. */
export type WalletConnectSignClient = Readonly<{
  connect: (
    input: Readonly<{
      requiredNamespaces?: Readonly<Record<string, ProposalNamespace>>;
      optionalNamespaces: Readonly<Record<string, ProposalNamespace>>;
    }>
  ) => Promise<Readonly<{ uri?: string; approval: () => Promise<unknown> }>>;
  /** Raw persisted sessions. */
  sessions: () => ReadonlyArray<unknown>;
  request: (
    input: Readonly<{
      topic: string;
      chainId: string;
      request: Readonly<{ method: string; params: unknown }>;
    }>
  ) => Promise<unknown>;
  disconnect: (topic: string) => Promise<void>;
  subscribe: (
    listener: (event: WalletConnectSessionEvent) => void
  ) => () => void;
}>;

/** What a wallet did to a session. */
export type WalletConnectSessionEvent = Readonly<{
  topic: WalletConnectTopic;
}> &
  (
    | /** `session_delete` or `session_expire`. */ Readonly<{ _tag: "Ended" }>
    /** `session_update`: the stored session has its new accounts. */
    | Readonly<{ _tag: "Updated" }>
    /** An `accountsChanged` event; the stored session keeps its accounts. */
    | Readonly<{
        _tag: "AccountsChanged";
        chainId: string;
        accounts: ReadonlyArray<string>;
      }>
  );

const StoredSession = Schema.Struct({
  topic: WalletConnectTopic,
  expiry: Schema.Finite,
  namespaces: Schema.Record(Schema.String, Schema.Unknown),
  sessionProperties: Schema.optional(Schema.Unknown),
});
const SessionNamespace = Schema.Struct({
  accounts: Schema.Array(Schema.Unknown),
  methods: Schema.Array(Schema.String),
});
const decodeCaipAccount = Schema.decodeUnknownOption(CaipAccountId);
const decodeStoredSession = Schema.decodeUnknownOption(StoredSession);
const decodeSessionNamespace = Schema.decodeUnknownOption(SessionNamespace);
// Invalid SDK events are discarded: they name no session.
const decodeTopic = Schema.decodeUnknownOption(
  Schema.Struct({ topic: WalletConnectTopic })
);
// Wallets send the accounts of `chainId`, as bare or CAIP-10 addresses.
const decodeAccountsChanged = Schema.decodeUnknownOption(
  Schema.Struct({
    topic: WalletConnectTopic,
    params: Schema.Struct({
      chainId: Schema.String,
      event: Schema.Struct({
        name: Schema.Literal("accountsChanged"),
        data: Schema.Array(Schema.String),
      }),
    }),
  })
);
const decodeSessionProperties = Schema.decodeUnknownOption(
  Schema.Record(Schema.String, Schema.String)
);

const appKitNamespaces: Record<
  WalletConnectNamespace,
  ChainNamespace | undefined
> = {
  cosmos: "cosmos",
  polkadot: "polkadot",
  solana: "solana",
  // AppKit has no Stellar network; it presents its generic wallet chooser.
  stellar: undefined,
  tron: "tron",
};

const protocolError = (operation: string, cause?: unknown) =>
  new WalletIntegrationError({
    cause,
    message: "WalletConnect request failed",
    operation,
  });

/** What a wallet of any namespace answers when the user declines or resets. */
const asProtocolRejection = asWalletRejection(
  (error) =>
    isWordedDecline(error) ||
    (error.message !== undefined && isClosedConnectMessage(error.message))
);

/** The wallet's own answer to a proposal or request, unlike a client error. */
const walletAnswerError = (operation: string, answer: unknown) => {
  const cause = asProtocolRejection(answer);
  return isWalletRejection(cause)
    ? new WalletIntegrationError({
        cause,
        message: "WalletConnect request rejected",
        operation,
      })
    : protocolError(operation, answer);
};

type AccountsChanged = Extract<
  WalletConnectSessionEvent,
  { readonly _tag: "AccountsChanged" }
>;

/** `accounts` with those on the event's chain replaced by the wallet's. */
const withChangedAccounts = (
  accounts: ReadonlyArray<CaipAccountId>,
  { accounts: changed, chainId }: AccountsChanged
): ReadonlyArray<CaipAccountId> => [
  ...accounts.filter((account) => !account.startsWith(`${chainId}:`)),
  ...changed
    .map((account) =>
      account.includes(":") ? account : `${chainId}:${account}`
    )
    .filter((account) => account.startsWith(`${chainId}:`))
    .flatMap((account) => Option.toArray(decodeCaipAccount(account))),
];

/** Narrows a raw stored/approved session to `namespace`, if it has accounts. */
const toSession = (
  namespace: WalletConnectNamespace,
  value: unknown
): Option.Option<WalletConnectSession> =>
  decodeStoredSession(value).pipe(
    Option.flatMap((stored) => {
      const entries = Object.entries(stored.namespaces).flatMap(
        ([key, entry]) =>
          key === namespace || key.startsWith(`${namespace}:`)
            ? Option.toArray(decodeSessionNamespace(entry))
            : []
      );
      const accounts = entries
        .flatMap((entry) =>
          entry.accounts.flatMap((account) =>
            Option.toArray(decodeCaipAccount(account))
          )
        )
        .filter((account) => account.startsWith(`${namespace}:`));
      return accounts.length === 0
        ? Option.none()
        : Option.some({
            topic: stored.topic,
            namespace,
            accounts: [...new Set(accounts)],
            methods: [...new Set(entries.flatMap((entry) => entry.methods))],
            expiry: stored.expiry,
            sessionProperties: Option.getOrElse(
              decodeSessionProperties(stored.sessionProperties),
              () => ({})
            ),
          });
    })
  );

const storedAccounts = (
  signClient: WalletConnectSignClient,
  topic: WalletConnectTopic
): ReadonlyArray<CaipAccountId> =>
  signClient
    .sessions()
    .flatMap((value) => Option.toArray(decodeStoredSession(value)))
    .filter((stored) => stored.topic === topic)
    .flatMap((stored) => Object.values(stored.namespaces))
    .flatMap((entry) => Option.toArray(decodeSessionNamespace(entry)))
    .flatMap(({ accounts }) =>
      accounts.flatMap((account) => Option.toArray(decodeCaipAccount(account)))
    );

type SelectedAccounts = Map<WalletConnectTopic, ReadonlyArray<CaipAccountId>>;
const pageSelectedAccounts = new WeakMap<
  WalletConnectSignClient,
  SelectedAccounts
>();

/**
 * The accounts wallets selected since their sessions were stored, by topic.
 * They last as long as the page's SignClient, so it is followed from its first
 * use on, whether or not a widget is mounted. A reload starts from the stored
 * accounts again.
 */
const selectedAccounts = (
  signClient: WalletConnectSignClient
): SelectedAccounts => {
  const known = pageSelectedAccounts.get(signClient);
  if (known) return known;
  const selected: SelectedAccounts = new Map();
  pageSelectedAccounts.set(signClient, selected);
  signClient.subscribe((event) => {
    if (event._tag === "AccountsChanged") {
      const accounts =
        selected.get(event.topic) ?? storedAccounts(signClient, event.topic);
      selected.set(event.topic, withChangedAccounts(accounts, event));
    } else {
      selected.delete(event.topic);
    }
  });
  return selected;
};

const sessionOwnerKeyPrefix = `${config.appPrefix}@1//walletConnectSessionOwner/`;

const decodeOwnedTopic = Schema.decodeSync(WalletConnectTopic);

const SessionOwner = Schema.Struct({
  /** When its session expires as far as is known, in seconds since epoch. */
  expiry: Schema.Finite,
  namespace: WalletConnectNamespaceSchema,
});

/**
 * Persisted across page loads: the namespace each topic was approved for,
 * one key per topic so tabs approving concurrently never overwrite each
 * other. Sessions the SDK store holds without an owner are never restored, so
 * a page without owners need not load the SDK. `storedKeys` lists `store`.
 */
export const walletConnectSessionOwners = (
  store: KeyValueStore.KeyValueStore,
  storedKeys: () => ReadonlyArray<string>
) => {
  const owners = KeyValueStore.toSchemaStore(
    KeyValueStore.prefix(store, sessionOwnerKeyPrefix),
    SessionOwner
  );
  return {
    /** Every owned topic, those approved in another tab included. */
    topics: Effect.sync(() =>
      storedKeys().flatMap((key) =>
        key.startsWith(sessionOwnerKeyPrefix)
          ? [decodeOwnedTopic(key.slice(sessionOwnerKeyPrefix.length))]
          : []
      )
    ),
    // Unreadable storage owns nothing rather than restoring foreign sessions.
    get: (topic: WalletConnectTopic) =>
      owners.get(topic).pipe(Effect.orElseSucceed(() => Option.none())),
    set: (topic: WalletConnectTopic, owner: typeof SessionOwner.Type) =>
      owners.set(topic, owner),
    remove: (topic: WalletConnectTopic) => owners.remove(topic),
  };
};

type PendingProposal = Readonly<{
  connection: WalletConnectConnection<WalletConnectSession>;
  subscribeUri: (
    publish: (uri: string) => void
  ) => Effect.Effect<void, never, Scope.Scope>;
}>;

export const makeWalletConnectProtocol = Effect.fn("makeWalletConnectProtocol")(
  function* ({
    loadClient,
    presentation,
    storedKeys,
  }: {
    readonly loadClient: Effect.Effect<
      WalletConnectSignClient,
      WalletIntegrationError
    >;
    readonly presentation: WalletConnectPresentation;
    /** Lists the keys of the `KeyValueStore`. */
    readonly storedKeys: () => ReadonlyArray<string>;
  }) {
    const owner = yield* Effect.scope;
    const walletModal = yield* WalletModal;
    const clientPermit = yield* Semaphore.make(1);
    const proposalPermit = yield* Semaphore.make(1);
    const listeners = new Map<
      WalletConnectTopic,
      Set<WalletConnectSessionListener>
    >();
    const pendingProposals = new Map<string, PendingProposal>();
    // Approved after their presentation was dismissed, by proposal key. The
    // next `connect` with that key adopts them; unclaimed ones stay owned.
    const unclaimedSessions = new Map<string, WalletConnectSession>();
    let client: WalletConnectSignClient | undefined;
    let unsubscribe: (() => void) | undefined;
    const store = yield* KeyValueStore.KeyValueStore;
    const sessionOwners = walletConnectSessionOwners(store, storedKeys);
    // Runs owner cleanup from SDK event callbacks for this runtime's lifetime.
    const runFork = yield* FiberSet.makeRuntime();
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        // The SignClient is shared by every runtime on the page (see
        // `sharedSignClients`); persisted sessions and its transport outlive
        // this runtime. Only our subscriptions and state end here.
        unsubscribe?.();
        unsubscribe = undefined;
        client = undefined;
        listeners.clear();
        pendingProposals.clear();
        unclaimedSessions.clear();
      })
    );
    const proposalKey = (proposal: WalletConnectProposal) =>
      [proposal.namespace, ...proposal.chains].join(" ");

    const disposed = Effect.suspend(() =>
      owner.state._tag === "Closed"
        ? Effect.fail(protocolError("wallet-connect-disposed"))
        : Effect.void
    );
    /** Ends what is stored of a session for the pages to come. */
    const forgetSession = (topic: WalletConnectTopic) =>
      Effect.suspend(() => {
        walletAppChoice.forget(topic);
        return sessionOwners.remove(topic);
      }).pipe(Effect.ignore);
    /**
     * Forgets the sessions that expired while no page was open. That `loaded`
     * lacks one does not tell that it ended: a client misses what other tabs
     * approve, and overwrites what they stored.
     */
    const forgetExpired = Effect.fnUntraced(function* (
      loaded: WalletConnectSignClient
    ) {
      const stored = yield* Effect.try({
        try: () => loaded.sessions(),
        catch: (cause) => protocolError("wallet-connect-sessions", cause),
      });
      const held = new Set(
        stored
          .flatMap((value) => Option.toArray(decodeStoredSession(value)))
          .map(({ topic }) => topic)
      );
      const now = yield* Clock.currentTimeMillis;
      for (const topic of yield* sessionOwners.topics) {
        if (held.has(topic)) continue;
        const sessionOwner = yield* sessionOwners.get(topic);
        if (!Option.exists(sessionOwner, ({ expiry }) => expiry * 1000 > now))
          yield* forgetSession(topic);
      }
    });
    const onSessionEvent = (
      signClient: WalletConnectSignClient,
      event: WalletConnectSessionEvent
    ) => {
      const { topic } = event;
      // Snapshot: a listener may unsubscribe or subscribe while this runs.
      const following = Array.from(listeners.get(topic) ?? []);
      if (event._tag === "Ended") {
        runFork(forgetSession(topic));
        for (const { onEnded } of following) onEnded();
        return;
      }
      const accounts =
        selectedAccounts(signClient).get(topic) ??
        storedAccounts(signClient, topic);
      for (const { onAccounts } of following) onAccounts(accounts);
    };
    // Loads once; a failed load is retried by the next caller.
    const getClient = Effect.gen(function* () {
      yield* disposed;
      if (client) return client;
      const loaded = yield* loadClient;
      yield* forgetExpired(loaded).pipe(Effect.ignore);
      yield* disposed;
      // Follows the page's sessions before this runtime reads what changed.
      selectedAccounts(loaded);
      client = loaded;
      unsubscribe = loaded.subscribe((event) => onSessionEvent(loaded, event));
      return loaded;
    }).pipe(clientPermit.withPermits(1));

    const propose = (proposal: WalletConnectProposal) =>
      Effect.gen(function* () {
        const latestUri = yield* SubscriptionRef.make<string | undefined>(
          undefined
        );
        const namespace = {
          chains: proposal.chains,
          events: proposal.events ?? [],
        };
        const fiber: Fiber.Fiber<WalletConnectSession, WalletIntegrationError> =
          yield* Effect.gen(function* () {
            const signClient = yield* getClient;
            const { uri, approval } = yield* Effect.tryPromise({
              try: () =>
                signClient.connect({
                  ...(proposal.requiredMethods.length > 0 && {
                    requiredNamespaces: {
                      [proposal.namespace]: {
                        ...namespace,
                        methods: proposal.requiredMethods,
                      },
                    },
                  }),
                  optionalNamespaces: {
                    [proposal.namespace]: {
                      ...namespace,
                      events: [
                        ...namespace.events,
                        ...(proposal.optionalEvents ?? []),
                      ],
                      methods: proposal.optionalMethods ?? [],
                    },
                  },
                }),
              catch: (cause) =>
                walletAnswerError("wallet-connect-propose", cause),
            });
            if (uri) yield* SubscriptionRef.set(latestUri, uri);
            const approved = yield* Effect.tryPromise({
              try: approval,
              catch: (cause) =>
                walletAnswerError("wallet-connect-approval", cause),
            });
            const session = yield* toSession(proposal.namespace, approved).pipe(
              Effect.fromOption,
              Effect.mapError(() =>
                protocolError("wallet-connect-approval", approved)
              )
            );
            yield* sessionOwners
              .set(session.topic, {
                expiry: session.expiry,
                namespace: proposal.namespace,
              })
              .pipe(Effect.ignore);
            // Claimed by the `connect` that receives it; otherwise adopted by
            // the next one with the same key.
            unclaimedSessions.set(proposalKey(proposal), session);
            return session;
          }).pipe(Effect.forkIn(owner, { startImmediately: true }));
        return { fiber, latestUri };
      });

    const pendingProposal = Effect.fn("WalletConnectProtocol.pendingProposal")(
      function* (proposal: WalletConnectProposal) {
        const key = proposalKey(proposal);
        const existing = pendingProposals.get(key);
        if (existing) return existing;
        const { fiber, latestUri } = yield* propose(proposal);
        const pending: PendingProposal = {
          // One stable connection per proposal lets presentation resume it too.
          connection: makeWalletConnectConnection(Fiber.join(fiber)),
          subscribeUri: (publish) =>
            SubscriptionRef.changes(latestUri).pipe(
              Stream.runForEach((uri) =>
                uri === undefined
                  ? Effect.void
                  : Effect.sync(() => publish(uri))
              ),
              Effect.forkScoped({ startImmediately: true }),
              Effect.asVoid
            ),
        };
        pendingProposals.set(key, pending);
        fiber.addObserver(() => {
          if (pendingProposals.get(key) === pending)
            pendingProposals.delete(key);
        });
        return pending;
      },
      proposalPermit.withPermits(1)
    );

    const sessions = Effect.fn("WalletConnectProtocol.sessions")(function* (
      namespace: WalletConnectNamespace
    ) {
      if (!client && (yield* sessionOwners.topics).length === 0) return [];
      const signClient = yield* getClient;
      const stored = yield* Effect.try({
        try: () => signClient.sessions(),
        catch: (cause) => protocolError("wallet-connect-sessions", cause),
      });
      const now = yield* Clock.currentTimeMillis;
      const owned = yield* Effect.forEach(
        stored.flatMap((value) => Option.toArray(decodeStoredSession(value))),
        (session) =>
          sessionOwners.get(session.topic).pipe(
            Effect.flatMap((owner) => {
              if (Option.isNone(owner)) return Effect.succeedNone;
              const { expiry, topic } = session;
              const { namespace } = owner.value;
              // Expired topics never come back; their owner goes with them.
              if (expiry * 1000 <= now)
                return Effect.as(forgetSession(topic), Option.none());
              const owned = Option.some([topic, namespace] as const);
              // A wallet can extend its session.
              return expiry === owner.value.expiry
                ? Effect.succeed(owned)
                : sessionOwners
                    .set(topic, { expiry, namespace })
                    .pipe(Effect.ignore, Effect.as(owned));
            })
          )
      );
      const owners = Object.fromEntries(owned.flatMap(Option.toArray));
      return stored.flatMap((value) =>
        Option.toArray(toSession(namespace, value))
          .filter((session) => owners[session.topic] === namespace)
          .map((session) => ({
            ...session,
            accounts:
              selectedAccounts(signClient)
                .get(session.topic)
                ?.filter((account) => account.startsWith(`${namespace}:`)) ??
              session.accounts,
          }))
          // The wallet withdrew every account it had approved.
          .filter(({ accounts }) => accounts.length > 0)
      );
    });

    const protocol: WalletConnectProtocol = {
      connect: Effect.fn("WalletConnectProtocol.connect")(function* (proposal) {
        yield* disposed;
        const opening = yield* walletModal.connectOpen.opening;
        const existing = proposal.reuse
          ? yield* sessions(proposal.namespace)
          : [];
        const reused = proposal.reuse?.(existing);
        if (reused) return reused;
        const key = proposalKey(proposal);
        const unclaimed = unclaimedSessions.get(key);
        if (unclaimed) {
          unclaimedSessions.delete(key);
          const live = (yield* sessions(proposal.namespace)).find(
            (session) => session.topic === unclaimed.topic
          );
          if (live) return live;
        }
        const pending = yield* pendingProposal(proposal);
        const namespace = appKitNamespaces[proposal.namespace];
        const session = yield* presentation.connect({
          ...(proposal.deepLink && { deepLink: proposal.deepLink }),
          connection: pending.connection,
          subscribeUri: pending.subscribeUri,
          ...(namespace && { namespace }),
          appSession: ({ topic }) => topic,
          opening,
        });
        if (unclaimedSessions.get(key)?.topic === session.topic)
          unclaimedSessions.delete(key);
        return session;
      }),
      sessions,
      request: <A>({
        topic,
        chainId,
        method,
        params,
        response,
      }: WalletConnectRequest<A>) =>
        getClient.pipe(
          Effect.flatMap((signClient) =>
            Effect.tryPromise({
              try: () => {
                walletAppChoice.use(topic);
                return signClient.request({
                  topic,
                  chainId,
                  request: { method, params },
                });
              },
              catch: (cause) =>
                walletAnswerError("wallet-connect-request", cause),
            })
          ),
          Effect.flatMap((value) =>
            Schema.decodeUnknownEffect(response)(value).pipe(
              Effect.mapError((cause) =>
                protocolError("wallet-connect-response", cause)
              )
            )
          ),
          Effect.withSpan("WalletConnectProtocol.request")
        ),
      disconnect: Effect.fn("WalletConnectProtocol.disconnect")(
        function* (topic) {
          // Forgotten first: a session the wallet cannot be told about stays
          // in the SDK, where only its owner could restore it.
          yield* forgetSession(topic);
          const signClient = yield* getClient;
          yield* Effect.tryPromise({
            try: () => signClient.disconnect(topic),
            catch: (cause) => protocolError("wallet-connect-disconnect", cause),
          });
          selectedAccounts(signClient).delete(topic);
        }
      ),
      subscribe: (topic, listener) => {
        const following = listeners.get(topic) ?? new Set();
        following.add(listener);
        listeners.set(topic, following);
        return () => {
          following.delete(listener);
          if (following.size === 0 && listeners.get(topic) === following)
            listeners.delete(topic);
        };
      },
    };
    return protocol;
  }
);

/**
 * Memoizes one SignClient per storage prefix for the page. Every SignClient
 * keeps a relayer listener for as long as the page lives, so runtimes (one
 * per widget mount) share it instead of initializing their own. A failed
 * init is forgotten so the next load retries.
 */
export const sharedSignClients = (
  init: (storagePrefix: string) => Promise<WalletConnectSignClient>
) => {
  const load = memoizeForPage((storagePrefix: string) => storagePrefix, init);
  return (storagePrefix: string) =>
    Effect.tryPromise({
      try: () => load(storagePrefix),
      catch: (cause) => protocolError("wallet-connect-load", cause),
    });
};

type SessionEventName =
  | "session_delete"
  | "session_event"
  | "session_expire"
  | "session_update";

/** Reads the SDK's session events; returns the unsubscribe function. */
export const subscribeSessionEvents = (
  client: Readonly<
    Record<
      "off" | "on",
      (name: SessionEventName, listener: (event: unknown) => void) => unknown
    >
  >,
  listener: (event: WalletConnectSessionEvent) => void
): (() => void) => {
  const report = (_tag: "Ended" | "Updated") => (event: unknown) => {
    Option.map(decodeTopic(event), ({ topic }) => listener({ _tag, topic }));
  };
  const onEnded = report("Ended");
  const listeners: Readonly<
    Record<SessionEventName, (event: unknown) => void>
  > = {
    session_delete: onEnded,
    session_expire: onEnded,
    session_update: report("Updated"),
    session_event: (event) => {
      Option.map(decodeAccountsChanged(event), ({ topic, params }) =>
        listener({
          _tag: "AccountsChanged",
          topic,
          chainId: params.chainId,
          accounts: params.event.data,
        })
      );
    },
  };
  const names = Struct.keys(listeners);
  for (const name of names) client.on(name, listeners[name]);
  return () => {
    for (const name of names) client.off(name, listeners[name]);
  };
};

const initSignClient = async (
  storagePrefix: string
): Promise<WalletConnectSignClient> => {
  // Browser transport loads only when a WalletConnect wallet is used.
  const { SignClient } = await import("@walletconnect/sign-client");
  const client = await SignClient.init({
    customStoragePrefix: storagePrefix,
    storage: walletConnectStorage(storagePrefix),
    metadata: {
      description: `${config.appName} wallet connection`,
      icons: config.appIcon ? [config.appIcon] : [],
      name: config.appName,
      // Wallets verify this against the page origin hosting the widget.
      url: window.location.origin,
    },
    projectId: config.walletConnectV2.projectId,
  });
  const mutable = (namespaces: Readonly<Record<string, ProposalNamespace>>) =>
    Object.fromEntries(
      Object.entries(namespaces).map(([key, value]) => [
        key,
        {
          chains: [...value.chains],
          methods: [...value.methods],
          events: [...value.events],
        },
      ])
    );
  return {
    connect: ({ requiredNamespaces, optionalNamespaces }) =>
      client.connect({
        ...(requiredNamespaces && {
          requiredNamespaces: mutable(requiredNamespaces),
        }),
        optionalNamespaces: mutable(optionalNamespaces),
      }),
    sessions: () => client.session.getAll(),
    request: (input) => client.request(input),
    disconnect: (topic) =>
      client.disconnect({
        topic,
        reason: { code: 6000, message: "User disconnected" },
      }),
    subscribe: (listener) => subscribeSessionEvents(client, listener),
  };
};

const loadSignClient = sharedSignClients(initSignClient)(
  walletConnectStoragePrefixes.protocol
);

export class WalletConnectProtocolPlatform extends Context.Service<
  WalletConnectProtocolPlatform,
  Readonly<{
    make: Effect.Effect<WalletConnectProtocol, never, Scope.Scope>;
  }>
>()(
  "@stakekit/widget/services/wallet/internal/platform/wallet-connect-protocol/WalletConnectProtocolPlatform"
) {
  static readonly layer = Layer.effect(
    WalletConnectProtocolPlatform,
    Effect.gen(function* () {
      const presentationPlatform = yield* WalletConnectPresentationPlatform;
      const presentation = yield* presentationPlatform.make;
      const protocol = yield* makeWalletConnectProtocol({
        loadClient: loadSignClient,
        presentation,
        storedKeys: pageStoreKeys,
      });
      return WalletConnectProtocolPlatform.of({
        make: Effect.succeed(protocol),
      });
    })
  ).pipe(Layer.provide(pageKeyValueStoreLayer));
}
