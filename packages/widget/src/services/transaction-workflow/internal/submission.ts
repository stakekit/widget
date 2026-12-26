import { Effect, Match, type Ref } from "effect";
import { type Hex, isHex, keccak256 } from "viem";

import {
  type SignedTransactionPayload,
  TransactionHash,
  type WalletSignature,
} from "../../../domain/identity/identifiers.ts";
import {
  type BorrowOperationFailure,
  BorrowOperations,
  YieldOperations,
} from "../../api/operations.ts";
import { ApiFailure } from "../../api/resource-sources.ts";
import { EvmRpc } from "../../evm-rpc/evm-rpc.ts";
import { TrackingService } from "../../tracking/tracking-service.ts";
import { trackEventDetail } from "../../tracking/types.ts";
import {
  type DirectTransactionLedger,
  TransactionSubmissionError,
  TransactionWorkflowInvariantError,
} from "../transaction-workflow-model.ts";
import {
  getCurrentWorkflowTrackingYieldId,
  requireCurrentWorkflow,
} from "./current.ts";
import { registerPendingRequest } from "./held-hash-registration.ts";
import { recordDirectTransaction } from "./ledger.ts";
import { updateCurrentTransactionWorkflowTransaction } from "./model.ts";
import type {
  TransactionWorkflowContext,
  TransactionWorkflowSubmission,
} from "./state.ts";
import type { WalletRequests } from "./wallet-requests.ts";

/**
 * Statuses that say the request never reached the transaction: a missing or
 * refused key, a blocked region, or no such transaction.
 */
const neverTaken: ReadonlySet<number> = new Set([401, 403, 404]);

type SubmissionFailure = Readonly<{
  outcome: "NotSent" | "Unknown";
  /** The API refused the signed payload itself. */
  refused: boolean;
}>;

const notSent: SubmissionFailure = { outcome: "NotSent", refused: false };
const unknown: SubmissionFailure = { outcome: "Unknown", refused: false };

/**
 * What an API's answer to a submission tells. Both refuse a payload with a
 * 400, but Borrow also answers 400 once it recorded the transaction, so only
 * a read tells the two apart there.
 */
const submissionFailure = (
  kind: "Borrow" | "Yield",
  held: { readonly _tag: "Broadcast" | "Signed" },
  error: BorrowOperationFailure
): SubmissionFailure => {
  // The wallet sent it, whatever the API answers for its hash.
  if (held._tag === "Broadcast" || error._tag === "ResponseDecodeError") {
    return unknown;
  }
  if (error._tag !== "ApiRequestError") return notSent;
  return ApiFailure.match(error.failure, {
    ErrorStatus: ({ status }): SubmissionFailure => {
      if (status === 400) {
        return {
          outcome: kind === "Yield" ? "NotSent" : "Unknown",
          refused: true,
        };
      }
      return neverTaken.has(status) ? notSent : unknown;
    },
    InvalidRequest: () => notSent,
    Unreachable: () => unknown,
    UnreadableResponse: () => unknown,
  });
};

/** Logs a submission that got through: its transaction is confirmed next. */
export const makeAcceptSubmission = Effect.gen(function* () {
  const tracking = yield* TrackingService;

  return Effect.fnUntraced(function* (
    context: TransactionWorkflowContext,
    submission: TransactionWorkflowSubmission
  ) {
    const current = yield* requireCurrentWorkflow(context);
    const { id, network } = current.transaction.source.transaction;
    yield* tracking.trackEvent(
      trackEventDetail("Transaction submitted", {
        network,
        txId: id,
        yieldId: getCurrentWorkflowTrackingYieldId(current),
      })
    );
    const { hash, link } = submission;
    return updateCurrentTransactionWorkflowTransaction({
      context: {
        ...context,
        submissions: [...context.submissions, submission],
      },
      update: ({ source }) => ({
        source,
        state: { _tag: "Broadcast", hash, link, submitted: true },
      }),
    });
  });
});

