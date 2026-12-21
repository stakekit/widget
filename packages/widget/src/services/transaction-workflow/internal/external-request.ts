import { DateTime, Effect, Equal, Option } from "effect";

import {
  nextYieldStep,
  unsuccessfulExternalStatus,
  type UnsuccessfulExternalStatus,
} from "../../../domain/activity/action-capabilities.ts";
import type { ActionTransactionReceipt } from "../../../domain/earn/action-models.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import { YieldResourceSource } from "../../api/resource-sources.ts";
import {
  ExternalRequests,
  type ExternalProgress,
} from "../../external-requests/external-requests.ts";
import {
  makeTransactionSignError,
  type TransactionSignFailureReason,
  TransactionWorkflowInvariantError,
} from "../transaction-workflow-model.ts";
import {
  getCurrentTransactionWorkflowTransactionFor,
  getTransactionWorkflowId,
  updateCurrentTransactionWorkflowTransaction,
} from "./model.ts";
import {
  findTransaction,
  getCurrentTransactionWorkflowBatch,
  type TransactionWorkflowContext,
} from "./state.ts";

/** `context` with the host's latest progress on its current request. */
export const withExternalProgress = (
  context: TransactionWorkflowContext,
  progress: ExternalProgress
): TransactionWorkflowContext =>
  updateCurrentTransactionWorkflowTransaction({
    context,
    update: (current) =>
      current.meta.external === null
        ? current
        : {
            ...current,
            meta: {
              ...current.meta,
              external: { ...current.meta.external, progress },
            },
          },
  });

/**
 * What the host's answer to a registered External Request leads to: the hash
 * it broadcast, recorded as the transaction's submission so it is confirmed
 * like any other, or how the host ended the request.
 */
export const settleExternalRequest = (
  context: TransactionWorkflowContext,
  receipt: ActionTransactionReceipt
):
  | { readonly _tag: "Broadcast"; readonly context: TransactionWorkflowContext }
  | { readonly _tag: "Ended"; readonly outcome: UnsuccessfulExternalStatus }
  | null => {
  const current = getCurrentTransactionWorkflowTransactionFor(context, "Yield");
  const batch = getCurrentTransactionWorkflowBatch(context);
  if (!current || !batch) return null;
  const { hash } = receipt;
  if (hash !== null) {
    const submissionIndex = context.submissions.length;
    return {
      _tag: "Broadcast",
      context: updateCurrentTransactionWorkflowTransaction({
        context: {
          ...context,
          submissions: [
            ...context.submissions,
            {
              batchId: batch.id,
              hash,
              link: receipt.explorerUrl ?? null,
              signedPayload: null,
              source: current.source,
              status: receipt.status ?? null,
              transactionId: current.source.transaction.id,
            },
          ],
        },
        update: (transaction) => ({
          ...transaction,
          meta: {
            ...transaction.meta,
            broadcasted: true,
            external:
              transaction.meta.external === null
                ? null
                : { ...transaction.meta.external, progress: null },
            signedTx: hash,
            submissionIndex,
          },
        }),
      }),
    };
  }
  const outcome = unsuccessfulExternalStatus(receipt);
  return outcome === null ? null : { _tag: "Ended", outcome };
};

/**
 * Awaits the host's answer to a registered External Request through the
 * shared reconciliation, reporting its progress meanwhile.
 */
export const makeAwaitExternalOutcome = Effect.gen(function* () {
  const requests = yield* ExternalRequests;

  return (
    context: TransactionWorkflowContext,
    onProgress: (progress: ExternalProgress) => Effect.Effect<void>
  ): Effect.Effect<ActionTransactionReceipt> => {
    const current = getCurrentTransactionWorkflowTransactionFor(
      context,
      "Yield"
    );
    const external = current?.meta.external;
    if (!current || !external?.registered) {
      return Effect.die(
        new TransactionWorkflowInvariantError({
          message: "Only a registered External Request can be awaited.",
          workflowId: getTransactionWorkflowId(context.domain),
        })
      );
    }
    return requests.awaitOutcome(
      current.source.transaction.id,
      external.id,
      onProgress
    );
  };
});

