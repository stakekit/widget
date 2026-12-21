import {
  Clock,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  PubSub,
  Queue,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";

import type {
  ActionTransactionReceipt,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import type {
  ExternalRequestId,
  TransactionId,
} from "../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
  walletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope.ts";
import { YieldOperations } from "../api/operations.ts";
import { YieldResourceSource } from "../api/resource-sources.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { WidgetDomainEvents } from "../events/widget-domain-events.ts";
import {
  canTrackExternalRequests,
  ExternalProvider,
} from "../wallet/external-provider.ts";
import { WalletService } from "../wallet/wallet-service.ts";
import {
  type Observer,
  observerOf,
  sameObserver,
} from "./internal/observer.ts";
import {
  actionsChanged,
  discover,
  pendingRequests,
  reconcile,
} from "./internal/reconciliation.ts";
import { PageVisibility } from "./page-visibility.ts";

export type ExternalProgress = {
  readonly approved: boolean;
  readonly approvals?: { readonly received: number; readonly required: number };
  readonly url?: string;
};

export type ExternalRequestsSnapshot = {
  readonly actions: ReadonlyArray<YieldAction>;
  readonly progress: ReadonlyMap<string, ExternalProgress>;
};

type ExternalRequestsApi = {
  /** Whether the host wallet, as configured now, tracks its requests. */
  readonly enabled: Effect.Effect<boolean>;
  /** Reads the requests again at once, whatever the pace or backoff. */
  readonly refresh: Effect.Effect<void>;
  /**
   * The owner's requests now, then after each read; null until the first
   * read ends, and while another wallet is connected.
   */
  readonly snapshots: (
    owner: WalletScopeOwner
  ) => Stream.Stream<ExternalRequestsSnapshot | null>;
  /**
   * Waits for Yield's receipt of the request's outcome, reporting the host's
   * progress meanwhile. Interrupts itself without a connected wallet.
   */
  readonly awaitOutcome: (
    txId: TransactionId,
    externalId: ExternalRequestId,
    onProgress: (progress: ExternalProgress) => Effect.Effect<void>
  ) => Effect.Effect<ActionTransactionReceipt>;
};

/** What is read of one observer's requests; a null snapshot is not read yet. */
type Reading = {
  readonly observer: Observer;
  readonly snapshot: ExternalRequestsSnapshot | null;
};

const empty: ExternalRequestsSnapshot = { actions: [], progress: new Map() };

/** How often requests are read: faster for the first minute Steps waits for one. */
const idleInterval = 30_000;
const waitingInterval = 3_000;
const waitingFor = 60_000;
const maxBackoff = 120_000;

const makeExternalRequests = Effect.gen(function* () {
  const [wallet, config, api, operations, events, visibility] =
    yield* Effect.all([
      WalletService,
      WidgetConfigService,
      YieldResourceSource,
      YieldOperations,
      WidgetDomainEvents,
      PageVisibility,
    ]);
  const wake = yield* Queue.dropping<void>(1);
  const refresh = Queue.offer(wake, undefined).pipe(Effect.asVoid);
  const waitingUntil = yield* Ref.make(0);
  const readings = yield* SubscriptionRef.make<Reading | null>(null);
  yield* Effect.addFinalizer(() => PubSub.shutdown(readings.pubsub));

  const current = Effect.all([wallet.state, config.current]).pipe(
    Effect.map(([state, settings]) =>
      observerOf(state, settings.externalProviders)
    ),
    Effect.orElseSucceed(() => null)
  );
  const observers = Stream.zipLatest(wallet.states, config.values).pipe(
    Stream.map(([state, settings]) =>
      observerOf(state, settings.externalProviders)
    ),
    Stream.changesWith(sameObserver),
    Stream.orDie
  );

  /** Reads one observer's requests from nothing, for as long as it is current. */
  const poll = (observer: Observer): Stream.Stream<Reading> => {
    const { owner, host } = observer;
    const provider = new ExternalProvider({ current: host });
    // The wallet is mutable outside Effect. Check identity at the write boundary;
    // stream interruption owns the lifetime of all reads.
    const isCurrent = Effect.map(current, (latest) =>
      sameObserver(observer, latest)
    );
    const retries = new Map<
      TransactionId,
      { attempts: number; after: number }
    >();
    let previous = empty;
    let delay = 0;
    // On a hidden page only a wake reads again: the page showing, or a command.
    const nextWake = Effect.suspend(() =>
      Queue.take(wake).pipe(Effect.timeoutOption(Duration.millis(delay)))
    ).pipe(
      Effect.filterOrElse(
        (woken) => Option.isSome(woken) || visibility.get(),
        () => Effect.asSome(Queue.take(wake))
      )
    );
    const read = Effect.gen(function* () {
      const woken = delay > 0 ? yield* nextWake : Option.none();
      const forced = Option.isSome(woken);
      const now = yield* Clock.currentTimeMillis;
      const interval =
        now < (yield* Ref.get(waitingUntil)) ? waitingInterval : idleInterval;
      const listed = yield* discover(api, owner).pipe(Effect.option);
      if (Option.isNone(listed)) {
        delay = Math.min(maxBackoff, Math.max(interval, delay) * 2);
        // Still a reading: a wait checks its receipt while the list fails.
        return previous;
      }
      delay = interval;
      const actions = listed.value;
      const pending = pendingRequests(actions, owner);
      // The host's last answer stands until it gives another.
      const progress = new Map<string, ExternalProgress>();
      for (const { transactionId } of pending) {
        const last = previous.progress.get(transactionId);
        if (last) progress.set(transactionId, last);
      }
      for (const id of retries.keys())
        if (!pending.some(({ transactionId }) => transactionId === id))
          retries.delete(id);
      const recorded = new Set<TransactionId>();
      yield* Effect.forEach(
        pending,
        Effect.fnUntraced(function* (request) {
          const { transactionId } = request;
          const retry = retries.get(transactionId);
          if (!forced && retry && retry.after > now) return;
          const answer = yield* reconcile(
            operations,
            provider,
            request,
            isCurrent
          ).pipe(Effect.orElseSucceed(() => ({ _tag: "Unanswered" }) as const));
          switch (answer._tag) {
            case "Waiting":
              retries.delete(transactionId);
              progress.set(transactionId, answer.progress);
              return;
            case "Recorded":
              retries.delete(transactionId);
              recorded.add(transactionId);
              return;
            case "NotFound":
              // A host that no longer shows the request takes its progress back.
              progress.delete(transactionId);
              break;
            case "Unanswered":
          }
          const attempts = (retry?.attempts ?? 0) + 1;
          retries.set(transactionId, {
            attempts,
            after: now + Math.min(maxBackoff, interval * 2 ** attempts),
          });
        }),
        { concurrency: 4, discard: true }
      );
      const remaining = recorded.size
        ? actions.filter(
            (action) => !action.transactions.some(({ id }) => recorded.has(id))
          )
        : actions;
      if (recorded.size || actionsChanged(previous.actions, remaining))
        yield* events.publish({ _tag: "ExternalRequestsChanged", owner });
      previous = { actions: remaining, progress };
      return previous;
    });
    return Stream.concat(
      Stream.succeed(null),
      Stream.fromEffectRepeat(read)
    ).pipe(Stream.map((snapshot) => ({ observer, snapshot })));
  };

  yield* Effect.acquireRelease(
    Effect.sync(() =>
      visibility.subscribe((visible) => {
        if (visible) Queue.offerUnsafe(wake, undefined);
      })
    ),
    (unsubscribe) => Effect.sync(unsubscribe)
  );
  yield* observers.pipe(
    Stream.switchMap((observer) =>
      observer ? poll(observer) : Stream.succeed(null)
    ),
    Stream.runForEach((reading) => SubscriptionRef.set(readings, reading)),
    Effect.forkScoped
  );

  const awaitOutcome: ExternalRequestsApi["awaitOutcome"] = Effect.fn(
    "ExternalRequests.awaitOutcome"
  )(function* (txId, externalId, onProgress) {
    const initial = yield* wallet.state.pipe(Effect.option);
    if (
      Option.isNone(initial) ||
      initial.value.connection.status !== "connected"
    )
      return yield* Effect.interrupt;
    const owner = walletScopeOwnerKey(initial.value.connection);
    const receiptAfter = Effect.fnUntraced(function* (reading: Reading | null) {
      const origin = yield* current;
      const snapshot = reading?.snapshot;
      if (
        !snapshot ||
        !sameWalletScopeOwner(owner, reading.observer.owner) ||
        !sameObserver(reading.observer, origin)
      ) {
        yield* onProgress({ approved: false });
        return Option.none<ActionTransactionReceipt>();
      }
      if (
        snapshot.actions.some((action) =>
          action.transactions.some(
            (tx) =>
              tx.id === txId &&
              tx.external?._tag === "Pending" &&
              tx.external.id === externalId
          )
        )
      ) {
        yield* onProgress(snapshot.progress.get(txId) ?? { approved: false });
        return Option.none<ActionTransactionReceipt>();
      }
      // The host may have reported directly. An absent discovery row isn't
      // proof of an outcome; only Yield's receipt for this request is.
      const receipt = yield* operations
        .getTransactionStatus({ transactionId: txId }, { background: true })
        .pipe(Effect.option);
      const latest = yield* current;
      if (!sameObserver(origin, latest))
        return Option.none<ActionTransactionReceipt>();
      return Option.filter(
        receipt,
        ({ external }) =>
          external?.id === externalId && external._tag !== "Pending"
      );
    });
    const wait = SubscriptionRef.changes(readings).pipe(
      Stream.switchMap((reading) => Stream.fromEffect(receiptAfter(reading))),
      Stream.filter(Option.isSome),
      Stream.map((receipt) => receipt.value),
      Stream.runHead,
      Effect.flatMap(
        Option.match({
          onSome: Effect.succeed,
          onNone: () => Effect.interrupt,
        })
      )
    );
    return yield* Effect.acquireUseRelease(
      Effect.flatMap(Clock.currentTimeMillis, (now) =>
        Ref.set(waitingUntil, now + waitingFor)
      ),
      () => refresh.pipe(Effect.andThen(wait)),
      () => Ref.set(waitingUntil, 0)
    );
  });

  return {
    enabled: Effect.map(config.current, (settings) =>
      canTrackExternalRequests(settings.externalProviders)
    ),
    refresh,
    snapshots: (owner) =>
      SubscriptionRef.changes(readings).pipe(
        Stream.map((reading) =>
          reading && sameWalletScopeOwner(reading.observer.owner, owner)
            ? reading.snapshot
            : null
        )
      ),
    awaitOutcome,
  } satisfies ExternalRequestsApi;
});

/**
 * The External Transaction Requests of the connected Wallet Scope Owner:
 * reads them from Yield, asks the host about each and records its outcomes,
 * for as long as the Widget Instance lives, whether or not anything watches.
 */
export class ExternalRequests extends Context.Service<
  ExternalRequests,
  ExternalRequestsApi
>()(
  "@stakekit/widget/services/external-requests/external-requests/ExternalRequests"
) {
  static readonly layer = Layer.effect(ExternalRequests, makeExternalRequests);
}
