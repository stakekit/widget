import { Effect, Match, Schema } from "effect";
import { isAddress } from "viem";

import type { Action as BorrowAction } from "../../../domain/borrow/action.ts";
import {
  decodeBorrowTransactionForWallet,
  decodeBorrowTypedDataForWallet,
} from "../../../domain/borrow/transaction.ts";
import {
  TransactionId,
  type WalletSignature,
} from "../../../domain/identity/identifiers.ts";
import type { WalletScopeOwner } from "../../../domain/wallet/wallet-scope.ts";
import { EvmRpc, EvmRpcError } from "../../evm-rpc/evm-rpc.ts";
import { TrackingService } from "../../tracking/tracking-service.ts";
import { trackEventDetail } from "../../tracking/types.ts";
import type {
  WalletOwnerMismatchError,
  WalletRuntimeInvariantError,
} from "../../wallet/wallet-errors.ts";
import { WalletService } from "../../wallet/wallet-service.ts";
import type {
  BorrowTransactionMeta,
  WalletBroadcastResult,
  WalletSignedPayloadResult,
  WalletSignTransactionInput,
  WalletTransactionResult,
} from "../../wallet/wallet-transactions.ts";
import {
  type DirectTransactionLedger,
  makeTransactionSignError,
  TransactionWorkflowInvariantError,
  type TransactionSignError,
  type TransactionSignFailureReason,
  type TransactionSignWalletOperationCause,
} from "../transaction-workflow-model.ts";
import {
  getCurrentWorkflowTrackingYieldId,
  requireCurrentWorkflow,
} from "./current.ts";
import type {
  ApiRecordedSource,
  HeldHashRegistration,
} from "./held-hash-registration.ts";
import { recordDirectTransaction } from "./ledger.ts";
import { updateCurrentTransactionWorkflowTransaction } from "./model.ts";
import type {
  TransactionWorkflowContext,
  TransactionWorkflowTransactionState,
} from "./state.ts";

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

type WalletSignFailure =
  | TransactionSignWalletOperationCause
  | WalletOwnerMismatchError
  | WalletRuntimeInvariantError;

const walletSignFailureReason = (
  cause: WalletSignFailure,
  operation: "message" | "transaction" | "typed-data"
): TransactionSignFailureReason =>
  Match.valueTags(cause, {
    WalletBroadcastError: (cause) => ({
      _tag: "WalletOperationFailed" as const,
      cause,
      operation,
    }),
    WalletCapabilityUnavailableError: (cause) => ({
      _tag: "WalletOperationFailed" as const,
      cause,
      operation,
    }),
    WalletDecodeError: (cause) => ({
      _tag: "WalletOperationFailed" as const,
      cause,
      operation,
    }),
    WalletRequestCancelledError: ({ operation }) => ({
      _tag: "WalletRequestCancelled" as const,
      operation,
    }),
    WalletOwnerMismatchError: ({ reason }) => ({
      _tag: "WalletUnavailable" as const,
      detail: reason,
    }),
    WalletRuntimeInvariantError: (cause) => ({
      _tag: "WalletUnavailable" as const,
      cause,
      detail: "state-unavailable" as const,
    }),
    WalletSigningError: (cause) => ({
      _tag: "WalletOperationFailed" as const,
      cause,
      operation,
    }),
  });

/**
 * What the wallet returned: a broadcast hash, a signed payload, a signature,
 * or the ID of an External Request the host accepted.
 */
type WorkflowSignedResult =
  | WalletTransactionResult
  | { readonly broadcasted: false; readonly signedTx: WalletSignature };

const signedState = (
  signed: WorkflowSignedResult
): TransactionWorkflowTransactionState => {
  if ("externalId" in signed) {
    return {
      _tag: "HostHeld",
      id: signed.externalId,
      progress: null,
      registered: false,
    };
  }
  return signed.broadcasted
    ? { _tag: "Broadcast", hash: signed.signedTx, link: null, submitted: false }
    : { _tag: "Signed", payload: signed.signedTx };
};

/** `context` with its current transaction holding what the wallet returned. */
export const withSignedTransaction = (
  context: TransactionWorkflowContext,
  signed: WorkflowSignedResult
): TransactionWorkflowContext =>
  updateCurrentTransactionWorkflowTransaction({
    context,
    update: ({ source }) => ({ source, state: signedState(signed) }),
  });

/**
 * Only an API-recorded Yield send opts in to External Requests, so any other
 * wallet send returns a hash or a signed payload.
 */
const withoutExternalRequest = <E>(
  sent: Effect.Effect<WalletTransactionResult, E>,
  workflowId: TransactionWorkflowInvariantError["workflowId"]
): Effect.Effect<WalletBroadcastResult | WalletSignedPayloadResult, E> =>
  Effect.flatMap(sent, (result) =>
    "externalId" in result
      ? Effect.die(
          new TransactionWorkflowInvariantError({
            message: "A wallet send that did not opt in returned a request.",
            workflowId,
          })
        )
      : Effect.succeed(result)
  );

