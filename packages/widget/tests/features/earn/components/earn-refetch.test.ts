/**
 * Earn while its reads load again: a failed refetch keeps what it showed,
 * and a revalidating read keeps the selection loaded.
 */
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { tokenString } from "../../../../src/domain/token/token.ts";
import { earnYieldSelection } from "../../../../src/features/earn/model/earn-page.ts";
import {
  selectToken,
  selectYield,
  setAmount,
} from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import type { EarnSelection } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import {
  type BalanceInput,
  catalogOf,
  earnReads,
  shownEntry,
} from "../../../support/earn-reads.ts";
import { unreachable } from "../../../support/queries.ts";
import { connectedWallet } from "../../../support/wallet.ts";

const stake = yieldApiYieldFixture();
const fiveEth: ReadonlyArray<BalanceInput> = [
  { token: stake.token, amount: "5" },
];
const catalog = catalogOf([stake]);

describe("Earn after a failed refetch", () => {
  it("keeps the balance-enriched token options when the balances fail to refetch", () => {
    const earn = earnReads();
    earn.resolve({ catalog, yields: [stake], balances: fiveEth });

    const { view } = earn.resolve({
      catalog,
      yields: [stake],
      balances: AsyncResult.failWithPrevious(
        unreachable("token-balances-scan"),
        { previous: Option.some(AsyncResult.success(fiveEth)) }
      ),
    });

    expect(view.blockingFailure).toBe(false);
    expect(
      view.resources.tokenOptions.items.map(({ amount, source, token }) => ({
        amount: amount?.toFixed(),
        source,
        symbol: token.symbol,
      }))
    ).toEqual([{ amount: "5", source: "balance", symbol: "ETH" }]);
  });
});

describe("Earn background refetch", () => {
  it("waits on a new network's catalog while it still holds the last network's", () => {
    const earn = earnReads();
    earn.resolve({ catalog, yields: [stake], balances: fiveEth });

    const wallet = { ...connectedWallet(), network: "polygon" } as const;
    earn.connect(wallet);
    // The first view still reads what the last network's queries answered.
    const [view] = earn.resolve({ catalog, yields: [stake] }).views;

    expect(view?.selection.token?.token.network).toBe("ethereum");
    expect(shownEntry(view!, { wallet }).cta).toEqual({
      _tag: "Submit",
      blocker: null,
      disabled: true,
      loading: true,
    });
  });

  describe("on a token chosen after another", () => {
    const own = yieldApiYieldFixture({
      id: "ethereum-usdc-own-staking",
      token: { ...stake.token, address: "0xusdc", symbol: "USDC" },
    });
    const usdc = own.token;
    const shared = yieldApiYieldFixture({
      id: "ethereum-eth-shared-staking",
      inputTokens: [stake.token, usdc],
    });
    const api = {
      catalog: [
        { token: stake.token, availableYields: [shared.id] },
        { token: usdc, availableYields: [own.id, shared.id] },
      ],
      yields: [own, shared],
      balances: [
        { token: stake.token, amount: "5" },
        { token: usdc, amount: "5" },
      ],
    };
    /** USDC chosen, with an amount typed over the last token's yields. */
    const chooseUsdc = (over: EarnSelection | null = null) => {
      const earn = earnReads();
      earn.resolve(api);
      earn.change((entry, shown) => {
        const chosen = selectToken(entry, shown, tokenString(usdc));
        return over ? setAmount(chosen, over, "2") : chosen;
      });
      return earn.resolve(api);
    };

    it("waits for its own yields while it holds the last token's", () => {
      const { view, views } = chooseUsdc();

      expect(views[0]?.selection.yield?.id).toBe(shared.id);
      expect(views[0]?.loading.yields).toBe(false);
      expect(shownEntry(views[0]!).cta).toMatchObject({ loading: true });
      expect(view.selection.yield?.id).toBe(own.id);
      expect(shownEntry(view).cta).toMatchObject({ loading: false });
    });

    it("keeps an amount typed meanwhile for its own yields", () => {
      const held = chooseUsdc().views[0]!.selection;
      expect(held.yield?.id).toBe(shared.id);

      const { view, views } = chooseUsdc(held);

      expect(shownEntry(views[0]!).cta).toMatchObject({ loading: true });
      expect(view.form.stakeAmount).toBe("2");
      expect(view.selection.yield?.id).toBe(own.id);
    });
  });

  for (const chosen of [true, false]) {
    it(`goes on with a ${chosen ? "chosen" : "default"} yield as the catalog adds another`, () => {
      const added = yieldApiYieldFixture({ id: "ethereum-eth-added-staking" });
      const earn = earnReads();
      const { view: first } = earn.resolve({
        catalog,
        yields: [stake],
        balances: fiveEth,
      });
      if (chosen) {
        earn.change((entry) => selectYield(entry, first.selection, stake.id));
        // The page mounts again, so only the choice tells the yield is settled.
        earn.remount();
      }
      const { views } = earn.resolve({
        catalog: catalogOf([stake, added]),
        yields: [stake, added],
        balances: fiveEth,
      });

      expect(views[0]?.selection.yield?.id).toBe(stake.id);
      for (const view of views) {
        expect(shownEntry(view).cta).toMatchObject({ loading: false });
      }
    });
  }

  it("keeps the yield selection and its list loaded while the yields revalidate", () => {
    const { view } = earnReads().resolve({
      catalog,
      yields: AsyncResult.success([stake], { waiting: true }),
      balances: fiveEth,
    });

    expect(view.selection.yield?.id).toBe(stake.id);
    expect(view.loading.yields).toBe(false);
    expect(
      earnYieldSelection({
        campaignYieldIds: new Set(),
        categoryGrouping: false,
        search: "",
        sort: "recommended",
        view,
      }).isLoading
    ).toBe(false);
  });
});