export const makeSubmitCurrent = Effect.fn("makeSubmitCurrent")(function* (
  requests: WalletRequests
) {
  const [acceptSubmission, borrowOperations, evmRpc, yieldOperations] =
    yield* Effect.all([
      makeAcceptSubmission,
      BorrowOperations,
      EvmRpc,
      YieldOperations,
    ]);

  return Effect.fn("TransactionWorkflow.submitCurrent")(function* ({
    context,
    execution,
    ledger,
  }: {
    readonly context: TransactionWorkflowContext;
    /** The Execution that holds the wallet's answer. */
    readonly execution: Ref.Ref<symbol>;
    readonly ledger: DirectTransactionLedger;
  }) {
    const current = yield* requireCurrentWorkflow(context);
    const { batch, transaction, workflowId } = current;
    const { source, state } = transaction;
    const fail = (
      message: string,
      {
        cause,
        outcome,
        refused = false,
      }: {
        readonly cause?: unknown;
        readonly outcome: "NotRegistered" | "NotSent" | "Unknown";
        readonly refused?: boolean;
      }
    ) =>
      new TransactionSubmissionError({
        batchId: batch.id,
        cause,
        message,
        outcome,
        reason: null,
        refused,
        transactionId: source.transaction.id,
        workflowId,
      });

    // The host accepted an External Request: Yield records its ID, retried
    // with the same ID and never by asking the wallet again.
    if (
      current._tag === "Yield" &&
      state._tag === "HostHeld" &&
      !state.registered
    ) {
      yield* requests.deliver(
        execution,
        registerPendingRequest(
          yieldOperations,
          current.transaction.source,
          state.id
        ).pipe(
          Effect.as({ _tag: "Registered" } as const),
          Effect.mapError((cause) =>
            fail("The External Request could not be registered.", {
              cause,
              outcome: "NotRegistered",
            })
          )
        )
      );
      return updateCurrentTransactionWorkflowTransaction({
        context,
        update: ({ source }) => ({
          source,
          state: { ...state, registered: true },
        }),
      });
    }

    // Only what the wallet returned and nobody received yet is submitted.
    const signed =
      state._tag === "Signed" ||
      (state._tag === "Broadcast" && !state.submitted)
        ? state
        : null;
    if (!signed) {
      return yield* fail("The signed transaction payload is not available.", {
        outcome: "NotSent",
      });
    }

    const send = Match.value(current).pipe(
      Match.tag("Direct", ({ transaction }) => {
        const { source } = transaction;
        const direct = source.transaction;
        const { chainId } = direct;
        const submitted = (
          hash: TransactionHash,
          evmHash: Hex,
          signedPayload: SignedTransactionPayload | WalletSignature | null
        ) =>
          ({
            hash,
            link: evmRpc.explorerUrl({ chainId, hash: evmHash }),
            signedPayload,
            source,
          }) satisfies TransactionWorkflowSubmission;

        // viem takes hex, and an EVM wallet answers in it.
        if (signed._tag === "Broadcast") {
          const { hash } = signed;
          return isHex(hash)
            ? Effect.succeed(submitted(hash, hash, null))
            : Effect.fail(
                fail("The transaction hash is not EVM hex.", {
                  outcome: "Unknown",
                })
              );
        }

        const { payload } = signed;
        if (!isHex(payload)) {
          return Effect.fail(
            fail("The signed transaction is not EVM hex.", {
              outcome: "NotSent",
            })
          );
        }
        // The hash is known before the broadcast, so a lost response cannot
        // make Retry sign the transaction again.
        const evmHash = keccak256(payload);
        const hash = TransactionHash.make(evmHash);

        return Effect.uninterruptibleMask((restore) =>
          recordDirectTransaction(ledger, direct, {
            _tag: "Sent",
            hash,
          }).pipe(
            Effect.andThen(
              restore(
                evmRpc.broadcast({ chainId, hash: evmHash, signedTx: payload })
              )
            ),
            // Only a broadcast the node refused is forgotten: a failed or
            // interrupted one may still have reached it.
            Effect.tapError((error) =>
              error._tag === "EvmBroadcastRejectedError"
                ? recordDirectTransaction(ledger, direct, null)
                : Effect.void
            )
          )
        ).pipe(
          Effect.mapError((cause) =>
            fail("Transaction broadcast failed.", {
              cause,
              outcome:
                cause._tag === "EvmBroadcastRejectedError"
                  ? "NotSent"
                  : "Unknown",
            })
          ),
          Effect.as(submitted(hash, evmHash, payload))
        );
      }),
      Match.tag("Yield", ({ transaction }) => {
        const { source } = transaction;
        const submit =
          signed._tag === "Broadcast"
            ? yieldOperations.submitTransactionHash({
                payload: { hash: signed.hash },
                transactionId: source.transaction.id,
              })
            : yieldOperations.submitSignedTransaction({
                payload: { signedTransaction: signed.payload },
                transactionId: source.transaction.id,
              });

        return submit.pipe(
          Effect.mapBoth({
            onFailure: (cause) =>
              fail(
                signed._tag === "Broadcast"
                  ? "Transaction hash submission failed."
                  : "Signed transaction submission failed.",
                { cause, ...submissionFailure("Yield", signed, cause) }
              ),
            onSuccess: (response) =>
              ({
                hash:
                  signed._tag === "Broadcast"
                    ? signed.hash
                    : (response.hash ?? null),
                link: response.explorerUrl ?? null,
                signedPayload: signed._tag === "Signed" ? signed.payload : null,
                source,
              }) satisfies TransactionWorkflowSubmission,
          })
        );
      }),
      Match.tag("Borrow", ({ transaction }) => {
        const { source } = transaction;

        return borrowOperations
          .submitTransaction({
            command:
              signed._tag === "Broadcast"
                ? { transactionHash: signed.hash }
                : { signedPayload: signed.payload },
            transactionId: source.transaction.id,
          })
          .pipe(
            Effect.mapBoth({
              onFailure: (cause) =>
                fail("Borrow transaction could not be submitted.", {
                  cause,
                  ...submissionFailure("Borrow", signed, cause),
                }),
              onSuccess: (response) =>
                ({
                  hash:
                    signed._tag === "Broadcast"
                      ? signed.hash
                      : (response.transactionHash ?? null),
                  link: response.link ?? null,
                  signedPayload:
                    signed._tag === "Signed" ? signed.payload : null,
                  source,
                }) satisfies TransactionWorkflowSubmission,
            })
          );
      }),
      Match.exhaustive
    );

    const delivered = yield* requests.deliver(
      execution,
      Effect.map(send, (submission) => ({ _tag: "Submitted", submission }))
    );
    return delivered._tag === "Submitted"
      ? yield* acceptSubmission(context, delivered.submission)
      : yield* Effect.die(
          new TransactionWorkflowInvariantError({
            message: "A submission was answered as an External Request.",
            workflowId,
          })
        );
  });
});
