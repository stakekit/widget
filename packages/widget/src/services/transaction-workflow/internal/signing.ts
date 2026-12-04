import { Effect, Match, Schema } from "effect";
import { isAddress } from "viem";

import type { Action as BorrowAction } from "../../../domain/borrow/action";
import {
  decodeBorrowTransactionForWallet,
  decodeBorrowTypedDataForWallet,
} from "../../../domain/borrow/transaction";
import {
  TransactionId,
  type WalletSignature,
} from "../../../domain/identity/identifiers";
import type { WalletScopeOwner } from "../../../domain/wallet/wallet-scope";
import { EvmRpc, EvmRpcError } from "../../evm-rpc/evm-rpc";
import { TrackingService } from "../../tracking/tracking-service";
import type {
  WalletBlindSigningDisabledError,
  WalletOwnerMismatchError,
  WalletRuntimeInvariantError,
  WalletTransactionUnsupportedError,
} from "../../wallet/wallet-errors";
import { WalletService } from "../../wallet/wallet-service";
import type {
  BorrowTransactionMeta,
  WalletBroadcastResult,
  WalletSignedPayloadResult,
} from "../../wallet/wallet-transactions";
import {
  type DirectTransactionRecord,
  makeTransactionSignError,
  type TransactionSignError,
  type TransactionSignFailureReason,
  type TransactionSignWalletOperationCause,
  type TransactionWorkflowContext,
} from "../transaction-workflow-model";
import {
  getCurrentWorkflowTrackingYieldId,
  requireCurrentWorkflow,
} from "./current";
import type {
  ApiRecordedSource,
  HeldHashRegistration,
} from "./held-hash-registration";
import { updateCurrentTransactionWorkflowTransaction } from "./model";
import { recordDirectTransaction } from "./record";

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

type WalletSignFailure =
  | TransactionSignWalletOperationCause
  | WalletBlindSigningDisabledError
  | WalletOwnerMismatchError
  | WalletRuntimeInvariantError
  | WalletTransactionUnsupportedError;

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
    WalletBlindSigningDisabledError: ({ app }) => ({
      _tag: "BlindSigningDisabled" as const,
      app,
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
    WalletTransactionUnsupportedError: () => ({
      _tag: "LedgerLiveUnsupportedTransaction" as const,
    }),
  });

/** What the wallet returned: a broadcast hash, a signed payload, or a signature. */
type WorkflowSignedResult =
  | WalletBroadcastResult
  | WalletSignedPayloadResult
  | { readonly broadcasted: false; readonly signedTx: WalletSignature };

/** `context` with its current transaction holding what the wallet returned. */
export const withSignedTransaction = (
  context: TransactionWorkflowContext,
  signed: WorkflowSignedResult
): TransactionWorkflowContext =>
  updateCurrentTransactionWorkflowTransaction({
    context,
    update: (current) => ({
      ...current,
      meta: {
        ...current.meta,
        ...signed,
        confirmationError: null,
        signError: null,
      },
    }),
  });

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
    expectedOwner,
    record,
    recordSigned,
  }: {
    readonly context: TransactionWorkflowContext;
    /** The workflow's Wallet Scope Owner; the wallet signs only for it. */
    readonly expectedOwner: WalletScopeOwner;
    readonly record: DirectTransactionRecord;
    /** Records what the wallet returned in the workflow's state at once. */
    readonly recordSigned: (
      signed: WalletBroadcastResult | WalletSignedPayloadResult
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
              // A hash the wallet broadcast must reach the Record, even if the
              // workflow ends meanwhile.
              Effect.uninterruptibleMask((restore) =>
                restore(
                  wallet
                    .signTransaction({
                      expectedOwner,
                      family: "yield",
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
                    })
                    .pipe(
                      Effect.mapError((cause) =>
                        fail(walletSignFailureReason(cause, "transaction"))
                      )
                    )
                ).pipe(
                  Effect.tap((signed) =>
                    signed.broadcasted
                      ? recordDirectTransaction(record, direct, {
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
                    expectedOwner,
                    family: "yield",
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
            signRecordedTransaction(source, {
              expectedOwner,
              family: "borrow",
              network,
              tx,
              txMeta,
            })
          )
        );
      }),
      Match.exhaustive
    );

    yield* tracking.trackEvent("txSigned", {
      network,
      txId: source.transaction.id,
      yieldId: getCurrentWorkflowTrackingYieldId(current),
    });

    return withSignedTransaction(context, signed);
  });
});
