import {
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Queue,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";

import { unsuccessfulExternalStatus } from "../../domain/activity/action-capabilities.ts";
import type {
  ActionTransaction,
  ActionTransactionReceipt,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import {
  TransactionHash,
  type TransactionId,
} from "../../domain/identity/identifiers.ts";
import { isEvmWalletNetwork } from "../../domain/wallet/network.ts";
import {
  sameWalletScopeOwner,
  walletScopeOwnerKey,
  type WalletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope.ts";
import { YieldOperations } from "../api/operations.ts";
import { YieldResourceSource } from "../api/resource-sources.ts";
import type { ExternalProviderSnapshot } from "../config/external-provider-snapshot.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { WidgetDomainEvents } from "../events/widget-domain-events.ts";
import {
  canTrackExternalRequests,
  ExternalProvider,
} from "../wallet/external-provider.ts";
import { WalletService } from "../wallet/wallet-service.ts";
import type { WalletState } from "../wallet/wallet-state.ts";

export type ExternalProgress = {
  readonly approved: boolean;
  readonly approvals?: { readonly received: number; readonly required: number };
  readonly url?: string;
};

export type ExternalRequestsSnapshot = {
  readonly actions: ReadonlyArray<YieldAction>;
  readonly progress: ReadonlyMap<string, ExternalProgress>;
};

const empty: ExternalRequestsSnapshot = { actions: [], progress: new Map() };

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
          (tx) =>
            tx.network === owner.network &&
            (tx.externalStatus === "PENDING" ||
              (tx.externalStatus === "BROADCASTED" &&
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

const unsuccessful = {
  cancelled: "CANCELLED",
  expired: "EXPIRED",
  failed: "FAILED",
  rejected: "REJECTED",
} as const;

const reconcile = Effect.fn("ExternalRequests.reconcile")(function* (
  operations: YieldOperations["Service"],
  provider: ExternalProvider,
  transaction: ActionTransaction,
  isCurrent: Effect.Effect<boolean>
) {
  const { id: transactionId, externalId } = transaction;
  if (!externalId) return null;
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
        status: unsuccessful[status.status],
      });
  }
});

/** One observer per connected wallet, including when neither Activity nor Steps is mounted. */
export class ExternalRequests extends Context.Service<ExternalRequests>()(
  "@stakekit/widget/services/external-requests/external-requests/ExternalRequests",
  {
    make: Effect.gen(function* () {
      const [wallet, config, api, operations, events] = yield* Effect.all([
        WalletService,
        WidgetConfigService,
        YieldResourceSource,
        YieldOperations,
        WidgetDomainEvents,
      ]);
      type Observed = {
        readonly scope: Observer | null;
        readonly snapshot: ExternalRequestsSnapshot;
      };
      const state = yield* SubscriptionRef.make<Observed>({
        scope: null,
        snapshot: empty,
      });
      const snapshots = (owner: WalletScopeOwnerKey) =>
        SubscriptionRef.changes(state).pipe(
          Stream.map(({ scope, snapshot }) =>
            scope && sameWalletScopeOwner(scope.owner, owner) ? snapshot : empty
          )
        );
      const wake = yield* Queue.dropping<void>(1);
      const refresh = Queue.offer(wake, undefined).pipe(Effect.asVoid);
      const active = yield* Ref.make(0);
      const current = Effect.all([wallet.state, config.current]).pipe(
        Effect.map(([value, settings]) =>
          observer(value, settings.externalProviders)
        ),
        Effect.orElseSucceed(() => null)
      );

      const observe = Effect.fn("ExternalRequests.observe")(function* (
        scope: Observer | null
      ) {
        yield* SubscriptionRef.set(state, { scope, snapshot: empty });
        if (!scope) return;
        const { owner, host } = scope;
        const provider = new ExternalProvider({ current: host });
        const isCurrent = Effect.map(current, (value) =>
          sameObserver(scope, value)
        );
        const changed = events.publish({
          _tag: "TransactionWorkflowResourcesChanged",
          owner,
          workflowKind: "Yield",
        });
        let failures = 0;
        while (true) {
          const { snapshot: previous } = yield* SubscriptionRef.get(state);
          const result = yield* discover(api, owner).pipe(Effect.option);
          if (Option.isSome(result)) {
            const actions = result.value;
            const pending = actions.flatMap((action) =>
              action.transactions.filter(
                (tx) =>
                  tx.network === owner.network &&
                  tx.externalStatus === "PENDING" &&
                  !tx.hash
              )
            );
            const progress = new Map<string, ExternalProgress>();
            const resolved = new Set<TransactionId>();
            let unavailable = false;
            yield* Effect.forEach(
              pending,
              Effect.fnUntraced(function* (tx) {
                const outcome = yield* reconcile(
                  operations,
                  provider,
                  tx,
                  isCurrent
                ).pipe(Effect.orElseSucceed(() => null));
                if (!outcome) unavailable = true;
                else if ("approved" in outcome) progress.set(tx.id, outcome);
                else resolved.add(tx.id);
              }),
              { concurrency: 4, discard: true }
            );
            const remaining = actions.filter(
              (action) => !action.transactions.some((tx) => resolved.has(tx.id))
            );
            yield* SubscriptionRef.set(state, {
              scope,
              snapshot: { actions: remaining, progress },
            });
            if (
              resolved.size ||
              previous.actions.some(
                (old) =>
                  !remaining.some(
                    (action) =>
                      action.id === old.id && action.status === old.status
                  )
              )
            )
              yield* changed;
            failures = unavailable && progress.size === 0 ? failures + 1 : 0;
          } else {
            failures++;
            // An unavailable lookup must never keep showing privileged host data.
            yield* SubscriptionRef.set(state, {
              scope,
              snapshot: { actions: previous.actions, progress: empty.progress },
            });
          }
          const seconds = (yield* Ref.get(active)) > 0 ? 3 : 30;
          yield* Queue.take(wake).pipe(
            Effect.timeoutOption(
              Duration.seconds(Math.min(120, seconds * 2 ** failures))
            )
          );
        }
      });

      // Provider presence is fixed at bootstrap. Ordinary wallets need neither
      // a second wallet subscription nor a page-visibility listener.
      if ((yield* config.current).externalProviders) {
        yield* Stream.zipLatest(wallet.states, config.values).pipe(
          Stream.map(([value, settings]) =>
            observer(value, settings.externalProviders)
          ),
          Stream.changesWith(sameObserver),
          Stream.switchMap((scope) => Stream.fromEffect(observe(scope))),
          Stream.runDrain,
          Effect.forkScoped
        );
        if (typeof document !== "undefined") {
          yield* Stream.fromEventListener(document, "visibilitychange").pipe(
            Stream.filter(() => document.visibilityState === "visible"),
            Stream.runForEach(() => refresh),
            Effect.forkScoped
          );
        }
      }
      // Steps observes the same reconciliation as Activity. Once the request
      // disappears from discovery (including a host-first report), read the
      // original step for its authoritative outcome, never send it again.
      const awaitOutcome = Effect.fn("ExternalRequests.awaitOutcome")(
        function* (
          txId: TransactionId,
          externalId: string,
          onProgress: (progress: ExternalProgress) => Effect.Effect<void>
        ): Effect.fn.Return<ActionTransactionReceipt> {
          const initial = yield* wallet.state.pipe(Effect.option);
          if (
            Option.isNone(initial) ||
            initial.value.connection.status !== "connected"
          )
            return yield* Effect.interrupt;
          const owner = walletScopeOwnerKey(initial.value.connection);
          const observeStep = Effect.fnUntraced(function* ({
            scope,
            snapshot,
          }: Observed) {
            // A new provider for this wallet can resume the same Execution, but
            // must not inherit its predecessor's link or approval counts.
            const origin = yield* current;
            if (
              !scope ||
              !sameWalletScopeOwner(owner, scope.owner) ||
              !sameObserver(scope, origin) ||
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
                    tx.externalId === externalId &&
                    tx.externalStatus === "PENDING"
                )
              )
            ) {
              yield* onProgress(
                snapshot.progress.get(txId) ?? { approved: false }
              );
              return Option.none<ActionTransactionReceipt>();
            }
            const receipt = yield* operations
              .getTransactionStatus(
                { transactionId: txId },
                { background: true }
              )
              .pipe(Effect.option);
            const latest = yield* current;
            if (!sameObserver(scope, latest))
              return Option.none<ActionTransactionReceipt>();
            return Option.filter(
              receipt,
              (tx) =>
                tx.externalId === externalId &&
                (tx.hash !== null || unsuccessfulExternalStatus(tx) !== null)
            );
          });
          return yield* Effect.acquireUseRelease(
            Ref.update(active, (n) => n + 1),
            () =>
              refresh.pipe(
                Effect.andThen(
                  SubscriptionRef.changes(state).pipe(
                    Stream.switchMap((value) =>
                      Stream.fromEffect(observeStep(value))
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
                  )
                )
              ),
            () => Ref.update(active, (n) => n - 1)
          );
        }
      );
      return { snapshots, refresh, awaitOutcome };
    }),
  }
) {
  static readonly layer = Layer.effect(ExternalRequests, ExternalRequests.make);
}
