import {
  Clock,
  Duration,
  Effect,
  Layer,
  Option,
  Queue,
  Ref,
  Schema,
  Stream,
} from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import {
  type ActionTransactionReceipt,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import type { UnsuccessfulExternalStatus } from "../../domain/earn/external-request.ts";
import {
  TransactionHash,
  type TransactionId,
  type ExternalRequestId,
} from "../../domain/identity/identifiers.ts";
import { isEvmWalletNetwork } from "../../domain/wallet/network.ts";
import {
  sameWalletScopeOwner,
  walletScopeOwnerKey,
  type WalletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope.ts";
import { YieldOperations } from "../../services/api/operations.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
import type { ExternalProviderSnapshot } from "../../services/config/external-provider-snapshot.ts";
import { WidgetConfigService } from "../../services/config/widget-config.ts";
import { WidgetDomainEvents } from "../../services/events/widget-domain-events.ts";
import {
  ExternalRequests,
  type ExternalProgress,
  type ExternalRequestsSnapshot,
} from "../../services/external-requests/external-requests.ts";
import {
  canTrackExternalRequests,
  ExternalProvider,
} from "../../services/wallet/external-provider.ts";
import { WalletService } from "../../services/wallet/wallet-service.ts";
import type { WalletState } from "../../services/wallet/wallet-state.ts";
import { WalletScopeOwnerArgs, walletScopeOwnerArgs } from "../conventions.ts";

const empty: ExternalRequestsSnapshot = { actions: [], progress: new Map() };

/** How often requests are read: faster for the first minute Steps waits for one. */
const idleInterval = 30_000;
const waitingInterval = 3_000;
const waitingFor = 60_000;
const maxBackoff = 120_000;

type Observer = {
  readonly owner: WalletScopeOwnerKey;
  readonly host: ExternalProviderSnapshot;
};

// Configuration and the normalized wallet can change in either order. Never
// give one provider the other wallet's request IDs during the transition.
const observer = (
  { connection }: WalletState,
  host: ExternalProviderSnapshot | undefined
): Observer | null => {
  if (connection.status !== "connected" || !canTrackExternalRequests(host))
    return null;
  const owner = walletScopeOwnerKey(connection);
  const address = isEvmWalletNetwork(owner.network)
    ? host.currentAddress.toLowerCase()
    : host.currentAddress;
  if (
    owner.address !== address ||
    (host.currentChain !== undefined &&
      host.currentChain !== connection.chain.id)
  )
    return null;
  return { owner, host };
};

const sameObserver = (left: Observer | null, right: Observer | null) =>
  left === right ||
  (left !== null &&
    right !== null &&
    left.host.provider === right.host.provider &&
    sameWalletScopeOwner(left.owner, right.owner));

const discover = Effect.fn("ExternalRequests.discover")(function* (
  api: YieldResourceSource["Service"],
  owner: WalletScopeOwnerKey
) {
  const found = new Map<string, YieldAction>();
  let offset = 0;
  while (true) {
    const page = yield* api.listActivity({
      address: owner.address,
      network: owner.network,
      pendingExternal: true,
      offset,
      limit: 50,
    });
    for (const action of page.items ?? []) {
      if (
        sameWalletScopeOwner(
          { address: action.address, network: owner.network },
          owner
        ) &&
        action.transactions.some(
          ({ external, network }) =>
            network === owner.network &&
            (external?._tag === "Pending" ||
              (external?._tag === "Broadcast" &&
                action.status === "WAITING_FOR_NEXT"))
        )
      ) {
        found.set(action.id, action);
      }
    }
    offset += page.limit;
    if (page.limit <= 0 || offset >= page.total) return [...found.values()];
  }
});

/** The host's terminal outcomes, in the vocabulary Yield persists. */
const outcomeByHostStatus = {
  cancelled: "CANCELLED",
  expired: "EXPIRED",
  failed: "FAILED",
  rejected: "REJECTED",
} as const satisfies Record<
  Lowercase<UnsuccessfulExternalStatus>,
  UnsuccessfulExternalStatus
>;

type PendingRequest = Readonly<{
  externalId: ExternalRequestId;
  transactionId: TransactionId;
}>;

const reconcile = Effect.fn("ExternalRequests.reconcile")(function* (
  operations: YieldOperations["Service"],
  provider: ExternalProvider,
  { externalId, transactionId }: PendingRequest,
  isCurrent: Effect.Effect<boolean>
) {
  const status = yield* provider
    .getTransactionStatus(externalId)
    .pipe(Effect.timeout("10 seconds"));
  if (!(yield* isCurrent)) return null;
  switch (status.status) {
    case "not_found":
      return null;
    case "approved":
    case "pending":
      return {
        approved: status.status === "approved",
        ...(status.approvals && { approvals: status.approvals }),
        ...(status.url && { url: status.url }),
      } satisfies ExternalProgress;
    case "broadcast":
      return yield* operations.submitTransactionHashInBackground({
        transactionId,
        payload: { hash: TransactionHash.make(status.txHash) },
      });
    default:
      return yield* operations.reportExternalTransaction({
        transactionId,
        externalId,
        status: outcomeByHostStatus[status.status],
      });
  }
});

const Progress = Schema.Struct({
  approved: Schema.Boolean,
  approvals: Schema.optionalKey(
    Schema.Struct({ received: Schema.Int, required: Schema.Int })
  ),
  url: Schema.optionalKey(Schema.String),
});

/** One stream per wallet, kept open while that wallet is connected, even outside Activity. */
export class PendingExternalRequests extends Query.StreamService<PendingExternalRequests>()(
  "@stakekit/widget/queries/PendingExternalRequests",
  {
    args: { owner: WalletScopeOwnerArgs },
    idleTimeToLive: 0,
    server: false,
    success: Schema.Struct({
      actions: Schema.Array(Schema.toType(YieldAction)),
      progress: Schema.ReadonlyMap(Schema.String, Progress),
    }),
  }
) {}

const makePendingExternalRequests = Effect.gen(function* () {
  const [wallet, config, api, operations, events] = yield* Effect.all([
    WalletService,
    WidgetConfigService,
    YieldResourceSource,
    YieldOperations,
    WidgetDomainEvents,
  ]);
  const wake = yield* Queue.dropping<void>(1);
  const refresh = Queue.offer(wake, undefined).pipe(Effect.asVoid);
  const visibility = yield* Query.Visibility;
  const waitingUntil = yield* Ref.make(0);
  const current = Effect.all([wallet.state, config.current]).pipe(
    Effect.map(([value, settings]) =>
      observer(value, settings.externalProviders)
    ),
    Effect.orElseSucceed(() => null)
  );
  const observers = Stream.zipLatest(wallet.states, config.values).pipe(
    Stream.map(([value, settings]) =>
      observer(value, settings.externalProviders)
    ),
    Stream.changesWith(sameObserver),
    Stream.orDie
  );

  const poll = (scope: Observer) => {
    const { owner, host } = scope;
    const provider = new ExternalProvider({ current: host });
    // The wallet is mutable outside Effect. Check identity at the write boundary;
    // stream interruption owns the lifetime of all reads.
    const isCurrent = Effect.map(current, (value) =>
      sameObserver(scope, value)
    );
    let previous = empty;
    const retries = new Map<
      TransactionId,
      { attempts: number; after: number }
    >();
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
    const tick = Effect.gen(function* () {
      const woken = delay > 0 ? yield* nextWake : Option.none();
      const forced = Option.isSome(woken);
      const now = yield* Clock.currentTimeMillis;
      const interval =
        now < (yield* Ref.get(waitingUntil)) ? waitingInterval : idleInterval;
      const result = yield* discover(api, owner).pipe(Effect.option);
      if (Option.isNone(result)) {
        delay = Math.min(maxBackoff, Math.max(interval, delay) * 2);
        // A new value, so a wait still checks its receipt while the list fails.
        return { ...previous };
      }
      delay = interval;
      const actions = result.value;
      const pending = actions.flatMap((action) =>
        action.transactions.flatMap(
          ({ external, id, network }): ReadonlyArray<PendingRequest> =>
            network === owner.network && external?._tag === "Pending"
              ? [{ externalId: external.id, transactionId: id }]
              : []
        )
      );
      // The host's last answer stands until it gives another.
      const progress = new Map<string, ExternalProgress>();
      for (const { transactionId } of pending) {
        const last = previous.progress.get(transactionId);
        if (last) progress.set(transactionId, last);
      }
      const resolved = new Set<TransactionId>();
      for (const id of retries.keys())
        if (!pending.some(({ transactionId }) => transactionId === id))
          retries.delete(id);
      yield* Effect.forEach(
        pending,
        Effect.fnUntraced(function* (request) {
          const { transactionId } = request;
          const retry = retries.get(transactionId);
          if (!forced && retry && retry.after > now) return;
          const outcome = yield* reconcile(
            operations,
            provider,
            request,
            isCurrent
          ).pipe(Effect.option);
          if (Option.isNone(outcome) || outcome.value === null) {
            // A host that no longer shows the request takes its progress back.
            if (Option.isSome(outcome)) progress.delete(transactionId);
            const attempts = (retry?.attempts ?? 0) + 1;
            retries.set(transactionId, {
              attempts,
              after: now + Math.min(maxBackoff, interval * 2 ** attempts),
            });
            return;
          }
          retries.delete(transactionId);
          if ("approved" in outcome.value)
            progress.set(transactionId, outcome.value);
          else resolved.add(transactionId);
        }),
        { concurrency: 4, discard: true }
      );
      const remaining = resolved.size
        ? actions.filter(
            (action) => !action.transactions.some((tx) => resolved.has(tx.id))
          )
        : actions;
      if (
        resolved.size ||
        previous.actions.length !== remaining.length ||
        previous.actions.some((action, index) => {
          const next = remaining[index];
          return (
            !next ||
            action.id !== next.id ||
            action.status !== next.status ||
            action.transactions.some(
              (tx, i) =>
                tx.external?._tag !== next.transactions[i]?.external?._tag ||
                tx.status !== next.transactions[i]?.status
            )
          );
        })
      )
        yield* events.publish({
          _tag: "TransactionWorkflowResourcesChanged",
          owner,
          workflowKind: "Yield",
        });
      previous = { actions: remaining, progress };
      return previous;
    });
    return Stream.concat(Stream.succeed(empty), Stream.fromEffectRepeat(tick));
  };

  const queryLayer = PendingExternalRequests.toLayer(({ owner }) =>
    observers.pipe(
      Stream.switchMap((scope) =>
        scope && sameWalletScopeOwner(scope.owner, owner)
          ? poll(scope)
          : Stream.succeed(empty)
      )
    )
  );
  const commands = Layer.effect(
    ExternalRequests,
    Effect.gen(function* () {
      const resources = yield* Effect.context<
        PendingExternalRequests | Query.Cache
      >();
      if ((yield* config.current).externalProviders) {
        yield* observers.pipe(
          Stream.switchMap((scope) =>
            scope
              ? PendingExternalRequests.changes({
                  owner: walletScopeOwnerArgs(scope.owner),
                })
              : Stream.empty
          ),
          Stream.runDrain,
          Effect.forkScoped
        );
        yield* Effect.acquireRelease(
          Effect.sync(() =>
            visibility.subscribe((visible) => {
              if (visible) Queue.offerUnsafe(wake, undefined);
            })
          ),
          (unsubscribe) => Effect.sync(unsubscribe)
        );
      }
      const awaitOutcome = Effect.fn("ExternalRequests.awaitOutcome")(
        function* (
          txId: TransactionId,
          externalId: ExternalRequestId,
          onProgress: (progress: ExternalProgress) => Effect.Effect<void>
        ): Effect.fn.Return<ActionTransactionReceipt> {
          const initial = yield* wallet.state.pipe(Effect.option);
          if (
            Option.isNone(initial) ||
            initial.value.connection.status !== "connected"
          )
            return yield* Effect.interrupt;
          const owner = walletScopeOwnerKey(initial.value.connection);
          const observeStep = Effect.fnUntraced(function* (
            snapshot: ExternalRequestsSnapshot
          ) {
            const origin = yield* current;
            if (
              !origin ||
              !sameWalletScopeOwner(owner, origin.owner) ||
              snapshot === empty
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
              yield* onProgress(
                snapshot.progress.get(txId) ?? { approved: false }
              );
              return Option.none<ActionTransactionReceipt>();
            }
            // The host may have reported directly. An absent discovery row isn't
            // proof of an outcome; only Yield's receipt for this request is.
            const receipt = yield* operations
              .getTransactionStatus(
                { transactionId: txId },
                { background: true }
              )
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
          const wait = PendingExternalRequests.changes({
            owner: walletScopeOwnerArgs(owner),
          }).pipe(
            Stream.map((result) =>
              Option.getOrElse(AsyncResult.value(result), () => empty)
            ),
            Stream.switchMap((snapshot) =>
              Stream.fromEffect(observeStep(snapshot))
            ),
            Stream.filter(Option.isSome),
            Stream.map((receipt) => receipt.value),
            Stream.runHead,
            Effect.flatMap(
              Option.match({
                onSome: Effect.succeed,
                onNone: () => Effect.interrupt,
              })
            ),
            Effect.provide(resources)
          );
          return yield* Effect.acquireUseRelease(
            Effect.flatMap(Clock.currentTimeMillis, (now) =>
              Ref.set(waitingUntil, now + waitingFor)
            ),
            () => refresh.pipe(Effect.andThen(wait)),
            () => Ref.set(waitingUntil, 0)
          );
        }
      );
      return ExternalRequests.of({
        enabled: Effect.map(config.current, (settings) =>
          canTrackExternalRequests(settings.externalProviders)
        ),
        refresh,
        awaitOutcome,
      });
    })
  );
  return commands.pipe(Layer.provideMerge(queryLayer));
});

export const pendingExternalRequestsLayer = Layer.unwrap(
  makePendingExternalRequests
);
