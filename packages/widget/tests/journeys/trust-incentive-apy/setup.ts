import { Schema } from "effect";
import { HttpResponse, http } from "msw";
import { avalanche } from "viem/chains";
import { vitest } from "vitest";

import type { YieldRewardRate } from "../../../src/domain/earn/reward-rate.ts";
import type { EarnYield } from "../../../src/domain/earn/yield-schema.ts";
import { exactDecimal } from "../../../src/domain/finance/exact.ts";
import { Token } from "../../../src/domain/token/token.ts";
import {
  encodeYieldRewardRateFixture,
  yieldApiCampaignDtoFixture,
  yieldApiYieldDtoFixture,
  yieldBalanceFixture,
  yieldRewardRateFixture,
} from "../../fixtures/index.ts";
import type { TokenDto as LegacyTokenDto } from "../../generated/legacy-api-types.ts";
import { legacyApiRoute, yieldApiRoute } from "../../mocks/api-routes.ts";
import { projectCampaignsHandler } from "../../mocks/campaigns.ts";
import { mockDelay } from "../../mocks/delay.ts";
import { mockWalletListFactory } from "../support/mock-connector.ts";
import type { TestWorker } from "../support/test-extend.ts";
import { waitForMs } from "../support/wait.ts";

type YieldApiYieldDto = typeof EarnYield.Encoded;

const setUrl = ({
  accountId,
  balanceId,
  yieldId,
}: {
  accountId?: string;
  balanceId?: string;
  yieldId?: string;
}) => {
  const searchParams = new URLSearchParams();

  if (accountId) {
    searchParams.set("accountId", accountId);
  }

  if (balanceId) {
    searchParams.set("balanceId", balanceId);
  }

  if (yieldId) {
    searchParams.set("yieldId", yieldId);
  }

  const url = new URL(window.location.href);
  url.search = searchParams.toString();
  window.history.pushState({}, "", url);
};

