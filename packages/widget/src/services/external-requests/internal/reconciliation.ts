import { type DateTime, Duration, Effect } from "effect";

import { isTransactionError } from "../../../domain/action/rules";
import {
  needsBlockhashCheck,
  nextYieldStep,
} from "../../../domain/activity/action-capabilities";
import type {
  ActionTransactionReceipt,
  YieldAction,
} from "../../../domain/earn/action-models";
import type { UnsuccessfulExternalStatus } from "../../../domain/earn/external-request";
import type {
  ExternalRequestId,
  TransactionId,
} from "../../../domain/identity/identifiers";
import {
  sameWalletScopeOwner,
  type WalletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope";
import type { YieldOperations } from "../../api/operations";
import type { YieldResourceSource } from "../../api/resource-sources";
import type { ExternalProviderSnapshot } from "../../config/external-provider-snapshot";
import { ExternalProvider } from "../../wallet/external-provider";

/**
 * How long a call to Yield may take before it counts as failed. One that never
 * ends would otherwise keep its transaction from being asked about again.
 */
export const yieldCallTimeout = Duration.seconds(30);

/**
 * The owner's Yield Actions with a pending External Transaction Request, or
 * with a next step after one that was broadcast or that it went on without.
 */
export const discover = Effect.fn("ExternalRequests.discover")(function* (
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
            external !== null &&
            (external._tag === "Pending" ||
              action.status === "WAITING_FOR_NEXT")
        )
      ) {
        found.set(action.id, action);
      }
    }
    offset += page.limit;
    if (page.limit <= 0 || offset >= page.total) return [...found.values()];
  }
});

export type PendingRequest = Readonly<{
  externalId: ExternalRequestId;
  transactionId: TransactionId;
}>;

export const pendingRequests = (
  actions: ReadonlyArray<YieldAction>,
  owner: WalletScopeOwnerKey
): ReadonlyArray<PendingRequest> =>
  actions.flatMap((action) =>
    action.transactions.flatMap(
      ({ external, id, network }): ReadonlyArray<PendingRequest> =>
        network === owner.network && external?._tag === "Pending"
          ? [{ externalId: external.id, transactionId: id }]
          : []
    )
  );

/**
 * The step a listed action could continue with if its blockhash is still
 * valid, which only Yield's own read of the action tells; null for any other
 * action.
 */
export const uncheckedStepId = (
  action: YieldAction,
  now: DateTime.Utc
): TransactionId | null => {
  if (!needsBlockhashCheck(action)) return null;
  const next = nextYieldStep(action, now);
  return next._tag === "Signable" ? next.transaction.id : null;
};

/** Whether a transaction's outcome is final: on-chain, or ended by its host. */
export const isSettled = ({ external, status }: ActionTransactionReceipt) =>
  external?._tag === "Ended" ||
  status === "CONFIRMED" ||
  status === "SKIPPED" ||
  isTransactionError(status);

/** Whether two lists differ in their actions, or in how far any of them got. */
export const actionsChanged = (
  previous: ReadonlyArray<YieldAction>,
  next: ReadonlyArray<YieldAction>
) =>
  previous.length !== next.length ||
  previous.some((action, index) => {
    const other = next[index];
    return (
      !other ||
      action.id !== other.id ||
      action.status !== other.status ||
      action.transactions.some(
        (transaction, i) =>
          transaction.external?._tag !==
            other.transactions[i]?.external?._tag ||
          transaction.status !== other.transactions[i]?.status
      )
    );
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

/**
 * Asks the host about one request and records its outcome with Yield. `host`
 * is the wallet configured now for the request's owner, null once that owner
 * isn't connected: an answer that comes after is dropped, never recorded. One
 * that comes after the host passed a new provider for the same owner counts: a
 * host that renders again builds one each time, and the ID names one request,
 * whichever provider answers for it. A refused lookup may deny this user the
 * request, so it reads as one not found.
 */
export const reconcile = Effect.fn("ExternalRequests.reconcile")(function* (
  operations: YieldOperations["Service"],
  host: Effect.Effect<ExternalProviderSnapshot | null>,
  { externalId, transactionId }: PendingRequest
) {
  const asked = yield* host;
  if (asked === null) return { _tag: "Unanswered" } as const;
  const provider = new ExternalProvider({ current: asked });
  const status = yield* provider.getTransactionStatus(externalId).pipe(
    Effect.catchTag("ExternalProviderError", () =>
      Effect.succeed({ status: "not_found" } as const)
    ),
    Effect.timeout("10 seconds")
  );
  if ((yield* host) === null) return { _tag: "Unanswered" } as const;
  switch (status.status) {
    case "not_found":
      return { _tag: "NotFound" } as const;
    case "approved":
    case "pending":
      return {
        _tag: "Waiting",
        progress: {
          approved: status.status === "approved",
          ...(status.approvals && { approvals: status.approvals }),
          ...(status.url && { url: status.url }),
        },
      } as const;
    case "broadcast":
      return {
        _tag: "Recorded",
        receipt: yield* operations
          .submitTransactionHashInBackground({
            transactionId,
            payload: { hash: status.txHash },
          })
          .pipe(Effect.timeout(yieldCallTimeout)),
      } as const;
    default:
      return {
        _tag: "Recorded",
        receipt: yield* operations
          .reportExternalTransaction({
            transactionId,
            externalId,
            status: outcomeByHostStatus[status.status],
          })
          .pipe(Effect.timeout(yieldCallTimeout)),
      } as const;
  }
});
