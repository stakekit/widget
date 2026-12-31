import { assert, describe, it } from "@effect/vitest";
import BigNumber from "bignumber.js";
import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { TokenBalance } from "../../../../src/domain/finance/models.ts";
import { Prices } from "../../../../src/domain/finance/prices.ts";
import type { YieldId } from "../../../../src/domain/identity/identifiers.ts";
import { Token } from "../../../../src/domain/token/token.ts";
import type { EarnQueryResults } from "../../../../src/features/earn/components/earn-reads.ts";
import {
  resolve,
  selectionQueries,
  settle,
  type ShownDirectory,
} from "../../../../src/features/earn/components/earn-reconciliation.ts";
import { setAmount } from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import type { EarnSelectionView } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { reconcileEarnEntry } from "../../../../src/features/earn/model/entry-owner.ts";
import {
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { catalogOf } from "../../../support/earn-reads.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { unreachable } from "../../../support/queries.ts";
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

const usdcLending = yieldApiYieldFixture({
  id: "ethereum-usdc-lending",
  token: { ...yieldApiYieldDtoFixture().token, ...usdc },
});

/** The reads once USDC's yield is on screen. */
const shownUsdc = (
  balances: ReadonlyArray<TokenBalance>
): Partial<EarnQueryResults> => ({
  ...queriesWith(balances),
  tokenYields: AsyncResult.success({
    items: [usdcLending],
    missingYieldIds: [],
  }),
});

const setup = Effect.gen(function* () {
  const instance = yield* instanceShare();
  const wallet = walletShare(connectedWallet());
  const state = reconcileEarnEntry(null, wallet, {
    categoryGrouping: false,
    initParams: null,
  });
  const current = (
    queries: Partial<EarnQueryResults>,
    previous: ShownDirectory | null = null,
    earnEntry = state
  ) => ({
    reads: { instance, wallet, earnEntry },
    model: { previous, now: null },
    queries,
  });
  return { current, state };
});

const symbolsOf = (view: EarnSelectionView) =>
  view.resources.tokenOptions.items.map((option) => option.token.symbol);

describe("Earn reads", () => {
  it.effect(
    "resolves the funded token's yield even when reading a result needs its own query key",
    () =>
      Effect.gen(function* () {
        const { current } = yield* setup;
        const selected = usdcLending;
        const reads = selectionQueries(() => "Settled");
        // Effect UI opens the result by first evaluating the query's arguments.
        // Asking for the final view must not recursively open the same result.
        const context = current({
          ...queriesWith(balancesOf({ USDC: 50 })),
          tokenCatalog: AsyncResult.success(catalogOf([selected])),
          get tokenYields(): EarnQueryResults["tokenYields"] {
            const args = reads.tokenYields.args(context);
            return AsyncResult.success({
              items: args?.yieldIds.includes(selected.id) ? [selected] : [],
              missingYieldIds: [],
            });
          },
        });
        assert.strictEqual(resolve(context).selection.yield?.id, selected.id);
      })
  );

  it.effect("keeps the ranked tokens while only the amount changes", () =>
    Effect.gen(function* () {
      const { current, state } = yield* setup;
      const queries = queriesWith(balancesOf({ DAI: 20, USDC: 50 }));
      const initial = current(queries);
      const before = resolve(initial);
      const typed = resolve(
        current(
          queries,
          settle(initial),
          setAmount(state, resolve(initial).selection, "1.5")
        )
      );

      assert.deepStrictEqual(symbolsOf(before), ["USDC", "DAI", "ETH"]);
      assert.strictEqual(
        typed.resources.tokenOptions.items,
        before.resources.tokenOptions.items
      );
      assert.strictEqual(typed.form.stakeAmount, "1.5");
    })
  );

  it.effect("ranks the tokens again when the balances change", () =>
    Effect.gen(function* () {
      const { current } = yield* setup;
      const initial = settle(
        current(queriesWith(balancesOf({ DAI: 20, USDC: 50 })))
      );
      const moved = resolve(
        current(queriesWith(balancesOf({ DAI: 80, USDC: 50 })), initial)
      );

      assert.deepStrictEqual(symbolsOf(moved), ["DAI", "USDC", "ETH"]);
    })
  );

  it.effect(
    "keeps a default for its owner but starts the next wallet on its largest balance",
    () =>
      Effect.gen(function* () {
        const { current, state } = yield* setup;
        const previous = settle(current(shownUsdc(balancesOf({ USDC: 50 }))));
        const changed = current(
          shownUsdc(balancesOf({ DAI: 80, USDC: 50 })),
          previous
        );
        assert.strictEqual(
          resolve(changed).selection.token?.token.symbol,
          "USDC"
        );

        const wallet = walletShare(
          connectedWallet({
            address: "0x2222222222222222222222222222222222222222",
          })
        );
        const earnEntry = reconcileEarnEntry(state, wallet, {
          categoryGrouping: false,
          initParams: null,
        });
        const next = resolve({
          ...changed,
          queries: queriesWith(balancesOf({ DAI: 80, USDC: 50 })),
          reads: { ...changed.reads, wallet, earnEntry },
        });
        assert.strictEqual(next.selection.token?.token.symbol, "DAI");
      })
  );

  it.effect(
    "keeps the warm selection disabled with live balances during wallet resolution",
    () =>
      Effect.gen(function* () {
        const { current, state } = yield* setup;
        const initial = current(shownUsdc(balancesOf({ USDC: 50 })));
        const warm = current(
          shownUsdc(balancesOf({ USDC: 15, DAI: 80 })),
          settle(initial),
          setAmount(state, resolve(initial).selection, "1.5")
        );
        const view = resolve({
          ...warm,
          reads: { ...warm.reads, wallet: { ...walletShare(), ready: false } },
        });
        assert.isTrue(view.loading.wallet);
        assert.isFalse(view.can.selectToken);
        assert.strictEqual(view.selection.token?.token.symbol, "USDC");
        assert.strictEqual(view.selection.token?.amount?.toString(), "15");
        assert.strictEqual(view.form.stakeAmount, "1.5");
      })
  );

  it.effect(
    "keeps the shown yield if the wider directory fails after offers arrived first",
    () =>
      Effect.gen(function* () {
        const { current } = yield* setup;
        const token = { ...yieldApiYieldDtoFixture().token, ...usdc };
        const open = yieldApiYieldFixture({
          id: "ethereum-usdc-lending",
          token,
        });
        const closed = yieldApiYieldFixture({
          id: "ethereum-usdc-midas-mglobal-vault",
          status: { enter: false, exit: true },
          token,
        });
        const initial = {
          ...queriesWith(balancesOf({ USDC: 50 })),
          tokenCatalog: AsyncResult.success(catalogOf([open])),
          tokenYields: AsyncResult.success({
            items: [open],
            missingYieldIds: [],
          }),
        };
        const shown = settle(current(initial));
        const offers = {
          ...initial,
          tokenOffers: AsyncResult.success(catalogOf([closed])),
        };
        // The offers notified Earn while it still had the narrower directory.
        const waiting = settle(current(offers, shown));
        const loading = current(
          {
            ...offers,
            previousDirectory: initial.tokenYields,
            tokenYields: AsyncResult.initial(true),
          },
          waiting
        );
        assert.deepStrictEqual(
          selectionQueries(() => "Settled").previousDirectory.args(loading)
            ?.yieldIds,
          [open.id]
        );
        assert.strictEqual(resolve(loading).selection.yield?.id, open.id);
        const refreshed = {
          ...open,
          status: { ...open.status, exit: !open.status.exit },
        };
        const view = resolve(
          current(
            {
              ...offers,
              previousDirectory: AsyncResult.success({
                items: [refreshed],
                missingYieldIds: [],
              }),
              tokenYields: AsyncResult.fail(unreachable("earn-yield-catalog")),
            },
            settle(loading)
          )
        );
        assert.strictEqual(view.selection.yield?.id, open.id);
        assert.strictEqual(
          view.selection.yield?.status.exit,
          refreshed.status.exit
        );
        assert.isFalse(view.blockingFailure);
      })
  );
});
