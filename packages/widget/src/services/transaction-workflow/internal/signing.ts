import { DateTime, Effect, Match, Option, Schema } from "effect";
import { isAddress } from "viem";

import type { Action as BorrowAction } from "../../../domain/borrow/action.ts";
import { getBorrowNetworkForChainId } from "../../../domain/borrow/network.ts";
import {
  decodeBorrowTransactionForWallet,
  decodeBorrowTypedDataForWallet,
} from "../../../domain/borrow/transaction.ts";
import type { WalletSignature } from "../../../domain/identity/identifiers.ts";
import { sameWalletScopeOwner } from "../../../domain/wallet/wallet-scope.ts";
import { EvmRpc, EvmRpcError } from "../../evm-rpc/evm-rpc.ts";
import { TrackingService } from "../../tracking/tracking-service.ts";
import { trackEventDetail } from "../../tracking/types.ts";
import { isConnectorWithProposals } from "../../wallet/wallet-connectors.ts";
import { WalletService } from "../../wallet/wallet-service.ts";
import type {
  BorrowTransactionMeta,
  WalletBroadcastResult,
  WalletSignedPayloadResult,
  WalletTransactionResult,
} from "../../wallet/wallet-transactions.ts";
import {
  makeTransactionSignError,
  type TransactionSignError,
  TransactionWorkflowInvariantError,
  type TransactionSignFailureReason,
} from "../transaction-workflow-model.ts";
import {
  getCurrentWorkflowTrackingYieldId,
  requireCurrentWorkflow,
} from "./current.ts";
import { isCurrentStepExpired } from "./external-request.ts";
import {
  nameDirectRequest,
  recordDirectTransaction,
  rememberSender,
} from "./ledger.ts";
import { updateCurrentTransactionWorkflowTransaction } from "./model.ts";
import type {
  TransactionWorkflowContext,
  TransactionWorkflowSource,
  TransactionWorkflowTransactionState,
  WalletAnswer,
} from "./state.ts";
import type {
  JoinedAnswer,
  WalletRequester,
  WalletRequestFailure,
  WalletRequests,
} from "./wallet-requests.ts";

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * What became of a request the wallet did not sign. Once its step `expired`,
 * only a fresh Review can replace it, whatever the wallet says, but a decline
 * is still the user's own, one it may have sent, or still may, did not expire
 * before, and a fresh one is no use to a host that can never sign it.
 */