export const makePrepareAndSign = Effect.fn("makePrepareAndSign")(function* (
  heldHashes: HeldHashRegistration
) {
  const [evmRpc, tracking, wallet] = yield* Effect.all([
    EvmRpc,
    TrackingService,
    WalletService,
  ]);

  const getBorrowTransactionMeta = ({
    action,
    transaction,
  }: {
    readonly action: BorrowAction;
    readonly transaction: BorrowAction["transactions"][number];
  }): BorrowTransactionMeta | null => {
    const rawArguments = action.rawArguments;
    if (!rawArguments) return null;

    return {
      actionId: action.id,
      actionType: action.action,
      address: action.address,
      integrationId: action.integrationId,
      rawArguments: {
        marketId: rawArguments.marketId,
        ...(rawArguments.amount == null
          ? {}
          : { amount: rawArguments.amount.toFixed() }),
        ...(rawArguments.amountRaw == null
          ? {}
          : { amountRaw: rawArguments.amountRaw.toString() }),
        ...(rawArguments.borrowAmount == null
          ? {}
          : { borrowAmount: rawArguments.borrowAmount }),
        ...(rawArguments.collateralAmount == null
          ? {}
          : { collateralAmount: rawArguments.collateralAmount.toFixed() }),
        ...(rawArguments.collateralAmountRaw == null
          ? {}
          : {
              collateralAmountRaw: rawArguments.collateralAmountRaw.toString(),
            }),
        ...(rawArguments.collateralTokenAddress == null
          ? {}
          : {
              collateralTokenAddress: rawArguments.collateralTokenAddress,
            }),
        ...(rawArguments.repayAll == null
          ? {}
          : { repayAll: rawArguments.repayAll }),
        ...(rawArguments.targetLtv == null
          ? {}
          : { targetLtv: rawArguments.targetLtv }),
        ...(rawArguments.tokenAddress == null
          ? {}
          : { tokenAddress: rawArguments.tokenAddress }),
      },
      txId: transaction.id,
      txType: transaction.type,
    };
  };

  return Effect.fn("TransactionWorkflow.prepareAndSign")(function* ({
    context,
    execution,
    expectedOwner,
    ledger,
    recordSigned,
  }: {
    readonly context: TransactionWorkflowContext;
    readonly execution: WalletSignTransactionInput["execution"];
    /** The workflow's Wallet Scope Owner; the wallet signs only for it. */
    readonly expectedOwner: WalletScopeOwner;
    readonly ledger: DirectTransactionLedger;
    /** Records what the wallet returned in the workflow's state at once. */
    readonly recordSigned: (
      signed: WalletTransactionResult
    ) => Effect.Effect<void>;
  }) {
    const current = yield* requireCurrentWorkflow(context);
    const { batch, transaction, workflowId } = current;
    const { source } = transaction;
    const network = source.transaction.network;
    const fail = (reason: TransactionSignFailureReason) =>
      makeTransactionSignError({
        batchId: batch.id,
        network,
        reason,
        transactionId: source.transaction.id,
        workflowId,
      });
    /** Asks the wallet for a transaction an API records once broadcast. */
    const signRecordedTransaction = (
      recorded: ApiRecordedSource,
      input: Parameters<typeof wallet.signTransaction>[0]
    ) =>
      heldHashes
        .runWalletRequest(recorded, wallet.signTransaction(input), recordSigned)
        .pipe(
          Effect.mapError((cause) =>
            fail(walletSignFailureReason(cause, "transaction"))
          )
        );

    const signed = yield* Match.value(current).pipe(
      Match.tag("Direct", ({ domain, transaction }) => {
        const direct = transaction.source.transaction;
        const from = expectedOwner.address;
        // A Direct Transaction runs on an EVM chain, whose senders are hex.
        if (!isAddress(from, { strict: false })) {
          return Effect.fail(
            fail({
              _tag: "EstimateFailed",
              cause: new EvmRpcError({
                cause: `Not an EVM sender address: ${from}`,
                operation: "prepare-transaction",
              }),
            })
          );
        }

        return evmRpc
          .prepare({
            chainId: direct.chainId,
            data: direct.data,
            from,
            to: direct.to,
          })
          .pipe(
            Effect.mapError((cause) => fail({ _tag: "EstimateFailed", cause })),
            Effect.flatMap((tx) =>
              // A hash the wallet broadcast must reach the Ledger, even if the
              // workflow ends meanwhile.
              Effect.uninterruptibleMask((restore) =>
                restore(
                  withoutExternalRequest(
                    wallet.signTransaction({
                      execution,
                      expectedOwner,
                      family: "yield",
                      ledgerHwAppId: null,
                      network: direct.network,
                      tx,
                      txMeta: {
                        ...domain.actionMeta,
                        annotatedTransaction: null,
                        gasEstimate: undefined,
                        structuredTransaction: null,
                        txId: TransactionId.make(direct.id),
                        // The wallet labels a reset as the approval it is.
                        txType: direct.type === "WRAP" ? "WRAP" : "APPROVAL",
                      },
                    }),
                    workflowId
                  ).pipe(
                    Effect.mapError((cause) =>
                      fail(walletSignFailureReason(cause, "transaction"))
                    )
                  )
                ).pipe(
                  Effect.tap((signed) =>
                    signed.broadcasted
                      ? recordDirectTransaction(ledger, direct, {
                          _tag: "Sent",
                          hash: signed.signedTx,
                        })
                      : Effect.void
                  )
                )
              )
            )
          );
      }),
      Match.tag("Yield", ({ domain, transaction }) => {
        const { source } = transaction;

        if (source.transaction.unsignedTransaction == null) {
          return Effect.fail(fail({ _tag: "MissingUnsignedPayload" }));
        }

        const payload: Effect.Effect<string, Schema.SchemaError> =
          typeof source.transaction.unsignedTransaction === "string"
            ? Effect.succeed(source.transaction.unsignedTransaction)
            : encodeJson(source.transaction.unsignedTransaction);

        return payload.pipe(
          Effect.mapError((cause) => fail({ _tag: "DecodeFailed", cause })),
          Effect.flatMap(
            (
              serialized
            ): Effect.Effect<WorkflowSignedResult, TransactionSignError> =>
              source.transaction.isMessage
                ? wallet
                    .signMessage({ expectedOwner, message: serialized })
                    .pipe(
                      Effect.mapBoth({
                        onSuccess: (signedTx) => ({
                          broadcasted: false as const,
                          signedTx,
                        }),
                        onFailure: (cause) =>
                          fail(walletSignFailureReason(cause, "message")),
                      })
                    )
                : signRecordedTransaction(source, {
                    execution,
                    expectedOwner,
                    // A host may accept the request before broadcasting it.
                    externalRequest: true,
                    family: "yield",
                    ledgerHwAppId: null,
                    network,
                    tx: serialized,
                    txMeta: {
                      ...domain.actionMeta,
                      annotatedTransaction:
                        source.transaction.annotatedTransaction,
                      gasEstimate: source.transaction.gasEstimate,
                      structuredTransaction:
                        source.transaction.structuredTransaction,
                      txId: source.transaction.id,
                      txType: source.transaction.type,
                    },
                  })
          )
        );
      }),
      Match.tag("Borrow", ({ domain, transaction }) => {
        const { source } = transaction;
        const signingFormat = source.transaction.signingFormat;
        if (
          signingFormat !== undefined &&
          signingFormat !== "EVM_TRANSACTION" &&
          signingFormat !== "EIP712_TYPED_DATA"
        ) {
          return Effect.fail(
            fail({ _tag: "UnsupportedBorrowSigningFormat", signingFormat })
          );
        }

        const txMeta = getBorrowTransactionMeta({
          action: domain.action,
          transaction: source.transaction,
        });

        if (!txMeta) {
          return Effect.fail(fail({ _tag: "MissingBorrowMeta" }));
        }

        if (signingFormat === "EIP712_TYPED_DATA") {
          return decodeBorrowTypedDataForWallet(source.transaction).pipe(
            Effect.mapError((cause) => fail({ _tag: "DecodeFailed", cause })),
            Effect.flatMap((typedData) =>
              wallet.signTypedData({ expectedOwner, txMeta, typedData }).pipe(
                Effect.mapBoth({
                  onSuccess: (signedTx) => ({
                    broadcasted: false as const,
                    signedTx,
                  }),
                  onFailure: (cause) =>
                    fail(walletSignFailureReason(cause, "typed-data")),
                })
              )
            )
          );
        }

        return decodeBorrowTransactionForWallet(source.transaction).pipe(
          Effect.mapError((cause) => fail({ _tag: "DecodeFailed", cause })),
          Effect.flatMap((tx) =>
            withoutExternalRequest(
              signRecordedTransaction(source, {
                execution,
                expectedOwner,
                family: "borrow",
                ledgerHwAppId: null,
                network,
                tx,
                txMeta,
              }),
              workflowId
            )
          )
        );
      }),
      Match.exhaustive
    );

    yield* tracking.trackEvent(
      trackEventDetail("Transaction signed", {
        network,
        txId: source.transaction.id,
        yieldId: getCurrentWorkflowTrackingYieldId(current),
      })
    );

    return withSignedTransaction(context, signed);
  });
});
