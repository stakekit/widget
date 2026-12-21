import type { ActionStatus, TransactionStatus } from "../action/rules.ts";
import type { YieldAction } from "../earn/action-models.ts";
import type { ExternalRequest } from "../earn/external-request.ts";

const hasEnded: Readonly<Record<ActionStatus, boolean>> = {
  CREATED: false,
  WAITING_FOR_NEXT: false,
  PROCESSING: false,
  STALE: false,
  SUCCESS: true,
  FAILED: true,
  CANCELED: true,
};

/** A verified broadcast supersedes the outcome its host had reported. */
const requestProgress: Readonly<Record<ExternalRequest["_tag"], number>> = {
  Pending: 1,
  Ended: 2,
  Broadcast: 3,
};

/** Unsent, signed, sent (whether or not the chain shows it yet), then done. */
const transactionProgress: Readonly<Record<TransactionStatus, number>> = {
  CREATED: 0,
  BLOCKED: 0,
  WAITING_FOR_SIGNATURE: 0,
  SIGNED: 1,
  BROADCASTED: 2,
  PENDING: 2,
  NOT_FOUND: 2,
  CONFIRMED: 3,
  FAILED: 3,
  SKIPPED: 3,
};

const isFurtherAlong = (candidate: YieldAction, than: YieldAction) => {
  let requests = 0;
  let transactions = 0;
  for (const { external, status } of candidate.transactions) {
    if (external !== null) requests += requestProgress[external._tag];
    transactions += transactionProgress[status];
  }
  for (const { external, status } of than.transactions) {
    if (external !== null) requests -= requestProgress[external._tag];
    transactions -= transactionProgress[status];
  }
  if (requests !== 0) return requests > 0;
  return hasEnded[candidate.status] === hasEnded[than.status]
    ? transactions > 0
    : hasEnded[candidate.status];
};

/**
 * The newest of several reads of one Yield Action. Reads carry no version
 * and can arrive out of order, but progress only moves forward: the newest
 * is the one whose External Requests got furthest, then an ended action,
 * then the one whose transactions got furthest. The earlier argument wins a
 * tie, so pass the most recently polled read first.
 */
export const newestYieldAction = (
  first: YieldAction,
  ...others: ReadonlyArray<YieldAction>
): YieldAction =>
  others.reduce(
    (newest, read) => (isFurtherAlong(read, newest) ? read : newest),
    first
  );
