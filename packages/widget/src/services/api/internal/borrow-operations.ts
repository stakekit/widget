import { Effect, Schema } from "effect";

import type { ActionCommand as BorrowActionCommand } from "../../../domain/borrow/action-command.ts";
import { Action as BorrowAction } from "../../../domain/borrow/action.ts";
import type {
  ActionId as BorrowActionId,
  TransactionId as BorrowTransactionId,
} from "../../../domain/borrow/ids.ts";
import {
  type SubmitTransactionCommand as BorrowSubmitTransactionCommand,
  SubmitTransactionResult as BorrowSubmitTransactionResult,
} from "../../../domain/borrow/transaction.ts";
import type * as BorrowApi from "../../../generated/api/borrow-client.ts";
import type { RichErrorService } from "../../errors/rich-error-service.ts";
import {
  decodeApiResponse,
  presentApiRequestError,
  withApiRequestError,
  withResponseDecodeError,
} from "./api-operation.ts";
import { requireBorrowTransport } from "./borrow-transport.ts";
import type { ApiClients } from "./transport.ts";

type SubmitTransactionRequest = {
  readonly command: BorrowSubmitTransactionCommand;
  readonly transactionId: BorrowTransactionId;
};

export const makeBorrowOperations = (
  borrow: ApiClients<BorrowApi.BorrowApi> | null,
  borrowEnabled: boolean,
  richErrors: RichErrorService["Service"]
) => {
  const presentRequestError = presentApiRequestError(richErrors);

  const requireTransport = Effect.fn("BorrowOperations.requireTransport")(
    function* () {
      return yield* requireBorrowTransport(borrow, borrowEnabled);
    }
  );

  // Review presents creation failures inline, including the API's reason.
  const executeAction = Effect.fn("BorrowOperations.executeAction")(function* (
    command: BorrowActionCommand
  ) {
    const client = yield* requireTransport();
    return yield* client.write
      .ActionsControllerExecuteActionV1({ payload: command })
      .pipe(decodeApiResponse("borrow-action-create", BorrowAction));
  });

  const getAction = Effect.fn("BorrowOperations.getAction")(function* (
    actionId: BorrowActionId,
    options?: { readonly background: boolean }
  ) {
    const client = yield* requireTransport();
    const read = client.read
      .ActionsControllerGetActionV1(actionId, undefined)
      .pipe(withApiRequestError("borrow-action-status"));
    const response = yield* options?.background
      ? read
      : presentRequestError(read);

    if (!response) return null;

    return yield* Schema.decodeUnknownEffect(BorrowAction)(response).pipe(
      withResponseDecodeError("borrow-action-status")
    );
  });

  const stepAction = Effect.fn("BorrowOperations.stepAction")(function* (
    actionId: BorrowActionId
  ) {
    const client = yield* requireTransport();
    return yield* client.write
      .ActionsControllerStepV1(actionId, undefined)
      .pipe(
        decodeApiResponse("borrow-action-step", BorrowAction),
        presentRequestError
      );
  });

  const sendTransaction = Effect.fn("BorrowOperations.sendTransaction")(
    function* (request: SubmitTransactionRequest) {
      const client = yield* requireTransport();
      return yield* client.write
        .TransactionsControllerSubmitTransactionV1(request.transactionId, {
          payload: request.command,
        })
        .pipe(
          decodeApiResponse(
            "borrow-transaction-submit",
            BorrowSubmitTransactionResult
          )
        );
    }
  );

  const submitTransaction = Effect.fn("BorrowOperations.submitTransaction")(
    function* (request: SubmitTransactionRequest) {
      return yield* sendTransaction(request).pipe(presentRequestError);
    }
  );

  const submitTransactionInBackground = Effect.fn(
    "BorrowOperations.submitTransactionInBackground"
  )(function* (request: SubmitTransactionRequest) {
    return yield* sendTransaction(request);
  });

  return {
    executeAction,
    getAction,
    stepAction,
    submitTransaction,
    submitTransactionInBackground,
  } as const;
};