/**
 * Read the action again before continuing or advancing in an opted-in
 * wallet. Even after an immediate result another session may have registered
 * the next step. A known External Request always requires this check.
 * It is signed only while Yield still offers it, with the same payload, to
 * the same wallet; a request another session registered for it is awaited
 * instead.
 * A read that fails only stops this attempt: retrying reads again.
 */
export const makeCheckNextStep = Effect.gen(function* () {
  const resources = yield* YieldResourceSource;
  const requests = yield* ExternalRequests;

  return Effect.fn("TransactionWorkflow.checkNextStep")(function* ({
    context,
    continuation,
    expectedOwner,
  }: {
    readonly context: TransactionWorkflowContext;
    readonly continuation: boolean;
    readonly expectedOwner: WalletScopeOwner;
  }) {
    const current = getCurrentTransactionWorkflowTransactionFor(
      context,
      "Yield"
    );
    const actionMeta =
      context.domain._tag === "Yield" ? context.domain.actionMeta : null;
    if (!current || !actionMeta) return { _tag: "Sign" } as const;
    const transaction = current.source.transaction;
    const batch = getCurrentTransactionWorkflowBatch(context);
    const index = context.currentTransactionIndex ?? 0;
    // Neither Direct conversion nor the preceding action of an instant exit
    // makes the first transaction of a freshly prepared action a next step.
    const advancing =
      index !== context.finalize?.position &&
      batch?.transactions[index - 1]?.source._tag === "Yield";
    if (
      !findTransaction(context, ({ meta }) => meta.external !== null) &&
      (transaction.isMessage ||
        !(continuation || advancing) ||
        !(yield* requests.enabled))
    ) {
      return { _tag: "Sign" } as const;
    }
    const fail = (reason: TransactionSignFailureReason) =>
      makeTransactionSignError({
        batchId: batch?.id ?? "unknown",
        network: transaction.network,
        reason,
        transactionId: transaction.id,
        workflowId: getTransactionWorkflowId(context.domain),
      });

    const read = yield* resources
      .getActivityAction(actionMeta.actionId)
      .pipe(
        Effect.mapError((cause) => fail({ _tag: "NextStepUnavailable", cause }))
      );
    const invalid = fail({ _tag: "NextStepInvalid" });
    if (Option.isNone(read)) return yield* invalid;
    const action = read.value;
    if (
      action.id !== actionMeta.actionId ||
      !sameWalletScopeOwner(expectedOwner, {
        address: action.address,
        network: expectedOwner.network,
      })
    ) {
      return yield* invalid;
    }

    const now = yield* DateTime.now;
    const next = nextYieldStep(action, now);
    if (
      next._tag === "Unavailable" ||
      next.transaction.id !== transaction.id ||
      next.transaction.network !== expectedOwner.network
    ) {
      return yield* invalid;
    }
    // Its payload's own expiry passed: only a fresh Review rebuilds it.
    if (next._tag === "Expired") {
      return yield* fail({ _tag: "NextStepExpired" });
    }
    // The held payload is signed only while Yield still offers it unchanged.
    if (next._tag === "Signable") {
      return Equal.equals(
        next.transaction.unsignedTransaction,
        transaction.unsignedTransaction
      )
        ? ({ _tag: "Sign" } as const)
        : yield* invalid;
    }

    const externalId = next.transaction.externalId;
    if (externalId == null) return yield* invalid;
    return {
      _tag: "Await",
      context: updateCurrentTransactionWorkflowTransaction({
        context,
        update: (current) => ({
          ...current,
          meta: {
            ...current.meta,
            external: { id: externalId, progress: null, registered: true },
          },
        }),
      }),
    } as const;
  });
});
