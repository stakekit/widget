import { Effect, Option, Stream } from "effect";

import {
  ActionCommand,
  ActionTransactionReceipt,
  ManageActionCommand,
  type ReportExternalTransactionCommand,
  type SubmitSignedTransactionCommand,
  type SubmitTransactionHashCommand,
  type TransactionStatusCommand,
  YieldAction,
} from "../../../domain/earn/action-models.ts";
import type * as YieldApi from "../../../generated/api/yield.ts";
import { hasErrorCopy } from "../../errors/error-copy.ts";
import type { RichErrorService } from "../../errors/rich-error-service.ts";
import type { GeoBlockService } from "../../geoblocking.ts";
import type { WidgetTranslation } from "../../translation/widget-translation.ts";
import type { ActionPreviewRequest } from "../operations.ts";
import {
  actionRefusedRichError,
  ApiFailure,
  ApiRequestError,
  type ResponseDecodeError,
} from "../resource-sources.ts";
import {
  decodeApiResponse,
  encodeApiRequest,
  presentApiRequestError,
} from "./api-operation.ts";
import type { ApiClients } from "./transport.ts";
import { makeYieldResourceSource } from "./yield-resource-source.ts";

export const makeYieldOperations = (
  yieldApi: ApiClients<YieldApi.YieldApi>,
  richErrors: RichErrorService["Service"],
  translation: WidgetTranslation["Service"],
  geoBlock: GeoBlockService["Service"]
) => {
  const presentRequestError = presentApiRequestError(richErrors);
  const { getSingleYieldBalances } = makeYieldResourceSource(yieldApi.read);

  const isRegionBlocked = Stream.runHead(geoBlock.states).pipe(
    Effect.map(Option.exists((state) => state !== false))
  );

  /**
   * Names a 403 whose body is unreadable or has no Error Copy; any other
   * failure stays. So does the region block that is the first of its Widget
   * Instance: its own notice opens, which later ones no longer do.
   */
  const nameRefusal = (blockedBefore: boolean) =>
    Effect.fnUntraced(function* (error: ApiRequestError | ResponseDecodeError) {
      if (
        error._tag !== "ApiRequestError" ||
        error.failure._tag !== "ErrorStatus" ||
        error.failure.status !== 403
      ) {
        return yield* error;
      }
      const { body } = error.failure;
      if (body === null && !blockedBefore && (yield* isRegionBlocked)) {
        return yield* error;
      }
      const translator = yield* Stream.runHead(translation.translators);
      if (
        body !== null &&
        Option.exists(translator, ({ t }) => hasErrorCopy(t, body.message))
      ) {
        return yield* error;
      }
      return yield* ApiRequestError.make({
        cause: error.cause,
        failure: ApiFailure.cases.ErrorStatus.make({
          body: actionRefusedRichError,
          status: error.failure.status,
        }),
        operation: error.operation,
      });
    });

  const previewAction = Effect.fn("YieldOperations.previewAction")(function* (
    request: ActionPreviewRequest
  ) {
    const blockedBefore = yield* isRegionBlocked;
    switch (request.intent) {
      case "enter": {
        const payload = yield* encodeApiRequest(
          "action-enter-request",
          ActionCommand
        )(request.command);
        return yield* yieldApi.write
          .ActionsControllerEnterYield({ payload })
          .pipe(
            decodeApiResponse("action-enter-preview", YieldAction),
            Effect.catch(nameRefusal(blockedBefore)),
            presentRequestError
          );
      }
      case "exit": {
        const payload = yield* encodeApiRequest(
          "action-exit-request",
          ActionCommand
        )(request.command);
        return yield* yieldApi.write
          .ActionsControllerExitYield({ payload })
          .pipe(
            decodeApiResponse("action-exit-preview", YieldAction),
            Effect.catch(nameRefusal(blockedBefore)),
            presentRequestError
          );
      }
      case "manage": {
        const payload = yield* encodeApiRequest(
          "action-manage-request",
          ManageActionCommand
        )(request.command);
        return yield* yieldApi.write
          .ActionsControllerManageYield({ payload })
          .pipe(
            decodeApiResponse("action-manage-preview", YieldAction),
            Effect.catch(nameRefusal(blockedBefore)),
            presentRequestError
          );
      }
    }
  });

  const getTransactionStatus = Effect.fn(
    "YieldOperations.getTransactionStatus"
  )(function* (
    command: TransactionStatusCommand,
    options?: { readonly background: boolean }
  ) {
    const read = yieldApi.read
      .TransactionsControllerGetTransaction(command.transactionId, undefined)
      .pipe(
        decodeApiResponse("get-transaction-status", ActionTransactionReceipt)
      );
    return yield* options?.background ? read : read.pipe(presentRequestError);
  });

  const reportExternalTransaction = Effect.fn(
    "YieldOperations.reportExternalTransaction"
  )(function* ({
    transactionId,
    externalId,
    status,
  }: ReportExternalTransactionCommand) {
    return yield* yieldApi.write
      .TransactionsControllerReportExternalTransaction(transactionId, {
        payload: { externalId, status },
      })
      .pipe(
        decodeApiResponse(
          "report-external-transaction",
          ActionTransactionReceipt
        )
      );
  });

  const sendTransactionHash = (command: SubmitTransactionHashCommand) =>
    yieldApi.write
      .TransactionsControllerSubmitTransactionHash(command.transactionId, {
        payload: command.payload,
      })
      .pipe(
        decodeApiResponse("submit-transaction-hash", ActionTransactionReceipt)
      );

  const submitTransactionHash = Effect.fn(
    "YieldOperations.submitTransactionHash"
  )(function* (command: SubmitTransactionHashCommand) {
    return yield* sendTransactionHash(command).pipe(presentRequestError);
  });

  const submitTransactionHashInBackground = Effect.fn(
    "YieldOperations.submitTransactionHashInBackground"
  )(function* (command: SubmitTransactionHashCommand) {
    return yield* sendTransactionHash(command);
  });

  const submitSignedTransaction = Effect.fn(
    "YieldOperations.submitSignedTransaction"
  )(function* (command: SubmitSignedTransactionCommand) {
    return yield* yieldApi.write
      .TransactionsControllerSubmitTransaction(command.transactionId, {
        payload: command.payload,
      })
      .pipe(
        decodeApiResponse(
          "submit-signed-transaction",
          ActionTransactionReceipt
        ),
        presentRequestError
      );
  });

  return {
    getTransactionStatus,
    getYieldBalances: getSingleYieldBalances,
    previewAction,
    reportExternalTransaction,
    submitSignedTransaction,
    submitTransactionHash,
    submitTransactionHashInBackground,
  } as const;
};
