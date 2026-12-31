import { DateTime, Duration, Effect, Equal, Option } from "effect";

import { TransactionStatus } from "../../../domain/action/rules.ts";
import {
  isBlockhashExpired,
  isExternallyExecutedYieldAction,
  isPayloadExpired,
  nextYieldStep,
  otherReceiver,
} from "../../../domain/activity/action-capabilities.ts";
import type { ActionTransactionReceipt } from "../../../domain/earn/action-models.ts";
import {
  ExternalRequest,
  type UnsuccessfulExternalStatus,
} from "../../../domain/earn/external-request.ts";
import type { ExternalRequestId } from "../../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import { YieldResourceSource } from "../../api/resource-sources.ts";
import {
  ExternalRequests,
  type ExternalProgress,
} from "../../external-requests/external-requests.ts";
import { TrackingService } from "../../tracking/tracking-service.ts";
import { trackEventDetail } from "../../tracking/types.ts";
import {
  makeTransactionSignError,
  type TransactionSignFailureReason,
  TransactionWorkflowInvariantError,
} from "../transaction-workflow-model.ts";
import {
  getCurrentWorkflowTrackingYieldId,
  requireCurrentWorkflow,
} from "./current.ts";
import {
  adoptSentTransaction,
  getCurrentTransactionWorkflowTransactionFor,
  getTransactionWorkflowId,
  updateCurrentTransactionWorkflowTransaction,
} from "./model.ts";
import {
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
    update: ({ source, state }) => ({
      source,
      state: state._tag === "HostHeld" ? { ...state, progress } : state,
    }),
  });

/**
 * What the host's answer to a registered External Request leads to: the hash
 * it broadcast, logged as a submission so it is confirmed like any other, or
 * how the host ended the request.
 */
export const settleExternalRequest = (
  context: TransactionWorkflowContext,
  receipt: ActionTransactionReceipt
):
  | { readonly _tag: "Broadcast"; readonly context: TransactionWorkflowContext }
  | { readonly _tag: "Ended"; readonly outcome: UnsuccessfulExternalStatus }
  | null => {
  const current = getCurrentTransactionWorkflowTransactionFor(context, "Yield");
  if (current?.state._tag !== "HostHeld") return null;
  const { id } = current.state;
  const { source } = current;
  const { hash } = receipt;
  if (hash !== null) {
    const link = receipt.explorerUrl ?? null;
    return {
      _tag: "Broadcast",
      context: updateCurrentTransactionWorkflowTransaction({
        context: {
          ...context,
          submissions: [
            ...context.submissions,
            { hash, link, signedPayload: null, source },
          ],
        },
        // The source keeps the request as Yield records it, so the action is
        // read again before any later step is signed.
        update: () => ({
          source: {
            ...source,
            transaction: {
              ...source.transaction,
              external: ExternalRequest.cases.Broadcast.make({ id }),
            },
          },
          state: { _tag: "Broadcast", hash, link, submitted: true },
        }),
      }),
    };
  }
  return receipt.external?._tag === "Ended"
    ? { _tag: "Ended", outcome: receipt.external.outcome }
    : null;
};

/**
 * Tracks the current transaction as signed and submitted once its host
 * broadcast it: accepting the request was neither.
 */
export const makeTrackHostBroadcast = Effect.gen(function* () {
  const tracking = yield* TrackingService;

  return Effect.fnUntraced(function* (context: TransactionWorkflowContext) {
    const current = yield* requireCurrentWorkflow(context);
    const { id, network } = current.transaction.source.transaction;
    const detail = {
      network,
      txId: id,
      yieldId: getCurrentWorkflowTrackingYieldId(current),
    };
    yield* tracking.trackEvent(trackEventDetail("Transaction signed", detail));
    yield* tracking.trackEvent(
      trackEventDetail("Transaction submitted", detail)
    );
  });
});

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
    if (current?.state._tag !== "HostHeld" || !current.state.registered) {
      return Effect.die(
        new TransactionWorkflowInvariantError({
          message: "Only a registered External Request can be awaited.",
          workflowId: getTransactionWorkflowId(context.domain),
        })
      );
    }
    return requests.awaitOutcome(
      current.source.transaction.id,
      current.state.id,
      onProgress
    );
  };
});

/**
 * Whether the current step's payload expired by `now`, by the same rule that
 * makes Review prepare its preview again: nothing but a fresh one replaces it.
 * A blockhash Yield never checked is as old as the preview it came with, and
 * is counted on for `blockhashGrace` longer than a new signature may take.
 */
