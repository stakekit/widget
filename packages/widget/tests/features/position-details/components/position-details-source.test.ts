import { DateTime, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { WalletCampaignRewards } from "../../../../src/domain/earn/campaign-rewards.ts";
import { YieldCampaign } from "../../../../src/domain/earn/campaign.ts";
import { positionDetailsSources } from "../../../../src/features/position-details/components/position-details-source.ts";
import {
  yieldApiCampaignDtoFixture,
  yieldApiCampaignRewardsDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import {
  earnPosition,
  positionYield,
} from "../../portfolio/components/positions-fixtures.ts";

const component = (
  yieldSource: "campaign_incentive" | "staking",
  rate: number
) => ({
  rate,
  rateType: "APY" as const,
  token: positionYield.token,
  yieldSource,
});
const campaignYield = yieldApiYieldFixture({
  id: positionYield.id,
  rewardRate: {
    components: [
      component("staking", 0.05),
      component("campaign_incentive", 0.03),
    ],
    rateType: "APY",
    total: 0.08,
  },
});
/** Without a per-wallet cap, so every wallet that earns it earns the same. */
const live = Schema.decodeUnknownSync(YieldCampaign)(
  yieldApiCampaignDtoFixture({
    id: "live",
    qualificationConfig: null,
    yieldId: campaignYield.id,
  })
);

/** The position while `live` runs, the wallet holding these rewards. */
const sourcesWith = (
  ...rewards: ReadonlyArray<Readonly<Record<string, unknown>>>
) =>
  positionDetailsSources({
    now: DateTime.makeUnsafe("2026-12-14T00:00:00.000Z"),
    props: { balanceId: "default", integrationId: campaignYield.id },
    queries: {
      campaignRewards: AsyncResult.success({
        items: rewards.map((overrides) =>
          Schema.decodeUnknownSync(WalletCampaignRewards)(
            yieldApiCampaignRewardsDtoFixture({
              qualification: {
                incentivizedBalance: "0",
                qualifyingBalance: "2",
                status: "below_threshold",
              },
              yieldId: campaignYield.id,
              ...overrides,
            })
          )
        ),
      }),
      campaigns: AsyncResult.success([live]),
      cancels: AsyncResult.initial(),
      handles: AsyncResult.success(new Map()),
      opportunity: AsyncResult.success(campaignYield),
      positions: AsyncResult.success(walletPositions([earnPosition()])),
      prices: AsyncResult.initial(true),
      providers: AsyncResult.success(new Map()),
      rewardsSummary: AsyncResult.initial(true),
    },
  });

describe("Position details sources", () => {
  it("splits the live campaign's rate whatever the wallet's standing in an ended one", () => {
    expect(
      sourcesWith({ campaignId: "earlier", status: "ended" }).rate?.composition
        ?.campaign
    ).toBeTruthy();
  });

  it("leaves out the campaign the wallet holds too little for", () => {
    expect(sourcesWith({ campaignId: "live" }).rate?.composition).toBeNull();
  });
});
