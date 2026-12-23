import { Context, Effect, Layer, Stream } from "effect";

import type { WalletScopeOwner } from "../../domain/wallet/wallet-scope.ts";
import { projectTransactionExecution } from "./internal/execution.ts";
import type { WalletRequestStatus } from "./internal/wallet-requests.ts";
import type { TransactionExecution } from "./transaction-execution.ts";
import type {
  TransactionWorkflowInput,
  TransactionWorkflowInputError,
} from "./transaction-workflow-model.ts";
import {
  type TransactionWorkflowHandle,
  TransactionWorkflowService,
} from "./transaction-workflow-service.ts";

/**
 * The Transaction Workflow seam a Transaction Flow runs its Execution
 * through (spec §5): an Execution is a Stream of execution facts whose
 * consumption is the workflow's lifetime, and commands reach it by its
 * Execution id, since a handle cannot live in a Model. Wallet requests and
 * Held Hash registration stay in the Transaction Workflow service's own
 * lifetime, so a wallet answering after the Execution ended is still
 * registered.
 */
export class TransactionExecutions extends Context.Service<
  TransactionExecutions,
  {
    /**
     * Runs the workflow of `input` as Execution `id` while the Stream is
     * consumed: its progress, starting with the current snapshot.
     */
    readonly run: (
      id: string,
      input: TransactionWorkflowInput
    ) => Stream.Stream<TransactionExecution, TransactionWorkflowInputError>;
    /** Retries the failed step of running Execution `id`; nothing otherwise. */
    readonly retry: (id: string) => Effect.Effect<void>;
    /**
     * What became of `owner`'s latest requests to a Raw External Provider,
     * also of one whose Execution ended before the host answered.
     */
    readonly walletRequest: (
      owner: WalletScopeOwner
    ) => Stream.Stream<WalletRequestStatus>;
  }
>()(
  "@stakekit/widget/services/transaction-workflow/transaction-executions/TransactionExecutions"
) {
  static readonly layer = Layer.effect(
    TransactionExecutions,
    Effect.gen(function* () {
      const workflows = yield* TransactionWorkflowService;
      const running = new Map<string, TransactionWorkflowHandle>();
      return TransactionExecutions.of({
        run: (id, input) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const handle = yield* workflows.make(input);
              running.set(id, handle);
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  if (running.get(id) === handle) running.delete(id);
                })
              );
              return Stream.map(handle.states, projectTransactionExecution);
            })
          ),
        walletRequest: workflows.walletRequest,
        retry: (id) =>
          Effect.suspend(
            () => running.get(id)?.dispatch({ _tag: "Retry" }) ?? Effect.void
          ),
      });
    })
  );
}
