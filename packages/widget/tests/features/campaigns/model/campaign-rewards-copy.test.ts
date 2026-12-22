import { DateTime, Schema } from "effect";
import { describe, expect, it } from "vitest";

import {
  type CampaignRewardsStage,
  WalletCampaignRewards,
} from "../../../../src/domain/earn/campaign-rewards.ts";
import { YieldCampaign } from "../../../../src/domain/earn/campaign.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { getCampaignRewardsSectionModel } from "../../../../src/features/campaigns/model/campaign-rewards-copy.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  yieldApiCampaignDtoFixture,
  yieldApiCampaignRewardsDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const { t } = standaloneTranslator("en");
const yieldToken = yieldApiYieldFixture().token;

/** The section's notices for a wallet whose rewards count `qualifying`. */
const noticesOf = ({
  status = "below_threshold",
  minimum,
  qualifying,
  incentivized = "0",
  live = "0",
  stage = "earning",
}: {
  readonly status?: "below_threshold" | "qualified" | "not_eligible";
  readonly minimum: string;
  readonly qualifying: string;
  readonly incentivized?: string;
  /** What the position holds now. */
  readonly live?: string;
  readonly stage?: CampaignRewardsStage;
}) =>
  getCampaignRewardsSectionModel(
    {
      _tag: "Ready",
      campaign: Schema.decodeUnknownSync(YieldCampaign)(
        yieldApiCampaignDtoFixture({
          qualificationConfig: { type: "min_token_amount", threshold: minimum },
        })
      ),
      rewards: Schema.decodeUnknownSync(WalletCampaignRewards)(
        yieldApiCampaignRewardsDtoFixture({
          qualification: {
            status,
            qualifyingBalance: qualifying,
            incentivizedBalance: incentivized,
          },
        })
      ),
      liveBalance: exactDecimal(live),
      stage,
      stale: false,
      timeZone: DateTime.zoneMakeNamedUnsafe("UTC"),
    },
    yieldToken,
    t,
    "en"
  ).notices;

describe("a position's campaign notices", () => {
  it.each([
    {
      minimum: "10",
      qualifying: "8.76544321",
      shortfall: "1.2346",
      least: "10",
    },
    {
      minimum: "1010000",
      qualifying: "1",
      shortfall: "1.01M",
      least: "1.01M",
    },
  ])(
    "never understates what more reaches a minimum of $minimum",
    ({ minimum, qualifying, shortfall, least }) => {
      expect(noticesOf({ minimum, qualifying })).toEqual([
        expect.objectContaining({
          id: "below-minimum",
          text: `Deposit ${shortfall} ${yieldToken.symbol} more to start earning. Campaign rewards need at least ${least} ${yieldToken.symbol} in this position.`,
        }),
      ]);
    }
  );

  it("asks for no further deposit once the position holds the minimum", () => {
    expect(noticesOf({ minimum: "10", qualifying: "6.5", live: "10" })).toEqual(
      [
        expect.objectContaining({
          id: "deposit-pending",
          text: expect.not.stringMatching(/^Deposit/),
        }),
      ]
    );
  });

  it("names no amount for an empty position in a campaign without a minimum", () => {
    expect(noticesOf({ minimum: "0", qualifying: "0" })).toEqual([
      expect.objectContaining({
        id: "nothing-held",
        text: expect.not.stringMatching(/\d|minimum/),
      }),
    ]);
  });

  it.each([
    { stage: "earning", below: ["below-minimum"], over: ["over-cap"] },
    { stage: "paused", below: ["paused"], over: ["paused"] },
    {
      stage: "final_payout_pending",
      below: ["final-payout"],
      over: ["final-payout"],
    },
    { stage: "paid_out", below: ["paid-out"], over: ["paid-out"] },
  ] as const)(
    "says what a deposit earns only while the campaign does: $stage",
    ({ stage, below, over }) => {
      const ids = (options: Parameters<typeof noticesOf>[0]) =>
        noticesOf({ ...options, stage }).map(({ id }) => id);

      expect(ids({ minimum: "10", qualifying: "2" })).toEqual(below);
      expect(
        ids({
          status: "qualified",
          minimum: "10",
          qualifying: "82000",
          incentivized: "50000",
        })
      ).toEqual(over);
    }
  );

  it("keeps telling an excluded wallet so after the campaign ends", () => {
    expect(
      noticesOf({
        status: "not_eligible",
        minimum: "10",
        qualifying: "2",
        stage: "paid_out",
      }).map(({ id }) => id)
    ).toEqual(["not-eligible", "paid-out"]);
  });
});
