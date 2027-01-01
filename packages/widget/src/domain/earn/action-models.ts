import { Effect, Schema, SchemaTransformation, Struct } from "effect";

import * as YieldApi from "../../generated/api/yield-schema.ts";
import {
  OpenLiterals,
  TolerantArray,
  TolerantNullOr,
} from "../decoding/response-schema.ts";
import {
  ExactBaseUnitAmount,
  ExactDecimal,
  TolerantNullableUtcDateTimeFromString,
  UtcDateTimeFromString,
} from "../finance/scalars.ts";
import {
  ActionId,
  ExternalRequestId,
  ProviderOption,
  SignedTransactionPayload,
  TransactionHash,
  TransactionId,
  ValidatorAddress,
  WalletAddress,
  WalletSignature,
  YieldId,
} from "../identity/identifiers.ts";
import { NATIVE_TOKEN_ADDRESS, Token } from "../token/token.ts";
import {
  decodeExternalRequest,
  encodeExternalRequest,
  ExternalRequest,
  externalRequestFields,
  identifiedRequest,
} from "./external-request.ts";

const PendingActionArgumentField = Schema.Struct({
  ...Struct.pick(YieldApi.ArgumentFieldDto.fields, ["name", "required"]),
  maximum: Schema.optionalKey(Schema.NullOr(ExactDecimal)),
  minimum: Schema.optionalKey(Schema.NullOr(ExactDecimal)),
});

// Request bodies keep every generated field: the widget writes them.
const ActionArguments = Schema.Struct({
  ...YieldApi.ActionArgumentsDto.fields,
  providerId: Schema.optionalKey(ProviderOption),
  validatorAddress: Schema.optionalKey(ValidatorAddress),
  validatorAddresses: Schema.optionalKey(Schema.Array(ValidatorAddress)),
});

// The Legacy API records an action's tokens as whole objects, the Yield API
// as the address its requests carry.
const RecordedTokenArgument = Schema.Union([
  Schema.String,
  Schema.Struct({ address: Schema.optional(Schema.NullOr(Schema.String)) }),
]).pipe(
  Schema.decodeTo(
    Schema.String,
    SchemaTransformation.transform({
      decode: (token) =>
        typeof token === "string"
          ? token
          : (token.address ?? NATIVE_TOKEN_ADDRESS),
      encode: (address) => address,
    })
  )
);

// Forwarded whole to host wallets as `SKActionArguments`, which has no flag for
// the payload format an older client asked for.
const RecordedActionArguments = Schema.Struct({
  ...Struct.omit(ActionArguments.fields, ["ledgerWalletApiCompatible"]),
  inputToken: Schema.optionalKey(RecordedTokenArgument),
  outputToken: Schema.optionalKey(RecordedTokenArgument),
});

const ManageActionArguments = Schema.Struct({
  ...YieldApi.ActionArgumentsDto.fields,
  providerId: Schema.optionalKey(ProviderOption),
  validatorAddress: Schema.optionalKey(ValidatorAddress),
  validatorAddresses: Schema.optionalKey(Schema.Array(ValidatorAddress)),
});

const TransactionGasEstimate = Schema.Struct({
  amount: ExactDecimal,
  gasLimit: Schema.optionalKey(Schema.String),
  token: Token,
});

export const TransactionGasEstimateJson = Schema.fromJsonString(
  TransactionGasEstimate
);

const actionTransactionFields = {
  ...Struct.pick(YieldApi.TransactionDto.fields, [
    "network",
    "status",
    "type",
    "unsignedTransaction",
    "annotatedTransaction",
    "structuredTransaction",
    "stepIndex",
    "error",
    "gasEstimate",
    "explorerUrl",
    "isMessage",
  ]),
  broadcastedAt: TolerantNullableUtcDateTimeFromString({
    operation: "yield-action-transaction",
    field: "broadcastedAt",
  }),
  createdAt: UtcDateTimeFromString,
  expiresAt: Schema.optionalKey(UtcDateTimeFromString),
  hash: TolerantNullOr(TransactionHash, {
    operation: "yield-action-transaction",
    field: "hash",
  }),
  id: TransactionId,
};

export const ActionTransaction = Schema.Struct({
  ...actionTransactionFields,
  ...externalRequestFields,
}).pipe(
  Schema.check(identifiedRequest),
  Schema.decodeTo(
    Schema.Struct({
      ...Struct.map(actionTransactionFields, Schema.toType),
      external: Schema.NullOr(ExternalRequest),
    }),
    SchemaTransformation.transform({
      decode: (transaction) => decodeExternalRequest(transaction),
      encode: (transaction) => encodeExternalRequest(transaction),
    })
  )
);
export type ActionTransaction = typeof ActionTransaction.Type;

// Status polling and submission only read these fields; validating the rest
// would let unrelated additions fail an in-flight transaction.
const receiptFields = {
  ...Struct.pick(YieldApi.TransactionDto.fields, [
    "status",
    "explorerUrl",
    "error",
  ]),
  hash: TolerantNullOr(TransactionHash, {
    operation: "yield-transaction-receipt",
    field: "hash",
  }),
};