export const setup = async (
  worker: TestWorker,
  {
    cappedCampaign = false,
    claimableRewards = false,
    editableAmounts = false,
    personalizedRewardRate: providedPersonalizedRewardRate,
    useRewardRateWithoutCampaign,
  }: {
    /**
     * Runs a campaign with a per-wallet cap on the yield, so the balance's
     * campaign part is the wallet's own.
     */
    cappedCampaign?: boolean;
    claimableRewards?: boolean;
    /** Gives enter and exit an `amount` argument, so the user types it. */
    editableAmounts?: boolean;
    personalizedRewardRate?: YieldRewardRate;
    useRewardRateWithoutCampaign?: boolean;
  } = {}
) => {
  const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";

  const token: LegacyTokenDto = {
    name: "USDA",
    symbol: "USDA",
    decimals: 18,
    network: "avalanche-c",
    coinGeckoId: "angle-usd",
    logoURI: "https://assets.stakek.it/tokens/usda.svg",
  };

  const rewardToken = Schema.decodeSync(Token)({
    name: "United Stables",
    symbol: "U",
    decimals: 18,
    network: token.network,
    address: "0x58D97B57BB95320F9a05dC918Aef65434969c2B2",
    logoURI: "https://assets.stakek.it/tokens/usda.svg",
  });

  const morphoToken = Schema.decodeSync(Token)({
    name: "Morpho Token",
    symbol: "MORPHO",
    decimals: 18,
    network: token.network,
    address: "0x58D97B57BB95320F9a05dC918Aef65434969c2B3",
    logoURI: "https://assets.stakek.it/tokens/usda.svg",
  });

  const discoveryRewardRate: YieldRewardRate = yieldRewardRateFixture({
    total: exactDecimal("0.045507546653006034"),
    rateType: "APY",
    components: [
      {
        rate: exactDecimal("0.0028386677110199426"),
        rateType: "APR",
        token: morphoToken,
        yieldSource: "protocol_incentive",
      },
      {
        rate: exactDecimal("0.002"),
        rateType: "APR",
        token: rewardToken,
        yieldSource: "campaign_incentive",
      },
      {
        rate: exactDecimal("0.042668878941986094"),
        rateType: "APY",
        token: rewardToken,
        yieldSource: "vault",
      },
    ],
  });

  const defaultPersonalizedRewardRate: YieldRewardRate = yieldRewardRateFixture(
    {
      total: exactDecimal("0.04530754665300604"),
      rateType: "APY",
      components: [
        {
          rate: exactDecimal("0.0028386677110199426"),
          rateType: "APR",
          token: morphoToken,
          yieldSource: "protocol_incentive",
        },
        {
          rate: exactDecimal("0.0018"),
          rateType: "APR",
          token: rewardToken,
          yieldSource: "campaign_incentive",
        },
        {
          rate: exactDecimal("0.042668878941986094"),
          rateType: "APY",
          token: rewardToken,
          yieldSource: "vault",
        },
      ],
    }
  );

  const personalizedRewardRateWithoutCampaign: YieldRewardRate =
    yieldRewardRateFixture({
      total: exactDecimal("0.04530754665300604"),
      rateType: "APY",
      components: [
        {
          rate: exactDecimal("0.0028386677110199426"),
          rateType: "APR",
          token: morphoToken,
          yieldSource: "protocol_incentive",
        },
        {
          rate: exactDecimal("0.042668878941986094"),
          rateType: "APY",
          token: rewardToken,
          yieldSource: "vault",
        },
      ],
    });

  const personalizedRewardRate =
    providedPersonalizedRewardRate ??
    (useRewardRateWithoutCampaign
      ? personalizedRewardRateWithoutCampaign
      : defaultPersonalizedRewardRate);

  const yieldId =
    "avalanche-c-usda-trust-0xbeefa1abfebe621df50ceaef9f54fdb73648c92c-vault";

  const rawYieldBase = yieldApiYieldDtoFixture();

  const rawYield: YieldApiYieldDto = {
    ...rawYieldBase,
    id: yieldId,
    token,
    tokens: [token],
    inputTokens: [token],
    outputToken: {
      ...token,
      symbol: "steakUSDA",
      name: "Steakhouse USDA",
    },
    network: token.network,
    providerId: "trust",
    rewardRate: encodeYieldRewardRateFixture(discoveryRewardRate),
    metadata: {
      ...rawYieldBase.metadata,
      name: "Trust USDA Earn",
      description: "Trust campaign vault",
      logoURI: "https://assets.stakek.it/app/composition/providers/benqi.svg",
    },
    mechanics: {
      ...rawYieldBase.mechanics,
      type: "vault",
      gasFeeToken: token,
      rewardClaiming: "auto",
      rewardSchedule: "day",
      requiresValidatorSelection: false,
      ...(editableAmounts
        ? {
            arguments: {
              enter: {
                fields: [{ name: "amount", required: true, type: "string" }],
              },
              exit: {
                fields: [{ name: "amount", required: true, type: "string" }],
              },
            },
          }
        : {}),
    },
    status: {
      enter: true,
      exit: true,
    },
  };

  const activeBalance = yieldBalanceFixture({
    address: account,
    type: "active",
    amount: "1000251.8279906842",
    amountRaw: "1000251827990684200000000",
    amountUsd: "1000355.009527",
    token,
    pendingActions: [],
  });

  const balances = [activeBalance];
  if (claimableRewards) {
    balances.push(
      yieldBalanceFixture({
        address: account,
        type: "claimable",
        amount: "1",
        amountRaw: "1000000000000000000",
        token,
        pendingActions: [
          { intent: "manage", type: "CLAIM_REWARDS", passthrough: "claim" },
        ],
      })
    );
  }

  worker.use(
    http.get(yieldApiRoute("/v1/networks"), async () => {
      await mockDelay();
      return HttpResponse.json([{ id: token.network }]);
    }),
    http.get(legacyApiRoute("/v1/tokens"), async () => {
      await mockDelay();
      return HttpResponse.json([
        {
          token,
          availableYields: [yieldId],
        },
      ]);
    }),
    http.get(
      legacyApiRoute("/v2/networks/:network/addresses/:address/tokens"),
      async () => {
        await mockDelay();
        return HttpResponse.json([
          {
            token,
            amount: "1000251.8279906842",
            availableYields: [yieldId],
          },
        ]);
      }
    ),
    http.post(legacyApiRoute("/v1/tokens/balances"), async () => {
      await mockDelay();
      return HttpResponse.json([
        {
          token,
          amount: "1000251.8279906842",
          availableYields: [yieldId],
        },
      ]);
    }),
    http.post(legacyApiRoute("/v1/tokens/prices"), async () => {
      await mockDelay();
      return HttpResponse.json({
        "avalanche-c-undefined": {
          price: 1,
          price_24_h: 0,
        },
      });
    }),
    http.get(yieldApiRoute("/v1/yields"), async () => {
      await mockDelay();

      return HttpResponse.json({
        items: [rawYield],
        total: 1,
        offset: 0,
        limit: 1,
      });
    }),
    http.get(yieldApiRoute(`/v1/yields/${yieldId}`), async () => {
      await mockDelay();
      return HttpResponse.json(rawYield);
    }),
    http.get(yieldApiRoute("/v1/yields/:yieldId/validators"), async () => {
      await mockDelay();
      return HttpResponse.json({
        items: [],
        total: 0,
        offset: 0,
        limit: 20,
      });
    }),
    http.post(yieldApiRoute("/v1/yields/balances"), async () => {
      await mockDelay();
      return HttpResponse.json({
        items: [
          {
            yieldId,
            balances,
            rewardRate: encodeYieldRewardRateFixture(personalizedRewardRate),
          },
        ],
        errors: [],
      });
    })
  );
  if (cappedCampaign) {
    worker.use(
      projectCampaignsHandler([
        yieldApiCampaignDtoFixture({
          yieldId,
          startTime: "2026-01-01T00:00:00.000Z",
          endTime: "2030-01-01T00:00:00.000Z",
          qualificationConfig: {
            type: "min_token_amount",
            threshold: "10",
            maxIncentivizedTvlToken: "50000",
          },
        }),
      ])
    );
  }

  const requestFn = vitest.fn(async ({ method }: { method: string }) => {
    await waitForMs(100);

    switch (method) {
      case "eth_chainId":
        return avalanche.id;
      case "eth_requestAccounts":
        return [account];
      default:
        throw new Error("unhandled method");
    }
  });

  const customConnectors = mockWalletListFactory({
    accounts: [account],
    requestFn,
  });

  return {
    account,
    customConnectors,
    setUrl,
    yieldId,
    discoveryRewardRate,
    personalizedRewardRate,
  };
};
