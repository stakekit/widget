import { Data, DateTime, Duration, Effect, Result, Schedule } from "effect";
import { isHex, keccak256 } from "viem";

import { getValidStakeSessionTx } from "../../../domain/action/rules.ts";
import type {
  ManageActionCommand,
  YieldAction,
} from "../../../domain/earn/action-models.ts";
import { getEncryptedHandle } from "../../../domain/earn/balance.ts";
import type { ConfidentialChainId } from "../../../domain/earn/confidential.ts";
import { TransactionHash } from "../../../domain/identity/identifiers.ts";
import {
  type ActionPreviewRequest,
  isActionRefused,
  isTransientApiFailure,
  YieldOperations,
} from "../../api/operations.ts";
import { actionRefusedRichError } from "../../api/resource-sources.ts";
import {
  type ConfidentialPreparationError,
  prepareConfidentialCommand,
} from "../../zama/confidential-preparation.ts";
import { ZamaService } from "../../zama/zama-service.ts";
import {
  type ConfidentialTransactionWorkflowInput,
  makeYieldTransactionWorkflowInput,
  TransactionPrepareError,
} from "../transaction-workflow-model.ts";
import {
  attachPreparedYieldAction,
  getTransactionWorkflowId,
  validateTransactionWorkflowInput,
} from "./model.ts";
import type { TransactionWorkflowContext } from "./state.ts";

/** The API does not list the unwrap yet; its indexer runs once it confirms. */
class UnwrapNotListedError extends Data.TaggedError("UnwrapNotListedError") {}

// How long an unwrap may take to be listed, and to become decryptable.
const listingPoll = { interval: Duration.seconds(5), times: 23 } as const;
const decryptionPoll = { interval: Duration.seconds(5), times: 5 } as const;

/** How the API refused to create the action; null for any other failure. */
const refusalOf = (
  cause: Effect.Error<ReturnType<YieldOperations["Service"]["previewAction"]>>
): TransactionPrepareError["refused"] => {
  if (cause._tag !== "ApiRequestError" || !isActionRefused(cause)) return null;
  const identity = cause.richError?.message;
  return {
    refusal:
      identity === undefined || identity === actionRefusedRichError.message
        ? null
        : identity,
  };
};

/**
 * Creates a confidential workflow's action: its amount encrypted, or its
 * withdrawal decrypted, then previewed, unless Review already created it. A
 * deposit's spent balance is checked first either way. The action's
 * transactions join the workflow only once the API accepted the prepared
 * request. An instant exit then finalizes the unwrap its action requested the
 * same way.
 */