export const isCurrentStepExpired = (
  context: TransactionWorkflowContext,
  now: DateTime.Utc,
  blockhashGrace: Duration.Duration = Duration.zero
): boolean => {
  const step = getCurrentTransactionWorkflowTransactionFor(context, "Yield");
  if (!step || context.domain._tag !== "Yield") return false;
  const { transaction } = step.source;
  const { previewedAt, verifiedAt } = context.domain;
  return (
    isPayloadExpired(transaction, previewedAt, now) ||
    isBlockhashExpired(
      transaction,
      verifiedAt ?? previewedAt ?? transaction.createdAt,
      DateTime.subtractDuration(now, blockhashGrace)
    )
  );
};

/**
 * Reads the action again before a continued or later step: another tab or
 * device may have sent it, or handed it to a host, since it was last read.
 * Only the first step of an action Review just created is signed unread,
 * unless its payload expired meanwhile.
 * The step is signed only while Yield still offers it, with the same payload, to
 * the same wallet; one another session sent is confirmed instead, and a
 * request another session registered for it is awaited, or ends the action if
 * its host already ended it.
 * A read that fails only stops this attempt: retrying reads again.
 */
export const makeCheckNextStep = Effect.gen(function* () {
  const resources = yield* YieldResourceSource;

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
    const domain = context.domain._tag === "Yield" ? context.domain : null;
    const actionMeta = domain?.actionMeta;
    if (!current || !domain || !actionMeta)
      return { _tag: "Sign", context } as const;
    const transaction = current.source.transaction;
    const batch = getCurrentTransactionWorkflowBatch(context);
    // Neither Direct conversion nor the preceding action of an instant exit
    // makes the first transaction of a freshly prepared action a later step,
    // nor does one nothing needed.
    const later = batch?.transactions
      .slice(
        context.finalize?.position ?? 0,
        context.currentTransactionIndex ?? 0
      )
      .some(
        ({ source, state }) =>
          source._tag === "Yield" && state._tag !== "Skipped"
      );
    const fail = (reason: TransactionSignFailureReason) =>
      makeTransactionSignError({
        batchId: batch?.id ?? "unknown",
        network: transaction.network,
        reason,
        transactionId: transaction.id,
        workflowId: getTransactionWorkflowId(context.domain),
      });
    const heldByHost = (id: ExternalRequestId) =>
      updateCurrentTransactionWorkflowTransaction({
        context,
        update: ({ source }) => ({
          source,
          state: { _tag: "HostHeld", id, progress: null, registered: true },
        }),
      });
    const now = yield* DateTime.now;
    if (!continuation && !later && transaction.external === null) {
      return isCurrentStepExpired(context, now)
        ? yield* fail({ _tag: "NextStepExpired" })
        : ({ _tag: "Sign", context } as const);
    }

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
      }) ||
      // The widget continues actions paid to the connected wallet.
      otherReceiver(action, expectedOwner) !== null
    ) {
      return yield* invalid;
    }

    const recorded = action.transactions.find(
      ({ id }) => id === transaction.id
    );
    // The action went on without a skipped step, whatever became of its request.
    if (
      recorded?.external?._tag === "Ended" &&
      recorded.status !== TransactionStatus.SKIPPED
    ) {
      return {
        _tag: "Ended",
        context: heldByHost(recorded.external.id),
        outcome: recorded.external.outcome,
      } as const;
    }
    // A host still holds a pending one: there is no hash to confirm.
    const sent =
      recorded && recorded.external?._tag !== "Pending"
        ? adoptSentTransaction(context, recorded)
        : null;
    if (sent) return { _tag: "Continue", context: sent } as const;

    // The read took a while: a deadline may have passed since.
    const readAt = yield* DateTime.now;
    const next = nextYieldStep(action, readAt, domain.previewedAt);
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
      if (
        !Equal.equals(
          next.transaction.unsignedTransaction,
          transaction.unsignedTransaction
        )
      ) {
        return yield* invalid;
      }
      // Yield checks a blockhash only when it reads an action an External
      // Request ran: that one was valid when it was asked.
      const offered = isExternallyExecutedYieldAction(action)
        ? { ...context, domain: { ...domain, verifiedAt: now } }
        : context;
      return isCurrentStepExpired(offered, readAt)
        ? yield* fail({ _tag: "NextStepExpired" })
        : ({ _tag: "Sign", context: offered } as const);
    }

    return { _tag: "Await", context: heldByHost(next.externalId) } as const;
  });
});
