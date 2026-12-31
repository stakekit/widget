import {
  Context,
  DateTime,
  Duration,
  Effect,
  Equal,
  FiberMap,
  Latch,
  Layer,
  Option,
  PubSub,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";

import { nextYieldStep } from "../../domain/activity/action-capabilities";
import type {
  ActionTransactionReceipt,
  YieldAction,
} from "../../domain/earn/action-models";
import type {
  ExternalRequestId,
  TransactionId,
} from "../../domain/identity/identifiers";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
  walletScopeOwnerKey,
  type WalletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope";
import { compositeKey } from "../../shared/lib/composite-key";
import { YieldOperations } from "../api/operations";
import { YieldResourceSource } from "../api/resource-sources";
import { WidgetConfigService } from "../config/widget-config";
import { WidgetDomainEvents } from "../events/widget-domain-events";
import { PageVisibility } from "../page-visibility";
import { canTrackExternalRequests } from "../wallet/external-provider";
import { WalletService } from "../wallet/wallet-service";
import { observerOf } from "./internal/observer";
import {
  actionsChanged,
  discover,
  isSettled,
  type PendingRequest,
  pendingRequests,
  reconcile,
  uncheckedStepId,
  yieldCallTimeout,
} from "./internal/reconciliation";

export type ExternalProgress = {
  readonly approved: boolean;
  readonly approvals?: { readonly received: number; readonly required: number };
  readonly url?: string;
};

export type ExternalRequestsSnapshot = {
  /**
   * The actions Yield lists. One whose next step may have expired unseen
   * (Solana) is given as Yield's own read of it, and left out without one.
   */
  readonly actions: ReadonlyArray<YieldAction>;
  readonly progress: ReadonlyMap<TransactionId, ExternalProgress>;
};

type ExternalRequestsApi = {
  /** Whether the host wallet, as configured now, tracks its requests. */
  readonly enabled: Effect.Effect<boolean>;
  /** Reads the requests again at once, whatever the pace or backoff. */
  readonly refresh: Effect.Effect<void>;
  /**
   * The owner's requests now, then as each read lists them and as each answer
   * about one arrives; null until Yield is first read, and while another
   * wallet is connected.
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

/** What is read of one owner's requests; a null snapshot is not read yet. */
type Reading = {
  readonly owner: WalletScopeOwnerKey;
  readonly snapshot: ExternalRequestsSnapshot | null;
};

/** What Yield told of one owner's requests, kept while another is connected. */
type Known = {
  /** The actions last listed, without those whose request was recorded since. */
  actions: ReadonlyArray<YieldAction>;
  /** Yield's own read of each action whose listed step may expire, by step. */
  readonly checked: Map<TransactionId, YieldAction>;
  /** The broadcast transactions the chain has neither confirmed nor failed. */
  readonly broadcast: Set<TransactionId>;
  /** Whether anything changed since the last `ExternalRequestsChanged`. */
  changed: boolean;
};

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
/** How long a change waits to be told with the read's other outcomes. */
const gatheringWindow = Duration.seconds(2);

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
  const pageVisible = yield* Ref.make(true);
  const readings = yield* SubscriptionRef.make<Reading | null>(null);
  const knownByOwner = new Map<string, Known>();
  yield* Effect.addFinalizer(() => PubSub.shutdown(readings.pubsub));

  const current = Effect.all([wallet.state, config.current]).pipe(
    Effect.map(([state, settings]) =>
      observerOf(state, settings.externalProviders)
    ),
    Effect.orElseSucceed(() => null)
  );
  /** The host wallet configured for `owner` now; null if it isn't connected. */
  const hostOf = (owner: WalletScopeOwner) =>
    Effect.map(current, (latest) =>
      latest !== null && sameWalletScopeOwner(latest.owner, owner)
        ? latest.host
        : null
    );
  // Only another owner starts the reads over. A host can pass a new provider
  // object each time it renders; each lookup takes the one configured then.
  const owners = Stream.zipLatest(wallet.states, config.values).pipe(
    Stream.map(
      ([state, settings]) =>
        observerOf(state, settings.externalProviders)?.owner ?? null
    ),
    Stream.changesWith(
      (last, next) =>
        last === next ||
        (last !== null && next !== null && sameWalletScopeOwner(last, next))
    ),
    Stream.orDie
  );

  // On a hidden page only a wake reads again: the page showing, or a command.
  const wakeWithin = (
    wake: PubSub.Subscription<void>,
    interval: Duration.Duration
  ) =>
    PubSub.take(wake).pipe(
      Effect.timeoutOption(interval),
      Effect.flatMap((woken) =>
        Option.isSome(woken)
          ? Effect.succeed(woken)
          : Ref.get(pageVisible).pipe(
              Effect.flatMap((visible) =>
                visible ? Effect.succeedNone : Effect.asSome(PubSub.take(wake))
              )
            )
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

  /**
   * Reads one owner's requests for as long as it is connected. The host's
   * answers start from nothing; what Yield told of the owner stays known.
   */
  const poll = Effect.fnUntraced(function* (owner: WalletScopeOwnerKey) {
    const wake = yield* PubSub.subscribe(wakes);
    const ownerId = compositeKey([owner.network, owner.address]);
    const knownBefore = knownByOwner.get(ownerId);
    const known: Known = knownBefore ?? {
      actions: [],
      checked: new Map(),
      broadcast: new Set(),
      changed: false,
    };
    // The wallet is mutable outside Effect. Check identity at the write boundary;
    // stream interruption owns the lifetime of all reads.
    const host = hostOf(owner);
    const retries = new Map<
      TransactionId,
      { attempts: number; after: DateTime.Utc }
    >();
    /**
     * The calls under way, one per transaction or step. They run beside the
     * reads: one that hangs holds back neither the others nor the next read.
     */
    const calls = yield* FiberMap.make<TransactionId, void, never>();
    const call = (id: TransactionId, effect: Effect.Effect<void>) =>
      FiberMap.run(calls, id, effect, { onlyIfMissing: true });
    /** Open while a change waits to be told, once its read made its calls. */
    const changes = yield* Latch.make();
    /** Recorded since the list was last asked for, which may not tell of it. */
    const recorded = new Set<TransactionId>();
    // The host's last answer stands until it gives another or refuses to.
    const progress = new Map<TransactionId, ExternalProgress>();
    let delay: Duration.Duration | null = null;
    let emptyReads = 0;

    const show = Effect.gen(function* () {
      const now = yield* DateTime.now;
      const actions = known.actions.flatMap((action) => {
        const stepId = uncheckedStepId(action, now);
        return stepId === null ? action : (known.checked.get(stepId) ?? []);
      });
      yield* SubscriptionRef.set(readings, {
        owner,
        snapshot: { actions, progress: new Map(progress) },
      });
    });
    // One event tells of all a read found. A call that outlasts the window
    // tells of its own outcome later.
    const reportChanges = changes.await.pipe(
      Effect.andThen(
        FiberMap.awaitEmpty(calls).pipe(Effect.timeoutOption(gatheringWindow))
      ),
      Effect.andThen(
        Effect.suspend(() => {
          changes.closeUnsafe();
          known.changed = false;
          return events.publish({ _tag: "ExternalRequestsChanged", owner });
        })
      ),
      Effect.forever
    );

    /**
     * Reads an action whose listed step may have expired. Without an answer in
     * time, the step last read as valid may have expired since.
     */
    const checkStep = Effect.fnUntraced(function* (
      action: YieldAction,
      stepId: TransactionId
    ) {
      const read = yield* api.getActivityAction(action.id).pipe(
        Effect.timeout("10 seconds"),
        Effect.orElseSucceed(() => Option.none<YieldAction>())
      );
      if (Option.isSome(read)) known.checked.set(stepId, read.value);
      else known.checked.delete(stepId);
      yield* show;
    });

    /** Reads whether the chain confirmed or failed a broadcast transaction. */
    const followBroadcast = Effect.fnUntraced(function* (
      transactionId: TransactionId
    ) {
      const receipt = yield* operations
        .getTransactionStatus({ transactionId }, { background: true })
        .pipe(Effect.timeout(yieldCallTimeout), Effect.option);
      if (!Option.exists(receipt, isSettled)) return;
      known.broadcast.delete(transactionId);
      known.changed = true;
      yield* changes.open;
    });

    const askHost = Effect.fnUntraced(function* (
      request: PendingRequest,
      now: DateTime.Utc,
      interval: Duration.Duration
    ) {
      const { transactionId } = request;
      const answer = yield* reconcile(operations, host, request).pipe(
        Effect.orElseSucceed(() => ({ _tag: "Unanswered" }) as const)
      );
      switch (answer._tag) {
        case "Waiting":
          retries.delete(transactionId);
          if (Equal.equals(progress.get(transactionId), answer.progress))
            return;
          progress.set(transactionId, answer.progress);
          yield* show;
          return;
        case "Recorded":
          retries.delete(transactionId);
          progress.delete(transactionId);
          recorded.add(transactionId);
          known.actions = known.actions.filter(
            (action) =>
              !action.transactions.some(({ id }) => id === transactionId)
          );
          if (!isSettled(answer.receipt)) known.broadcast.add(transactionId);
          known.changed = true;
          yield* changes.open;
          yield* show;
          return;
        case "NotFound":
          // A host that doesn't show the request takes its progress back.
          if (progress.delete(transactionId)) yield* show;
          break;
        case "Unanswered":
      }
      const attempts = (retries.get(transactionId)?.attempts ?? 0) + 1;
      retries.set(transactionId, {
        attempts,
        after: DateTime.addDuration(
          now,
          Duration.min(maxBackoff, Duration.times(interval, 2 ** attempts))
        ),
      });
    });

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
      recorded.clear();
      const listed = yield* discover(api, owner).pipe(
        Effect.timeout(yieldCallTimeout),
        Effect.option
      );
      if (Option.isNone(listed)) {
        const last = Duration.max(interval, delay ?? interval);
        delay = Duration.max(
          last,
          Duration.min(maxBackoff, Duration.times(last, 2))
        );
        // A step last read as valid may have expired since.
        for (const [id, action] of known.checked)
          if (nextYieldStep(action, now)._tag !== "Expired")
            known.checked.delete(id);
        // Still a reading: a wait for a request it no longer lists checks
        // the receipt while the list fails.
        return yield* show;
      }
      const actions = listed.value.filter(
        (action) => !action.transactions.some(({ id }) => recorded.has(id))
      );
      const pending = pendingRequests(actions, owner);
      const pendingIds = new Set(
        pending.map(({ transactionId }) => transactionId)
      );
      for (const id of retries.keys())
        if (!pendingIds.has(id)) retries.delete(id);
      for (const id of progress.keys())
        if (!pendingIds.has(id)) progress.delete(id);
      // Listed again after a read left it out: the host is asked, not Yield.
      for (const id of pendingIds) known.broadcast.delete(id);
      // Broadcast, or ended, by someone else: its receipt tells which.
      for (const { transactionId } of pendingRequests(known.actions, owner))
        if (!pendingIds.has(transactionId)) known.broadcast.add(transactionId);
      if (actionsChanged(known.actions, actions)) known.changed = true;
      known.actions = actions;
      // A broadcast is followed at the idle pace until the chain settles it.
      emptyReads =
        actions.length === 0 && known.broadcast.size === 0 ? emptyReads + 1 : 0;
      delay = waiting ? interval : intervalAfterEmpty(emptyReads);
      knownByOwner.set(ownerId, known);

      const unchecked = new Map<TransactionId, YieldAction>();
      for (const action of actions) {
        const stepId = uncheckedStepId(action, now);
        if (stepId !== null) unchecked.set(stepId, action);
      }
      for (const [id, action] of known.checked) {
        if (!unchecked.has(id)) known.checked.delete(id);
        // An expired step stays expired: only a fresh Review replaces it.
        else if (nextYieldStep(action, now)._tag === "Expired")
          unchecked.delete(id);
      }
      yield* show;

      for (const id of known.broadcast) yield* call(id, followBroadcast(id));
      for (const [stepId, action] of unchecked)
        yield* call(stepId, checkStep(action, stepId));
      for (const request of pending) {
        const retry = retries.get(request.transactionId);
        if (forced || !retry || !DateTime.isGreaterThan(retry.after, now))
          yield* call(request.transactionId, askHost(request, now, interval));
      }
      if (known.changed) yield* changes.open;
    });

    if (knownBefore) yield* show;
    else yield* SubscriptionRef.set(readings, { owner, snapshot: null });
    yield* Effect.forkScoped(reportChanges);
    return yield* Effect.forever(read);
  });

  yield* visibility.changes.pipe(
    Stream.map((state) => state === "visible"),
    // The first is the state now; each later "visible" is a return to the
    // page, even when the "hidden" before it was too brief to be seen.
    Stream.zipWithIndex,
    Stream.runForEach(([visible, index]) =>
      Ref.set(pageVisible, visible).pipe(
        Effect.andThen(visible && index > 0 ? refresh : Effect.void)
      )
    ),
    Effect.forkScoped
  );
  yield* owners.pipe(
    Stream.switchMap((owner) =>
      Stream.fromEffect(
        owner ? Effect.scoped(poll(owner)) : SubscriptionRef.set(readings, null)
      )
    ),
    Stream.runDrain,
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
        Effect.timeout(yieldCallTimeout),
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
      const { snapshot } = reading;
      if (
        !snapshot ||
        !sameWalletScopeOwner(owner, reading.owner) ||
        (yield* hostOf(owner)) === null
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
      return (yield* hostOf(owner)) === null ? Option.none() : receipt;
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
    enabled: Effect.map(config.current, (settings) =>
      canTrackExternalRequests(settings.externalProviders)
    ),
    refresh,
    snapshots: (owner) =>
      SubscriptionRef.changes(readings).pipe(
        Stream.map((reading) =>
          reading && sameWalletScopeOwner(reading.owner, owner)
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