const walletSignFailureReason = (
  cause: WalletRequestFailure,
  operation: WalletRequester["operation"],
  expired: boolean
): TransactionSignFailureReason => {
  if (cause._tag === "WalletOutcomeUnknownError") {
    return { _tag: "WalletOutcomeUnknown", cause };
  }
  if (cause._tag === "WalletProposalPendingError") {
    return { _tag: "WalletProposalPending" };
  }
  if (cause._tag === "WalletRequestUnsupportedError") {
    const { customMessage } = cause;
    return { _tag: "WalletRequestUnsupported", customMessage };
  }
  if (expired && cause._tag !== "WalletRequestCancelledError") {
    return { _tag: "NextStepExpired" };
  }
  return Match.valueTags(cause, {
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
      expired,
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
};

const signature = (signedTx: WalletSignature) =>
  ({ broadcasted: false, signedTx }) as const;

const signedState = (
  signed: WalletAnswer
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
const withSignedTransaction = (
  context: TransactionWorkflowContext,
  signed: WalletAnswer
): TransactionWorkflowContext =>
  updateCurrentTransactionWorkflowTransaction({
    context,
    update: ({ source }) => ({ source, state: signedState(signed) }),
  });

const operationOf = (
  source: TransactionWorkflowSource
): WalletRequester["operation"] => {
  if (source._tag === "Yield" && source.transaction.isMessage) return "message";
  return source._tag === "Borrow" &&
    source.transaction.signingFormat === "EIP712_TYPED_DATA"
    ? "typed-data"
    : "transaction";
};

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

type SigningInput = Pick<
  WalletRequester,
  "execution" | "expectedOwner" | "ledger" | "onAsked"
> & { readonly context: TransactionWorkflowContext };

export const makeSignCurrent = Effect.fn("makeSignCurrent")(function* (
  requests: WalletRequests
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

  /**
   * `context` as previewed by the Execution that opened its request: one that
   * joins it from Activity previewed nothing, so it can't tell how far this
   * device's clock is off.
   */
  const asOpened = (
    context: TransactionWorkflowContext,
    execution: WalletRequester["execution"]
  ): TransactionWorkflowContext => {
    const opener = requests.openedBy(execution);
    return opener && context.domain._tag === "Yield"
      ? {
          ...context,
          domain: { ...context.domain, previewedAt: opener.previewedAt },
        }
      : context;
  };

  /** The current transaction, and how it reaches the wallet or fails. */
  const describe = Effect.fnUntraced(function* ({
    context,
    ...requester
  }: SigningInput) {
    const current = yield* requireCurrentWorkflow(context);
    const { batch, transaction, workflowId } = current;
    const { source } = transaction;
    const operation = operationOf(source);
    const fail = (reason: TransactionSignFailureReason) =>
      makeTransactionSignError({
        batchId: batch.id,
        network: source.transaction.network,
        reason,
        transactionId: source.transaction.id,
        workflowId,
      });
    return {
      current,
      fail,
      failWallet: (cause: TransactionSignError | WalletRequestFailure) =>
        Effect.flatMap(DateTime.now, (now) =>
          Effect.fail(
            cause._tag === "TransactionSignError"
              ? cause
              : fail(
                  walletSignFailureReason(
                    cause,
                    operation,
                    isCurrentStepExpired(
                      asOpened(context, requester.execution),
                      now
                    )
                  )
                )
          )
        ),
      requester: {
        ...requester,
        operation,
        previewedAt:
          context.domain._tag === "Yield" ? context.domain.previewedAt : null,
        source,
      },
    } as const;
  });

  type Described = Effect.Success<ReturnType<typeof describe>>;

  /**
   * `context` once the wallet answered for its current transaction. A payload
   * only signed after its step expired is not worth sending, but one the
   * wallet broadcast, a host accepted or an API took is always kept.
   */
  const signedBy = Effect.fnUntraced(function* (
    context: TransactionWorkflowContext,
    { answer, settled, unattended }: JoinedAnswer,
    { current, fail, requester }: Described
  ) {
    const { source } = current.transaction;
    const opened = asOpened(context, requester.execution);
    const now = yield* DateTime.now;
    if (
      !settled &&
      !("externalId" in answer) &&
      !answer.broadcasted &&
      isCurrentStepExpired(opened, now)
    ) {
      yield* requests.forget(requester.execution);
      return yield* fail({ _tag: "NextStepExpired" });
    }
    // A host that only accepted the request has not signed it yet.
    if (!("externalId" in answer)) {
      const { id, network } = source.transaction;
      yield* tracking.trackEvent(
        trackEventDetail("Transaction signed", {
          network,
          txId: id,
          yieldId: getCurrentWorkflowTrackingYieldId(current),
        })
      );
    }
    return { signed: withSignedTransaction(opened, answer), unattended };
  });

  /**
   * The wallet's answer to a request another Execution made for the current
   * transaction, once it is there; `None` when the wallet was not asked.
   */
  const joinWalletRequest = Effect.fn("TransactionWorkflow.joinWalletRequest")(
    function* (input: SigningInput) {
      const described = yield* describe(input);
      const { failWallet, requester } = described;
      const answer = yield* requests
        .join(requester)
        .pipe(Effect.catch(failWallet));
      if (Option.isNone(answer)) return Option.none();
      const signed = yield* signedBy(input.context, answer.value, described);
      return Option.some(signed);
    }
  );

  /**
   * Waits for the proposal an earlier page left in the Safe for the current
   * transaction, never making another; `None` without one.
   */
  const followProposal = Effect.fn("TransactionWorkflow.followProposal")(
    function* (input: SigningInput) {
      const { context, expectedOwner } = input;
      const described = yield* describe(input);
      const { failWallet, requester } = described;
      const { source } = requester;
      const { connection } = yield* wallet.state.pipe(Effect.catch(failWallet));
      if (
        source._tag !== "Yield" ||
        connection.status !== "connected" ||
        !isConnectorWithProposals(connection.connector) ||
        !sameWalletScopeOwner(connection, expectedOwner)
      ) {
        return Option.none();
      }
      const proposal = connection.connector.followProposal(
        expectedOwner,
        source.transaction.id
      );
      if (!proposal) return Option.none();
      const answer = yield* requests
        .ask(
          requester,
          Effect.succeed(() => proposal)
        )
        .pipe(Effect.catch(failWallet));
      const signed = yield* signedBy(context, answer, described);
      return Option.some(signed);
    }
  );

  const prepareAndSign = Effect.fn("TransactionWorkflow.prepareAndSign")(
    function* (input: SigningInput) {
      const { context, expectedOwner, ledger } = input;
      const described = yield* describe(input);
      const { current, fail, failWallet, requester } = described;
      const { workflowId } = current;

      const prepare = Match.value(current).pipe(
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
              Effect.mapBoth({
                onFailure: (cause) => fail({ _tag: "EstimateFailed", cause }),
                onSuccess: (tx) => (execution: symbol) =>
                  nameDirectRequest(ledger, direct).pipe(
                    Effect.flatMap((txId) =>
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
                            txId,
                            // The wallet labels a reset as the approval it is.
                            txType:
                              direct.type === "WRAP" ? "WRAP" : "APPROVAL",
                          },
                        }),
                        workflowId
                      )
                    ),
                    // Part of the request, so a hash the wallet broadcasts
                    // after the user left still reaches the Ledger.
                    Effect.tap((answer) =>
                      answer.broadcasted
                        ? recordDirectTransaction(ledger, direct, {
                            _tag: "Sent",
                            hash: answer.signedTx,
                          }).pipe(
                            // Read now: a wait that starts later may find the
                            // node forgot a hash the user replaced meanwhile.
                            Effect.andThen(
                              rememberSender(
                                evmRpc,
                                ledger,
                                direct,
                                answer.signedTx
                              )
                            )
                          )
                        : Effect.void
                    )
                  ),
              })
            );
        }),
        Match.tag("Yield", ({ domain, transaction }) => {
          const { source } = transaction;
          const { network, unsignedTransaction } = source.transaction;

          if (unsignedTransaction == null) {
            return Effect.fail(fail({ _tag: "MissingUnsignedPayload" }));
          }

          const payload: Effect.Effect<string, Schema.SchemaError> =
            typeof unsignedTransaction === "string"
              ? Effect.succeed(unsignedTransaction)
              : encodeJson(unsignedTransaction);

          return payload.pipe(
            Effect.mapBoth({
              onFailure: (cause) => fail({ _tag: "DecodeFailed", cause }),
              onSuccess:
                (serialized) =>
                (
                  execution: symbol
                ): Effect.Effect<WalletAnswer, WalletRequestFailure> =>
                  source.transaction.isMessage
                    ? wallet
                        .signMessage({ expectedOwner, message: serialized })
                        .pipe(Effect.map(signature))
                    : wallet.signTransaction({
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
                      }),
            })
          );
        }),
        Match.tag("Borrow", ({ domain, transaction }) => {
          const { source } = transaction;
          const { chainId, network, signingFormat } = source.transaction;
          // Every read of the action replaces its steps, so each is checked
          // again here, with the chain its payload names.
          const isOwned = (payloadChainId: number) =>
            sameWalletScopeOwner(expectedOwner, source.transaction) &&
            [chainId, payloadChainId].every(
              (id) => getBorrowNetworkForChainId(id) === expectedOwner.network
            );
          const outside = () => fail({ _tag: "OutsideWalletScope" });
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
              Effect.filterOrFail(
                ({ domain }) => isOwned(domain.chainId ?? chainId),
                outside
              ),
              Effect.map(
                (typedData) => () =>
                  wallet
                    .signTypedData({ expectedOwner, txMeta, typedData })
                    .pipe(Effect.map(signature))
              )
            );
          }

          return decodeBorrowTransactionForWallet(source.transaction).pipe(
            Effect.mapError((cause) => fail({ _tag: "DecodeFailed", cause })),
            Effect.filterOrFail((payload) => isOwned(payload.chainId), outside),
            Effect.map(
              ({ tx }) =>
                (execution: symbol) =>
                  withoutExternalRequest(
                    wallet.signTransaction({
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

      const answer = yield* requests
        .ask(requester, prepare)
        .pipe(Effect.catch(failWallet));
      return yield* signedBy(context, answer, described);
    }
  );

  return { followProposal, joinWalletRequest, prepareAndSign } as const;
});
