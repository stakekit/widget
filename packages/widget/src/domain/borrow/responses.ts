import { Schema, SchemaGetter, Struct } from "effect";

import * as BorrowApi from "../../generated/api/borrow.ts";
import {
  PartitionedArray,
  TolerantArray,
  TolerantNullOr,
} from "../decoding/response-schema.ts";
import {
  ExactBaseUnitAmount,
  ExactDecimal,
  UtcDateTimeFromString,
} from "../finance/scalars.ts";
import { ActionMetadata } from "./action.ts";
import {
  ActionId,
  IntegrationId,
  MarketId,
  TokenAddress,
  WalletAddress,
} from "./ids.ts";
import { Integration } from "./integration.ts";
import { Market } from "./market.ts";
import { Transaction } from "./transaction.ts";

const actionIdentifier = Schema.Struct({ id: ActionId }).pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((value) => value.id),
    encode: SchemaGetter.forbidden(() => "Action identifier is decode-only"),
  })
);

const IntegrationIdentifier = Schema.Struct({ id: IntegrationId }).pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform(({ id }) => id),
    encode: SchemaGetter.forbidden(
      () => "Integration identifier is decode-only"
    ),
  })
);

/** A listed integration the widget can't read, as far as it can. */
export const RejectedIntegration = Schema.Struct({
  id: IntegrationId,
  /** Null or missing when unreadable: it can then be on any network. */
  networks: Schema.optionalKey(
    TolerantNullOr(Schema.Array(Schema.String), {
      operation: "borrow-integrations",
      field: "networks",
    })
  ),
});

/** Integrations, and those listed that the widget can't read. */
export const BorrowIntegrationsResponse = PartitionedArray(Integration, {
  operation: "borrow-integrations",
  identifier: IntegrationIdentifier,
  rejected: RejectedIntegration,
});

const MarketIdentifier = Schema.Struct({ id: MarketId }).pipe(
  Schema.decodeTo(Schema.toType(MarketId), {
    decode: SchemaGetter.transform(({ id }) => id),
    encode: SchemaGetter.forbidden(() => "Market identifier is decode-only"),
  })
);

/** Markets, and the ids of those the API lists but the widget can't read. */
const BorrowMarketItems = PartitionedArray(Market, {
  operation: "borrow-markets",
  identifier: MarketIdentifier,
  rejected: MarketIdentifier,
});

export const BorrowMarketsResponse = Schema.Struct({
  // Pagination reads these to request the remaining pages.
  ...Struct.pick(BorrowApi.MarketsControllerGetMarketsV1200.fields, [
    "total",
    "offset",
    "limit",
  ]),
  items: Schema.optionalKey(BorrowMarketItems),
});

const BorrowActivityRawArguments = Schema.Struct({
  marketId: MarketId,
  tokenAddress: Schema.optionalKey(TokenAddress),
  collateralTokenAddress: Schema.optionalKey(TokenAddress),
  amount: Schema.optionalKey(ExactDecimal),
  amountRaw: Schema.optionalKey(ExactBaseUnitAmount),
});

const BorrowActivityTransaction = Schema.Struct(
  Struct.pick(Transaction.fields, ["id", "network", "status", "type"])
);

const BorrowActivityMetadata = Schema.Struct(
  Struct.pick(ActionMetadata.fields, [
    "currentHealthFactor",
    "predictedHealthFactor",
    "currentLtv",
    "predictedLtv",
    "originationFeeAmount",
    "feeAmount",
  ])
);

/**
 * A listed Borrow action, dated like Yield Activity so both feeds sort together.
 * Only the fields Activity rows and details read are decoded, so malformed
 * execution data cannot drop a historical row; malformed metadata reads as null.
 */
export const BorrowActivityAction = Schema.Struct({
  id: ActionId,
  integrationId: IntegrationId,
  address: WalletAddress,
  action: BorrowApi.ActionDto.fields.action,
  status: BorrowApi.ActionDto.fields.status,
  createdAt: UtcDateTimeFromString,
  rawArguments: Schema.optionalKey(BorrowActivityRawArguments),
  metadata: Schema.optionalKey(
    TolerantNullOr(BorrowActivityMetadata, {
      operation: "borrow-actions",
      field: "metadata",
    })
  ),
  transactions: Schema.Array(BorrowActivityTransaction),
});
export type BorrowActivityAction = typeof BorrowActivityAction.Type;

// The generated list response declares `items: never`; the API returns actions.
export const BorrowActionsPage = Schema.Struct({
  ...Struct.pick(BorrowApi.ActionsControllerGetActionsV1200.fields, [
    "total",
    "offset",
    "limit",
  ]),
  items: Schema.optionalKey(
    TolerantArray(BorrowActivityAction, {
      operation: "borrow-actions",
      identifier: actionIdentifier,
    })
  ),
});
export type BorrowActionsPage = typeof BorrowActionsPage.Type;
