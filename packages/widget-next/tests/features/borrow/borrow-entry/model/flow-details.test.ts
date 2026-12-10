import { describe, expect, it } from "@effect/vitest";

import { MarketId } from "../../../../../src/domain/borrow/ids.ts";
import { exactDecimal } from "../../../../../src/domain/finance/exact.ts";
import { borrowFlowDetailsOf } from "../../../../../src/features/borrow/borrow-entry/model/flow-details.ts";
import { makeBorrowIntegration } from "../../../../fixtures/borrow.ts";
import {
  borrowEntryFlowDetails,
  borrowEntryFlowMarket,
} from "../../../borrow-transaction-flow/fixtures.ts";

describe("Borrow Entry flow details", () => {
  it("follows the live catalog entry of the captured market", () => {
    const live = {
      ...borrowEntryFlowMarket,
      availableLiquidity: exactDecimal("1"),
    };

    const details = borrowFlowDetailsOf(borrowEntryFlowDetails, [live], null);

    expect(details.market.availableLiquidity.toString()).toBe("1");
  });

  it("keeps the captured market when the catalog no longer has it", () => {
    // Another market stays listed, so a first-market fallback would show.
    const otherMarket = {
      ...borrowEntryFlowMarket,
      id: MarketId.make("morpho-blue-borrow-base-weth-usdc-1"),
    };

    const details = borrowFlowDetailsOf(
      borrowEntryFlowDetails,
      [otherMarket],
      null
    );

    expect(details.market).toBe(borrowEntryFlowMarket);
    expect(details.collateralToken).toBe(
      borrowEntryFlowDetails.collateralToken
    );
  });

  it("keeps the captured collateral when the live market drops it", () => {
    const live = { ...borrowEntryFlowMarket, collateralTokens: [] };

    const details = borrowFlowDetailsOf(borrowEntryFlowDetails, [live], null);

    expect(details.market.collateralTokens).toEqual([]);
    expect(details.collateralToken).toBe(
      borrowEntryFlowDetails.collateralToken
    );
  });

  it("names the live market's integration once the catalog lists it", () => {
    const integration = {
      ...makeBorrowIntegration(),
      id: borrowEntryFlowMarket.integrationId,
    };

    const details = borrowFlowDetailsOf(borrowEntryFlowDetails, null, [
      integration,
    ]);

    expect(details.integration).toBe(integration);
  });
});
