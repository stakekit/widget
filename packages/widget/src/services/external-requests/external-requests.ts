import { Context, type Effect } from "effect";

import type {
  ActionTransactionReceipt,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import type {
  ExternalRequestId,
  TransactionId,
} from "../../domain/identity/identifiers.ts";

export type ExternalProgress = {
  readonly approved: boolean;
  readonly approvals?: { readonly received: number; readonly required: number };
  readonly url?: string;
};

export type ExternalRequestsSnapshot = {
  readonly actions: ReadonlyArray<YieldAction>;
  readonly progress: ReadonlyMap<string, ExternalProgress>;
};

/** Workflow commands over the same pending-request Resource Activity watches. */
export class ExternalRequests extends Context.Service<
  ExternalRequests,
  {
    readonly enabled: Effect.Effect<boolean>;
    readonly refresh: Effect.Effect<void>;
    readonly awaitOutcome: (
      txId: TransactionId,
      externalId: ExternalRequestId,
      onProgress: (progress: ExternalProgress) => Effect.Effect<void>
    ) => Effect.Effect<ActionTransactionReceipt>;
  }
>()(
  "@stakekit/widget/services/external-requests/external-requests/ExternalRequests"
) {}