export const ActionTransactionReceipt = Schema.Struct({
  ...receiptFields,
  ...externalRequestFields,
}).pipe(
  Schema.check(identifiedRequest),
  Schema.decodeTo(
    Schema.Struct({
      ...Struct.map(receiptFields, Schema.toType),
      external: Schema.NullOr(ExternalRequest),
    }),
    SchemaTransformation.transform({
      decode: (transaction) => decodeExternalRequest(transaction),
      encode: (transaction) => encodeExternalRequest(transaction),
    })
  )
);
export type ActionTransactionReceipt = typeof ActionTransactionReceipt.Type;

/**
 * Protocol-side events the API records after an action completed, such as a
 * confidential batch settling or cancelling the request.
 */
const actionEventTypes = [
  "DEPOSIT_SETTLED",
  "DEPOSIT_CANCELLED",
  "REDEMPTION_SETTLED",
  "REDEMPTION_CANCELLED",
] as const;

// An event's `id` is unread, so it is not decoded.
const ActionEvent = Schema.Struct({
  type: Schema.Literals(actionEventTypes),
  transactionHash: TolerantNullOr(TransactionHash, {
    operation: "yield-action-event",
    field: "transactionHash",
  }),
  occurredAt: UtcDateTimeFromString,
});
export type ActionEvent = typeof ActionEvent.Type;

const isSupportedActionEvent = Schema.is(
  Schema.Struct({ type: Schema.Literals(actionEventTypes) })
);

// Event types added after this list are skipped; a malformed known event
// drops only itself.
const ActionEvents = TolerantArray(ActionEvent, {
  operation: "yield-action-events",
  isSupported: isSupportedActionEvent,
}).pipe(Schema.withDecodingDefaultKey(Effect.succeed([])));

// `executionPattern` is unread, so it is not decoded.
export const YieldAction = Schema.Struct({
  ...Struct.pick(YieldApi.ActionDto.fields, [
    "encryptedAmount",
    "intent",
    "status",
  ]),
  type: OpenLiterals(YieldApi.ActionDto.fields.type),
  address: WalletAddress,
  amount: Schema.NullOr(ExactDecimal),
  amountRaw: Schema.NullOr(ExactBaseUnitAmount),
  amountUsd: Schema.NullOr(ExactDecimal),
  completedAt: TolerantNullableUtcDateTimeFromString({
    operation: "yield-action",
    field: "completedAt",
  }),
  createdAt: UtcDateTimeFromString,
  events: ActionEvents,
  id: ActionId,
  rawArguments: Schema.NullOr(RecordedActionArguments),
  transactions: Schema.Array(ActionTransaction),
  yieldId: YieldId,
});
export type YieldAction = typeof YieldAction.Type;

export const ActionCommand = Schema.Struct({
  ...YieldApi.CreateActionDto.fields,
  address: WalletAddress,
  arguments: Schema.optionalKey(ActionArguments),
  yieldId: YieldId,
});
export type ActionCommand = typeof ActionCommand.Type;

/**
 * What the API estimates an enter or exit costs without creating it: the
 * gas in the yield's gas token, null when the network did not price it,
 * and, for some native enters (Solana), the balance to keep aside in place
 * of the gas.
 */
export const ActionSimulation = Schema.Struct({
  entryReserveEstimate: Schema.optionalKey(ExactDecimal),
  gas: Schema.Struct({
    amount: Schema.NullOr(ExactDecimal),
    token: Token,
  }),
});
export type ActionSimulation = typeof ActionSimulation.Type;

export const ManageActionCommand = Schema.Struct({
  ...YieldApi.CreateManageActionDto.fields,
  address: WalletAddress,
  arguments: Schema.optionalKey(ManageActionArguments),
  yieldId: YieldId,
});
export type ManageActionCommand = typeof ManageActionCommand.Type;

export const PendingAction = Schema.Struct({
  ...Struct.pick(YieldApi.PendingActionDto.fields, [
    "intent",
    "type",
    "passthrough",
  ]),
  amount: Schema.optionalKey(Schema.NullOr(ExactDecimal)),
  arguments: Schema.optionalKey(
    Schema.Union([
      Schema.Struct({
        fields: Schema.optionalKey(Schema.Array(PendingActionArgumentField)),
      }),
      Schema.Null,
    ])
  ),
});
export type PendingAction = typeof PendingAction.Type;

export type ReportExternalTransactionCommand = {
  readonly transactionId: TransactionId;
  readonly externalId: ExternalRequestId;
  readonly status: typeof YieldApi.ReportExternalTransactionDto.Type.status;
};

export const SubmitTransactionHashCommand = Schema.Struct({
  payload: Schema.Struct({ hash: TransactionHash }),
  transactionId: TransactionId,
});
export type SubmitTransactionHashCommand =
  typeof SubmitTransactionHashCommand.Type;

/** A yield message is submitted as its signature, a transaction as its payload. */
export const SubmitSignedTransactionCommand = Schema.Struct({
  payload: Schema.Struct({
    signedTransaction: Schema.Union([
      SignedTransactionPayload,
      WalletSignature,
    ]),
  }),
  transactionId: TransactionId,
});
export type SubmitSignedTransactionCommand =
  typeof SubmitSignedTransactionCommand.Type;

export const TransactionStatusCommand = Schema.Struct({
  transactionId: TransactionId,
});
export type TransactionStatusCommand = typeof TransactionStatusCommand.Type;

export const YieldPendingActionType = Schema.Union([
  PendingAction.fields.type,
  ManageActionCommand.fields.action,
]);
export type YieldPendingActionType = typeof YieldPendingActionType.Type;
