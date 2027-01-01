import { Stream } from "effect";
import { Subscription } from "effect/ui";

import { TransactionWorkflowService } from "../../../services/transaction-workflow/transaction-workflow-service.ts";

type LeaveGuard = Readonly<{ guarded: boolean; requestOpen: boolean }>;

/**
 * Whether ending a Transaction Flow's Execution now would abandon work under
 * way, and whether its wallet could still send what it was asked for, as
 * `onChange` messages. A control that would end it without a navigation, such
 * as disconnecting or switching the wallet, asks first through the Leave
 * Confirmation while it is guarded. It cannot tell which Execution it would
 * end, so its question is never resumable.
 */
export const leaveGuardedSubscription = <M>(
  onChange: (guard: LeaveGuard) => M
) =>
  Subscription.make(
    "leave-guarded",
    Stream.unwrap(
      TransactionWorkflowService.useSync((workflows) =>
        workflows.leaveGuarded.pipe(
          Stream.switchMap((guarded): Stream.Stream<LeaveGuard> =>
            guarded
              ? Stream.map(workflows.requestOpen, (requestOpen) => ({
                  guarded,
                  requestOpen,
                }))
              : Stream.succeed({ guarded, requestOpen: false })
          )
        )
      )
    ).pipe(Stream.map(onChange))
  );
