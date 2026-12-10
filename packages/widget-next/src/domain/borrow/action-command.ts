import { Schema } from "effect";

import * as BorrowApi from "../../generated/api/borrow.ts";
import { IntegrationId, MarketId, TokenAddress, WalletAddress } from "./ids.ts";

export const ActionCommand = Schema.Struct({
  ...BorrowApi.ActionRequestDto.fields,
  integrationId: IntegrationId,
  address: WalletAddress,
  args: Schema.Struct({
    ...BorrowApi.ArgumentsDto.fields,
    marketId: MarketId,
    tokenAddress: Schema.optionalKey(TokenAddress),
    collateralTokenAddress: Schema.optionalKey(TokenAddress),
  }),
});
export type ActionCommand = typeof ActionCommand.Type;
