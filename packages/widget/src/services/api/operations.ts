import { Context, type Effect, Option } from "effect";

import type { ActionCommand as BorrowActionCommand } from "../../domain/borrow/action-command.ts";
import type { Action as BorrowAction } from "../../domain/borrow/action.ts";
import type { BorrowFeatureDisabled } from "../../domain/borrow/availability.ts";
import type {
  ActionId as BorrowActionId,
  TransactionId as BorrowTransactionId,
} from "../../domain/borrow/ids.ts";
import type {
  SubmitTransactionCommand as BorrowSubmitTransactionCommand,
  SubmitTransactionResult as BorrowSubmitTransactionResult,
} from "../../domain/borrow/transaction.ts";
import type {
  ActionCommand,
  ActionTransactionReceipt,
  ManageActionCommand,
  ReportExternalTransactionCommand,
  SubmitSignedTransactionCommand,
  SubmitTransactionHashCommand,
  TransactionStatusCommand,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import type { EarnYieldBalancesResponse } from "../../domain/earn/responses.ts";
import type {
  WalletAddress,
  YieldId,
} from "../../domain/identity/identifiers.ts";
import {
  actionRefusedRichError,
  ApiFailure,
  type ApiRequestError,
  type InputValidationError,
  type MissingBorrowApiConfig,
  type ResponseDecodeError,
} from "./resource-sources.ts";

export type ActionPreviewRequest =
  | {
      readonly intent: "enter" | "exit";
      readonly command: ActionCommand;
    }
  | {
      readonly intent: "manage";
      readonly command: ManageActionCommand;
    };

type ApiOperationFailure = ApiRequestError | ResponseDecodeError;
export type BorrowOperationFailure =
  | ApiOperationFailure
  | BorrowFeatureDisabled
  | MissingBorrowApiConfig;

type BorrowOperationsService = {
  readonly executeAction: (
    command: BorrowActionCommand
  ) => Effect.Effect<BorrowAction, BorrowOperationFailure>;
  /** A `background` read never presents its failure as a Rich Error. */
  readonly getAction: (
    actionId: BorrowActionId,
    options?: { readonly background: boolean }
  ) => Effect.Effect<BorrowAction | null, BorrowOperationFailure>;
  readonly stepAction: (
    actionId: BorrowActionId
  ) => Effect.Effect<BorrowAction, BorrowOperationFailure>;
  readonly submitTransaction: (request: {
    readonly command: BorrowSubmitTransactionCommand;
    readonly transactionId: BorrowTransactionId;
  }) => Effect.Effect<BorrowSubmitTransactionResult, BorrowOperationFailure>;
  /**
   * `submitTransaction` for work that outlives the user's Transaction Flow:
   * it never presents the failure as a Rich Error.
   */
  readonly submitTransactionInBackground: (request: {
    readonly command: BorrowSubmitTransactionCommand;
    readonly transactionId: BorrowTransactionId;
  }) => Effect.Effect<BorrowSubmitTransactionResult, BorrowOperationFailure>;
};

type YieldOperationsService = {
  /** A wallet's balances in one yield, read for a workflow in progress. */
  readonly getYieldBalances: (request: {
    readonly address: WalletAddress;
    readonly yieldId: YieldId;
  }) => Effect.Effect<EarnYieldBalancesResponse, ApiOperationFailure>;
  readonly getTransactionStatus: (
    command: TransactionStatusCommand,
    options?: { readonly background: boolean }
  ) => Effect.Effect<ActionTransactionReceipt, ApiOperationFailure>;
  readonly previewAction: (
    request: ActionPreviewRequest
  ) => Effect.Effect<YieldAction, ApiOperationFailure | InputValidationError>;
  /** Registration retries and background reconciliation never present a Rich Error. */
  readonly reportExternalTransaction: (
    command: ReportExternalTransactionCommand
  ) => Effect.Effect<ActionTransactionReceipt, ApiOperationFailure>;
  readonly submitSignedTransaction: (
    command: SubmitSignedTransactionCommand
  ) => Effect.Effect<ActionTransactionReceipt, ApiOperationFailure>;
  readonly submitTransactionHash: (
    command: SubmitTransactionHashCommand
  ) => Effect.Effect<ActionTransactionReceipt, ApiOperationFailure>;
  /**
   * `submitTransactionHash` for work that outlives the user's Transaction
   * Flow: it never presents the failure as a Rich Error.
   */
  readonly submitTransactionHashInBackground: (
    command: SubmitTransactionHashCommand
  ) => Effect.Effect<ActionTransactionReceipt, ApiOperationFailure>;
};

export class BorrowOperations extends Context.Service<
  BorrowOperations,
  BorrowOperationsService
>()("@stakekit/widget/services/api/operations/BorrowOperations") {}

export class YieldOperations extends Context.Service<
  YieldOperations,
  YieldOperationsService
>()("@stakekit/widget/services/api/operations/YieldOperations") {}

const transientStatuses: ReadonlySet<number> = new Set([
  408, 429, 500, 502, 503, 504,
]);

/**
 * Whether repeating the request may succeed: it never reached the API, or the
 * API answered with a transient status. Every other failure, including an
 * unreadable response, is final.
 */
export const isTransientApiFailure = (
  error: BorrowOperationFailure | InputValidationError
): boolean =>
  error._tag === "ApiRequestError" &&
  ApiFailure.match(error.failure, {
    ErrorStatus: ({ status }) => transientStatuses.has(status),
    InvalidRequest: () => false,
    Unreachable: () => true,
    UnreadableResponse: () => false,
  });

/**
 * Whether the API refused to create the action, with no Rich Error of its
 * own. The same request is refused again.
 */
export const isActionRefused = (
  error: ApiOperationFailure | InputValidationError
): boolean =>
  error._tag === "ApiRequestError" &&
  error.failure._tag === "ErrorStatus" &&
  error.failure.status === 403 &&
  (error.failure.body === null ||
    error.failure.body.message === actionRefusedRichError.message);

/**
 * The API's own explanation when it refused a request: the message of a 4xx
 * response that carries one.
 */
export const getApiRejectionReason = (
  failure: ApiFailure
): Option.Option<string> =>
  failure._tag === "ErrorStatus" &&
  failure.status >= 400 &&
  failure.status < 500 &&
  failure.body !== null
    ? Option.some(failure.body.message)
    : Option.none();
