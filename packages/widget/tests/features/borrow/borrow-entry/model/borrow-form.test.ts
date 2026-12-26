import { describe, expect, it } from "@effect/vitest";
import { Cause, Option, Schema } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { decodeTokenId } from "../../../../../src/domain/borrow/ids.ts";
import type { Market } from "../../../../../src/domain/borrow/market.ts";
import { TokenBalancesResponse } from "../../../../../src/domain/finance/models.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import { changedBorrowForm } from "../../../../../src/features/borrow/borrow-entry/model/borrow-form.ts";
import { ApiRequestError } from "../../../../../src/services/api/resource-sources.ts";
import {
  makeBorrowCollateralTokenDto,
  makeBorrowMarket,
  wethTokenAddress,
} from "../../../../fixtures/borrow.ts";

const owner = {
  address: Schema.decodeSync(WalletAddress)(
    "0x1111111111111111111111111111111111111111"
  ),
  network: "ethereum" as const,
};
const wbtcTokenAddress = "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599";
const heldToken = (address: string, symbol: string, decimals: number) => ({
  amount: "1",
  availableYields: [],
  token: {
    address,
    decimals,
    name: symbol,
    network: "ethereum" as const,
    symbol,
  },
});
const balances = Schema.decodeSync(TokenBalancesResponse)([
  heldToken(wethTokenAddress, "WETH", 18),
  heldToken(wbtcTokenAddress, "WBTC", 8),
]);
const market = makeBorrowMarket({
  collateralTokens: [
    makeBorrowCollateralTokenDto({ priceUsd: "2000" }),
    makeBorrowCollateralTokenDto({
      priceUsd: "1000",
      token: {
        address: wbtcTokenAddress,
        decimals: 8,
        name: "Wrapped BTC",
        symbol: "WBTC",
      },
    }),
  ],
});
const weth = decodeTokenId(market.collateralTokens[0]!.token);
const wbtc = decodeTokenId(market.collateralTokens[1]!.token);

/** A refresh that failed over the last read `value`. */
const failedOver = <A>(value: A) =>
  AsyncResult.failure<A, ApiRequestError>(
    Cause.fail(
      new ApiRequestError({
        cause: new Error("offline"),
        failure: { _tag: "Unreachable" },
        operation: "refresh",
      })
    ),
    { previousSuccess: Option.some(AsyncResult.success(value)) }
  );

describe("changedBorrowForm", () => {
  const typed = {
    action: { type: "collateralAmount/set", amount: "1" },
    form: null,
    owner,
  } as const;

  it("pins the shown defaults while the catalog refresh is failing", () => {
    const markets: ReadonlyArray<Market> = [
      market,
      makeBorrowMarket({ id: "aave-v3-ethereum-dai" }),
    ];

    expect(
      changedBorrowForm({
        ...typed,
        markets: failedOver(markets),
        tokenBalances: AsyncResult.success(balances),
      }).intent
    ).toEqual({
      borrowAmount: "0",
      collateralAmount: "1",
      selectedCollateralTokenId: weth,
      selectedMarketId: market.id,
    });
  });

  it("pins the collateral ranked by the last balances while their refresh is failing", () => {
    // Without balances, WETH leads; the wallet holds only WBTC.
    expect(
      changedBorrowForm({
        ...typed,
        markets: AsyncResult.success([market]),
        tokenBalances: failedOver(balances.slice(1)),
      }).intent.selectedCollateralTokenId
    ).toBe(wbtc);
  });
});
