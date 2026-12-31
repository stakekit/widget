import { Schema } from "effect";

import * as LegacyApi from "../../generated/api/legacy-schema.ts";
import * as YieldApi from "../../generated/api/yield-schema.ts";
import { TolerantArray } from "../decoding/response-schema.ts";
import {
  TokenAddress,
  WalletAddress,
  YieldId,
} from "../identity/identifiers.ts";
import { Network } from "../network/network.ts";
import { LegacyToken } from "../token/token.ts";
import { AdditionalAddresses } from "../wallet/address.ts";
import { ExactDecimal } from "./scalars.ts";

export const TokenBalanceScanCommand = Schema.Struct({
  address: WalletAddress,
  network: Network,
});
export type TokenBalanceScanCommand = typeof TokenBalanceScanCommand.Type;

export const TokenBalance = Schema.Struct({
  amount: ExactDecimal,
  availableYields: Schema.Array(YieldId),
  token: LegacyToken,
});
export type TokenBalance = typeof TokenBalance.Type;

export const TokenBalancesResponse = TolerantArray(TokenBalance, {
  operation: "token-balances-scan",
});

const GasBalanceAddress = Schema.Struct({
  ...LegacyApi.AddressWithTokenDto.fields,
  address: WalletAddress,
  additionalAddresses: Schema.optionalKey(AdditionalAddresses),
  network: Network,
  tokenAddress: Schema.optionalKey(TokenAddress),
});

export const GasBalancesCommand = Schema.Struct({
  ...LegacyApi.BalancesRequestDto.fields,
  addresses: Schema.Array(GasBalanceAddress).check(Schema.isMinLength(1)),
});
export type GasBalancesCommand = typeof GasBalancesCommand.Type;

export const GasTokenBalancesResponse = TolerantArray(TokenBalance, {
  operation: "gas-balance-check",
});

const YieldBalancesQuery = Schema.Struct({
  ...YieldApi.BalancesQueryDto.fields,
  address: WalletAddress,
  network: Network,
  yieldId: Schema.optionalKey(YieldId),
});

export const YieldBalancesCommand = Schema.Struct({
  ...YieldApi.BalancesRequestDto.fields,
  queries: Schema.Array(YieldBalancesQuery)
    .check(Schema.isMinLength(1))
    .check(Schema.isMaxLength(25)),
});
export type YieldBalancesCommand = typeof YieldBalancesCommand.Type;
