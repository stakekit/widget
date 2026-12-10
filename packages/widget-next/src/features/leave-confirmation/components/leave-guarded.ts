import { Stream } from "effect";
import { Subscription } from "effect/ui";

import { TransactionWorkflowService } from "../../../services/transaction-workflow/transaction-workflow-service.ts";

/**
 * Whether ending a Transaction Flow's Execution now would abandon work under
 * way, as `onChange` messages. A control that would end it without a
 * navigation, such as disconnecting or switching the wallet, asks first
 * through the Leave Confirmation while it is. It cannot tell which Execution
 * it would end, so its question is never resumable.
 */
export const leaveGuardedSubscription = <M>(
  onChange: (guarded: boolean) => M
) =>
  Subscription.make(
    "leave-guarded",
    Stream.unwrap(
      TransactionWorkflowService.useSync((workflows) => workflows.leaveGuarded)
    ).pipe(Stream.map(onChange))
  );