export const makePrepareAction = Effect.gen(function* () {
  const [yieldOperations, zama] = yield* Effect.all([
    YieldOperations,
    ZamaService,
  ]);

  const failFor = (context: TransactionWorkflowContext) => {
    const workflowId = getTransactionWorkflowId(context.domain);
    return (
      message: string,
      cause: unknown,
      retryable: boolean,
      refused: TransactionPrepareError["refused"] = null
    ) =>
      new TransactionPrepareError({
        cause,
        message,
        refused,
        retryable,
        workflowId,
      });
  };

  /** Joins an action created for `input` to the workflow, once it is executable. */
  const attachAction = Effect.fn("TransactionWorkflow.attachAction")(
    function* ({
      action,
      context,
      input,
      previewedAt,
    }: {
      readonly action: YieldAction;
      /** Null for one Review previewed: a vault's EVM payloads date themselves. */
      readonly previewedAt: DateTime.Utc | null;
      readonly context: TransactionWorkflowContext;
      readonly input: ConfidentialTransactionWorkflowInput;
    }) {
      const fail = failFor(context);
      const validation = getValidStakeSessionTx(action);
      if (Result.isFailure(validation)) {
        return yield* fail(
          "The action preview is not executable.",
          validation.failure,
          false
        );
      }
      const prepared = makeYieldTransactionWorkflowInput({
        action: validation.success,
        inputToken: input.inputToken,
        previewedAt,
        providersDetails: input.providersDetails,
        walletScope: input.walletScope,
      });
      const inputError = validateTransactionWorkflowInput(prepared);
      if (inputError) return yield* fail(inputError.message, inputError, false);

      return attachPreparedYieldAction({ context, prepared });
    }
  );

  const attachPreview = Effect.fn("TransactionWorkflow.attachPreview")(
    function* ({
      context,
      input,
      request,
    }: {
      readonly context: TransactionWorkflowContext;
      readonly input: ConfidentialTransactionWorkflowInput;
      readonly request: ActionPreviewRequest;
    }) {
      const fail = failFor(context);
      const previewedAt = yield* DateTime.now;
      const action = yield* yieldOperations.previewAction(request).pipe(
        Effect.mapError((cause) => {
          const refused = refusalOf(cause);
          return fail(
            "The action preview failed.",
            cause,
            cause._tag !== "InputValidationError" && refused === null,
            refused
          );
        })
      );
      return yield* attachAction({ action, context, input, previewedAt });
    }
  );

  const prepareAction = Effect.fn("TransactionWorkflow.prepareAction")(
    function* ({
      context,
      input,
    }: {
      readonly context: TransactionWorkflowContext;
      readonly input: ConfidentialTransactionWorkflowInput;
    }) {
      const fail = failFor(context);
      const failPreparation = Effect.mapError(
        (error: ConfidentialPreparationError) =>
          fail(error.message, error, error.retryable)
      );
      const { preparation, prepared } = input;
      if (preparation._tag === "Encrypt") {
        yield* zama.checkConfidentialBalance(preparation).pipe(failPreparation);
      }
      if (prepared) {
        return yield* attachAction({
          action: prepared,
          context,
          input,
          previewedAt: null,
        });
      }
      const request = yield* prepareConfidentialCommand(zama, preparation).pipe(
        failPreparation
      );
      return yield* attachPreview({ context, input, request });
    }
  );

  /**
   * Finalizes the unwrap an instant exit requested: waits for the API to list
   * it with its WITHDRAW, decrypts its amount, then previews that WITHDRAW.
   */
  const finalizeUnwrap = Effect.fn("TransactionWorkflow.finalizeUnwrap")(
    function* ({
      chainId,
      context,
      input,
    }: {
      readonly chainId: ConfidentialChainId;
      readonly context: TransactionWorkflowContext;
      readonly input: ConfidentialTransactionWorkflowInput;
    }) {
      const fail = failFor(context);
      const owner = input.walletScope.address;
      const submission = context.submissions.find(
        ({ source }) =>
          source._tag === "Yield" && source.transaction.type === "UNWRAP"
      );
      // The API may not return the hash; a signed EVM transaction's keccak256
      // is its hash.
      const signedPayload = submission?.signedPayload ?? null;
      const hash =
        submission?.hash ??
        (signedPayload && isHex(signedPayload)
          ? TransactionHash.make(keccak256(signedPayload))
          : null);
      if (!hash) {
        return yield* fail("The unwrap transaction is unknown.", null, false);
      }
      const requestId = yield* zama
        .readUnwrapRequest({ chainId, hash, owner })
        .pipe(
          Effect.mapError((error) =>
            fail(error.message, error, error.retryable)
          )
        );

      const pendingAction = yield* yieldOperations
        .getYieldBalances({ address: owner, yieldId: input.yieldId })
        .pipe(
          Effect.flatMap((position) => {
            const listed = position.balances
              .filter(
                (balance) =>
                  balance.type === "withdrawable" &&
                  getEncryptedHandle(balance) === requestId
              )
              .flatMap((balance) => balance.pendingActions)
              .find(({ type }) => type === "WITHDRAW");
            return listed
              ? Effect.succeed(listed)
              : Effect.fail(new UnwrapNotListedError());
          }),
          // A transient read failure is one more poll, not the end of it.
          Effect.retry({
            schedule: Schedule.spaced(listingPoll.interval),
            times: listingPoll.times,
            while: (error) =>
              error._tag === "UnwrapNotListedError" ||
              isTransientApiFailure(error),
          }),
          Effect.mapError((error) =>
            error._tag === "UnwrapNotListedError"
              ? fail("The unwrap is not listed yet.", error, true)
              : fail("The unwrap could not be read.", error, true)
          )
        );

      const command: ManageActionCommand = {
        action: "WITHDRAW",
        address: owner,
        arguments: {},
        passthrough: pendingAction.passthrough,
        yieldId: input.yieldId,
      };
      const decrypted = yield* zama
        .decryptCommand({
          _tag: "Decrypt",
          chainId,
          command,
          handle: requestId,
        })
        .pipe(
          // The amount becomes publicly decryptable shortly after the unwrap.
          Effect.retry({
            schedule: Schedule.spaced(decryptionPoll.interval),
            times: decryptionPoll.times,
            while: (error) => error.retryable,
          }),
          Effect.mapError((error) =>
            fail(error.message, error, error.retryable)
          )
        );
      return yield* attachPreview({
        context,
        input,
        request: { command: decrypted, intent: "manage" },
      });
    }
  );

  return { finalizeUnwrap, prepareAction } as const;
});
