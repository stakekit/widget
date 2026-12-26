import { Effect, Match } from "effect";
import { type Hex, isHex, keccak256 } from "viem";

import {
  type SignedTransactionPayload,
  TransactionHash,
  type WalletSignature,
} from "../../../domain/identity/identifiers";
import type { WalletScopeOwner } from "../../../domain/wallet/wallet-scope";
import { BorrowOperations, YieldOperations } from "../../api/operations";
import { EvmRpc } from "../../evm-rpc/evm-rpc";
import { TrackingService } from "../../tracking/tracking-service";
import {
  type DirectTransactionLedger,
  TransactionSubmissionError,
  type TransactionWorkflowContext,
  type TransactionWorkflowSubmission,
} from "../transaction-workflow-model";
import {
  getCurrentWorkflowTrackingYieldId,
  requireCurrentWorkflow,
} from "./current";
import type { HeldHashRegistration } from "./held-hash-registration";
import { recordDirectTransaction } from "./ledger";
import { updateCurrentTransactionWorkflowTransaction } from "./model";

export const makeSubmitCurrent = Effect.fn("makeSubmitCurrent")(function* (
  heldHashes: HeldHashRegistration
) {
  const [borrowOperations, evmRpc, tracking, yieldOperations] =
    yield* Effect.all([
      BorrowOperations,
      EvmRpc,
      TrackingService,
      YieldOperations,
    ]);

  return Effect.fn("TransactionWorkflow.submitCurrent")(function* ({
    context,
    expectedOwner,
    ledger,
  }: {
    readonly context: TransactionWorkflowContext;
    readonly expectedOwner: WalletScopeOwner;
    readonly ledger: DirectTransactionLedger;
  }) {
    const current = yield* requireCurrentWorkflow(context);
    const { batch, transaction, workflowId } = current;
    const { source, state } = transaction;
    const fail = (message: string, cause?: unknown) =>
      new TransactionSubmissionError({
        batchId: batch.id,
        broadcasted: state._tag === "Broadcast",
        cause,
        external: state._tag === "HostHeld",
        message,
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
      yield* heldHashes
        .registerCurrentRequest(
          expectedOwner,
          current.transaction.source.transaction.id,
          state.id
        )
        .pipe(
          Effect.mapError((cause) =>
            fail("The External Request could not be registered.", cause)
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
      return yield* fail("The signed transaction payload is not available.");
    }

    const submission = yield* Match.value(current).pipe(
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
            : Effect.fail(fail("The transaction hash is not EVM hex."));
        }

        const { payload } = signed;
        if (!isHex(payload)) {
          return Effect.fail(fail("The signed transaction is not EVM hex."));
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
            fail("Transaction broadcast failed.", cause)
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
                cause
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
                fail("Borrow transaction could not be submitted.", cause),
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

    const { hash, link } = submission;
    const updated = updateCurrentTransactionWorkflowTransaction({
      context: {
        ...context,
        submissions: [...context.submissions, submission],
      },
      update: ({ source }) => ({
        source,
        state: {
          _tag: "Broadcast",
          hash,
          link,
          sent: hash !== null,
          submitted: true,
        },
      }),
    });

    yield* tracking.trackEvent("txSubmitted", {
      network: source.transaction.network,
      txId: source.transaction.id,
      yieldId: getCurrentWorkflowTrackingYieldId(current),
    });

    return updated;
  });
});
