import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { YieldCampaign } from "../../../src/domain/earn/campaign.ts";
import {
  getPositionRate,
  type PositionRateSources,
} from "../../../src/domain/earn/position-rate.ts";
import type { YieldRewardRate } from "../../../src/domain/earn/reward-rate.ts";
import {
  yieldApiCampaignDtoFixture,
  yieldApiYieldFixture,
  yieldRewardRateFixture,
} from "../../fixtures/index.ts";

const token = yieldApiYieldFixture().token;

/** A vault rate of 5.8% APY, with a campaign part when given. */
const vaultRate = (campaign: number | null): YieldRewardRate =>
  yieldRewardRateFixture({
    total: 0.058 + (campaign ?? 0),
    components: [
      { rate: 0.058, rateType: "APY", token, yieldSource: "vault" },
      ...(campaign === null
        ? []
        : [
            {
              rate: campaign,
              rateType: "APR",
              token,
              yieldSource: "campaign_incentive" as const,
            },
          ]),
    ],
  });

/** A shown campaign with a per-wallet cap of 50,000. */
const cappedCampaign = Schema.decodeUnknownSync(YieldCampaign)(
  yieldApiCampaignDtoFixture()
);

const shown = (
  input: Partial<PositionRateSources> & {
    readonly canEarnCampaign?: () => boolean;
  }
) => {
  const rate = getPositionRate({
    balanceRewardRate: vaultRate(0.03),
    getShownCampaign: () => cappedCampaign,
    canEarnCampaign: () => true,
    validators: null,
    yieldRewardRate: vaultRate(0.042),
    ...input,
  });
  return {
    headline: [rate.headline.rate.toNumber(), rate.headline.rateType],
    personalized: rate.personalized,
    composition: rate.composition
      ? {
          native: rate.composition.native.rate.toNumber(),
          campaign: rate.composition.campaign?.rate.toNumber() ?? null,
          total: rate.composition.total.rate.toNumber(),
        }
      : null,
  };
};

describe("getPositionRate", () => {
  it("leads with the wallet's own rate, and splits it, under the shown campaign's per-wallet cap", () => {
    expect(shown({})).toEqual({
      headline: [0.088, "APY"],
      personalized: true,
      composition: { native: 0.058, campaign: 0.03, total: 0.088 },
    });
  });

  it("leads with the balance rate, not as the wallet's own, without a per-wallet cap or a shown campaign", () => {
    const uncapped = Schema.decodeUnknownSync(YieldCampaign)(
      yieldApiCampaignDtoFixture({
        qualificationConfig: { type: "min_token_amount", threshold: "10" },
      })
    );
    const balanceRate = {
      headline: [0.088, "APY"],
      personalized: false,
      composition: { native: 0.058, campaign: 0.03, total: 0.088 },
    };

    expect(shown({ getShownCampaign: () => uncapped })).toEqual(balanceRate);
    expect(shown({ getShownCampaign: () => null })).toEqual(balanceRate);
  });

  it("uses the yield's rate, campaign part included, without a balance rate", () => {
    expect(shown({ balanceRewardRate: null })).toEqual({
      headline: [0.1, "APY"],
      personalized: false,
      composition: { native: 0.058, campaign: 0.042, total: 0.1 },
    });
  });

  it("leaves the yield's campaign part out of Details for a wallet that can't earn it, without a balance rate", () => {
    expect(
      shown({ balanceRewardRate: null, canEarnCampaign: () => false })
    ).toEqual({
      headline: [0.1, "APY"],
      personalized: false,
      composition: null,
    });
  });

  it("leads with the balance rate, which leaves out a campaign the wallet doesn't earn, such as below its minimum", () => {
    expect(shown({ balanceRewardRate: vaultRate(null) })).toEqual({
      headline: [0.058, "APY"],
      personalized: false,
      composition: null,
    });
  });

  it("leads with the mean of the validators' rates, in the first one's rate type, which Details doesn't split", () => {
    expect(
      shown({
        balanceRewardRate: vaultRate(null),
        validators: [
          {
            rewardRate: yieldRewardRateFixture({
              total: 0.04,
              rateType: "APR",
            }),
          },
          {},
          {
            rewardRate: yieldRewardRateFixture({
              total: 0.06,
              rateType: "APY",
            }),
          },
        ],
      })
    ).toEqual({
      headline: [0.05, "APR"],
      personalized: false,
      composition: null,
    });
  });

  it("counts a Non-earning Validator as earning nothing in the validators' mean", () => {
    const rate = getPositionRate({
      balanceRewardRate: vaultRate(null),
      getShownCampaign: () => null,
      canEarnCampaign: () => true,
      validators: [
        {
          rewardRate: yieldRewardRateFixture({ total: 0.08, rateType: "APR" }),
          status: "active",
        },
        {
          rewardRate: yieldRewardRateFixture({ total: 0.14, rateType: "APR" }),
          status: "jailed",
        },
      ],
      yieldRewardRate: vaultRate(0.042),
    });

    expect(rate.headline.rate.toNumber()).toBe(0.04);
    expect(rate.earning).toBe(true);
  });

  it("is not earning when every validator is a Non-earning Validator", () => {
    const rate = getPositionRate({
      balanceRewardRate: vaultRate(null),
      getShownCampaign: () => null,
      canEarnCampaign: () => true,
      validators: [
        {
          rewardRate: yieldRewardRateFixture({ total: 0.14, rateType: "APR" }),
          status: "jailed",
        },
        { status: "inactive" },
      ],
      yieldRewardRate: vaultRate(0.042),
    });

    expect(rate.headline).toEqual({ rate: expect.anything(), rateType: "APR" });
    expect(rate.headline.rate.toNumber()).toBe(0);
    expect(rate.earning).toBe(false);
  });

  it("earns nothing, even with a rate of its own, staked only with Non-earning Validators", () => {
    const rate = getPositionRate({
      balanceRewardRate: vaultRate(0.03),
      getShownCampaign: () => cappedCampaign,
      canEarnCampaign: () => true,
      validators: [{ status: "jailed" }],
      yieldRewardRate: vaultRate(0.042),
    });

    expect(rate.headline.rate.toNumber()).toBe(0);
    expect(rate.earning).toBe(false);
  });

  it("gives the validators' mean the rate type of a validator that has one", () => {
    const rate = getPositionRate({
      balanceRewardRate: null,
      getShownCampaign: () => null,
      canEarnCampaign: () => true,
      validators: [
        { status: "jailed" },
        {
          rewardRate: yieldRewardRateFixture({ total: 0.05, rateType: "APR" }),
          status: "active",
        },
      ],
      yieldRewardRate: vaultRate(null),
    });

    expect([rate.headline.rate.toNumber(), rate.headline.rateType]).toEqual([
      0.025,
      "APR",
    ]);
  });
});
