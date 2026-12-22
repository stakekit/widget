/**
 * Earn while its reads load again: a failed refetch keeps what it showed,
 * and a revalidating read keeps the selection loaded.
 */
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { earnYieldSelection } from "../../../../src/features/earn/model/earn-page.ts";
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
