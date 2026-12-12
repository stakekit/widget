import { assert, describe, it } from "@effect/vitest";
import BigNumber from "bignumber.js";
import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { TokenBalance } from "../../../../src/domain/finance/models.ts";
import { Prices } from "../../../../src/domain/finance/prices.ts";
import type { YieldId } from "../../../../src/domain/identity/identifiers.ts";
import { Token } from "../../../../src/domain/token/token.ts";
import {
  type EarnQueryResults,
  resolveEarnFromQueries,
} from "../../../../src/features/earn/components/earn-reads.ts";
import { setAmount } from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import type { EarnSelectionView } from "../../../../src/features/earn/model/earn-selection/types.ts";
import {
  reconcileEarnEntry,
  withEarnIntent,
} from "../../../../src/features/earn/model/entry-owner.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const token = (symbol: string, address?: string) =>
  Schema.decodeSync(Token)({
    symbol,
    name: symbol,
    network: "ethereum",
    decimals: 18,
    ...(address === undefined ? {} : { address }),
  });

const eth = token("ETH");
const usdc = token("USDC", "0x00000000000000000000000000000000000000a1");
const dai = token("DAI", "0x00000000000000000000000000000000000000a2");

const catalog = [eth, usdc, dai].map((item) => ({
  token: item,
  availableYields: [`ethereum-${item.symbol.toLowerCase()}-lending` as YieldId],
}));

const balancesOf = (
  amounts: Readonly<Record<string, number>>
): ReadonlyArray<TokenBalance> =>
  catalog.map(({ token: item }) => ({
    token: item,
    amount: new BigNumber(amounts[item.symbol] ?? 0),
    availableYields: [],
  })) as ReadonlyArray<TokenBalance>;

const prices = new Prices(
  new Map(
    [eth, usdc, dai].map((item) => [
      `ethereum-${item.address?.toLowerCase() ?? ""}`,
      { price: new BigNumber(1), price24H: undefined },
    ])
  )
);

const queriesWith = (
  balances: ReadonlyArray<TokenBalance>
): Partial<EarnQueryResults> => ({
  tokenCatalog: AsyncResult.success(catalog),
  tokenOffers: AsyncResult.success([]),
  balances: AsyncResult.success(balances),
  balancePrices: AsyncResult.success(prices),
  providers: AsyncResult.success(new Map()),
  campaigns: AsyncResult.success([]),
});

const setup = Effect.gen(function* () {
  const instance = yield* instanceShare();
  const wallet = walletShare(connectedWallet());
  const state = reconcileEarnEntry(null, wallet, {
    categoryGrouping: false,
    initParams: null,
  });
  const resolve = (
    queries: Partial<EarnQueryResults>,
    amount: string | null = null
  ) =>
    resolveEarnFromQueries({
      configuration: instance.configuration,
      initParams: instance.initParams,
      wallet,
      state:
        amount === null
          ? state
          : withEarnIntent(state, setAmount(state.intent, amount)),
      previous: null,
      now: null,
      queries,
    });
  return { resolve };
});

const symbolsOf = ({ view }: { readonly view: EarnSelectionView }) =>
  view.resources.tokenOptions.items.map((option) => option.token.symbol);

describe("Earn reads", () => {
  it.effect("keeps the ranked tokens while only the amount changes", () =>
    Effect.gen(function* () {
      const { resolve } = yield* setup;
      const queries = queriesWith(balancesOf({ DAI: 20, USDC: 50 }));
      const before = resolve(queries);
      const typed = resolve(queries, "1.5");

      assert.deepStrictEqual(symbolsOf(before), ["USDC", "DAI", "ETH"]);
      assert.strictEqual(
        typed.view.resources.tokenOptions.items,
        before.view.resources.tokenOptions.items
      );
      assert.strictEqual(typed.view.form.stakeAmount, "1.5");
    })
  );

  it.effect("ranks the tokens again when the balances change", () =>
    Effect.gen(function* () {
      const { resolve } = yield* setup;
      resolve(queriesWith(balancesOf({ DAI: 20, USDC: 50 })));
      const moved = resolve(queriesWith(balancesOf({ DAI: 80, USDC: 50 })));

      assert.deepStrictEqual(symbolsOf(moved), ["DAI", "USDC", "ETH"]);
    })
  );
});
