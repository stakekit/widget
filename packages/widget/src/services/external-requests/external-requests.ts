import {
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  PubSub,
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
import { ExternalProvider } from "../wallet/external-provider.ts";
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
   * progress meanwhile, or by reading Yield alone while the host tracks no
   * requests. Interrupts itself without a connected wallet.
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

/** How often requests are read: faster at the start of a wait. */
const idleInterval = Duration.seconds(30);
const waitingInterval = Duration.seconds(3);
const waitingWindow = Duration.minutes(1);
const maxBackoff = Duration.minutes(2);
/** Empty reads in a row at the idle pace before it halves with each, and the slowest it gets. */
const emptyReadsAtIdlePace = 3;
const slowestInterval = Duration.minutes(5);

const intervalAfterEmpty = (reads: number) =>
  Duration.min(
    slowestInterval,
    Duration.times(idleInterval, 2 ** Math.max(0, reads - emptyReadsAtIdlePace))
  );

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
  // Each reader subscribes for itself: a wake is for all of them, and one that
  // comes during a read waits for its end.
  const wakes = yield* PubSub.sliding<void>(1);
  const refresh = PubSub.publish(wakes, undefined).pipe(Effect.asVoid);
  const waitingUntil = yield* Ref.make<DateTime.Utc | null>(null);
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

  // On a hidden page only a wake reads again: the page showing, or a command.
  const wakeWithin = (
    wake: PubSub.Subscription<void>,
    interval: Duration.Duration
  ) =>
    PubSub.take(wake).pipe(
      Effect.timeoutOption(interval),
      Effect.filterOrElse(
        (woken) => Option.isSome(woken) || visibility.get(),
        () => Effect.asSome(PubSub.take(wake))
      )
    );
  /** How long until the next read: sooner at the start of a wait. */
  const readInterval = Effect.gen(function* () {
    const now = yield* DateTime.now;
    const until = yield* Ref.get(waitingUntil);
    return until !== null && DateTime.isLessThan(now, until)
      ? waitingInterval
      : idleInterval;
  });

  /** Reads one observer's requests from nothing, for as long as it is current. */
  const poll = Effect.fnUntraced(function* (observer: Observer) {
    const wake = yield* PubSub.subscribe(wakes);
    const { owner, host } = observer;
    const provider = new ExternalProvider({ current: host });
    // The wallet is mutable outside Effect. Check identity at the write boundary;
    // stream interruption owns the lifetime of all reads.
    const isCurrent = Effect.map(current, (latest) =>
      sameObserver(observer, latest)
    );
    const retries = new Map<
      TransactionId,
      { attempts: number; after: DateTime.Utc }
    >();
    let previous = empty;
    let delay: Duration.Duration | null = null;
    let emptyReads = 0;
    const read = Effect.gen(function* () {
      const woken =
        delay === null ? Option.none() : yield* wakeWithin(wake, delay);
      const forced = Option.isSome(woken);
      const now = yield* DateTime.now;
      const interval = yield* readInterval;
      const waiting = interval === waitingInterval;
      // A wake starts the pace over, and a failed read backs off from there.
      if (forced) delay = null;
      if (forced || waiting) emptyReads = 0;
      const listed = yield* discover(api, owner).pipe(Effect.option);
      if (Option.isNone(listed)) {
        const last = Duration.max(interval, delay ?? interval);
        delay = Duration.max(
          last,
          Duration.min(maxBackoff, Duration.times(last, 2))
        );
        // Still a reading: a wait for a request it no longer lists checks
        // the receipt while the list fails.
        return previous;
      }
      const actions = listed.value;
      emptyReads = actions.length === 0 ? emptyReads + 1 : 0;
      delay = waiting ? interval : intervalAfterEmpty(emptyReads);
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
          if (!forced && retry && DateTime.isGreaterThan(retry.after, now))
            return;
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
            after: DateTime.addDuration(
              now,
              Duration.min(maxBackoff, Duration.times(interval, 2 ** attempts))
            ),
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
    ).pipe(Stream.map((snapshot): Reading => ({ observer, snapshot })));
  });

  yield* Effect.acquireRelease(
    Effect.sync(() =>
      visibility.subscribe((visible) => {
        if (visible) PubSub.publishUnsafe(wakes, undefined);
      })
    ),
    (unsubscribe) => Effect.sync(unsubscribe)
  );
  yield* observers.pipe(
    Stream.switchMap((observer) =>
      observer ? Stream.unwrap(poll(observer)) : Stream.succeed(null)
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
    /** Yield's receipt, once it says how the request ended. */
    const readReceipt = operations
      .getTransactionStatus({ transactionId: txId }, { background: true })
      .pipe(
        Effect.option,
        Effect.map(
          Option.filter(
            ({ external }) =>
              external?.id === externalId && external._tag !== "Pending"
          )
        )
      );
    // No host wallet tells of its requests here: another device, or the host
    // itself, reports the outcome to Yield.
    const unobserved = PubSub.subscribe(wakes).pipe(
      Effect.map((wake) =>
        Stream.concat(
          Stream.fromEffect(
            onProgress({ approved: false }).pipe(Effect.andThen(readReceipt))
          ),
          Stream.fromEffectRepeat(
            readInterval.pipe(
              Effect.flatMap((interval) => wakeWithin(wake, interval)),
              Effect.andThen(readReceipt)
            )
          )
        )
      ),
      Stream.unwrap
    );
    const receiptAfter = Effect.fnUntraced(function* (reading: Reading) {
      const origin = yield* current;
      const { snapshot } = reading;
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
      const receipt = yield* readReceipt;
      const latest = yield* current;
      return sameObserver(origin, latest) ? receipt : Option.none();
    });
    const wait = SubscriptionRef.changes(readings).pipe(
      Stream.switchMap((reading) =>
        reading === null ? unobserved : Stream.fromEffect(receiptAfter(reading))
      ),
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
      Effect.map(DateTime.now, DateTime.addDuration(waitingWindow)).pipe(
        Effect.tap((until) => Ref.set(waitingUntil, until))
      ),
      () => refresh.pipe(Effect.andThen(wait)),
      // A later wait has set its own.
      (until) =>
        Ref.update(waitingUntil, (latest) => (latest === until ? null : latest))
    );
  });

  return {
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
