import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import { getPositionRate } from "../../../../src/domain/earn/position-rate.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { getYieldImpactRows } from "../../../../src/features/yield-summary/model/yield-impact.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  confidentialYieldFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
  yieldRewardRateFixture,
} from "../../../fixtures/index.ts";

const yieldDto = yieldApiYieldFixture({
  rewardRate: { rateType: "APY", total: 0.05 },
});
const token = yieldDto.token;
const balance = (overrides: Partial<typeof EarnBalance.Encoded>) =>
  Schema.decodeSync(EarnBalance)(yieldBalanceFixture({ token, ...overrides }));
const rate = getPositionRate({
  balanceRewardRate: null,
  validators: null,
  canEarnCampaign: () => false,
  getShownCampaign: () => null,
  yieldRewardRate: yieldDto.rewardRate,
});
const input = {
  action: {
    kind: "earn",
    balanceRate: null,
    campaign: false,
    addedYearly: exactDecimal("0.015"),
  },
  amount: exactDecimal("0.3"),
  balances: [balance({ amount: "0.1" }), balance({ amount: "0.2" })],
  token,
  translator: standaloneTranslator("en"),
  yieldDto,
} as const;
const values = (changes: Partial<Parameters<typeof getYieldImpactRows>[0]>) =>
  getYieldImpactRows({ ...input, ...changes }).map(({ value }) => value);

describe("Yield impact", () => {
  it("adds active principal once, not the wallet, pending funds or rewards", () => {
    expect(
      values({
        balances: [
          ...input.balances,
          balance({ type: "entering", amount: "1" }),
          balance({ type: "exiting", amount: "2" }),
          balance({ type: "claimable", amount: "3" }),
          balance({ type: "withdrawable", amount: "4" }),
        ],
      })
    ).toEqual(["0.3 → 0.6 ETH", "0.015 → 0.030 ETH"]);
    expect(values({ balances: [] })).toEqual(["0 → 0.3 ETH"]);
  });

  it("uses the existing wallet rate plus just the additional Earn estimate", () => {
    const action = {
      ...input.action,
      balanceRate: yieldRewardRateFixture({ total: 0.04 }),
    };
    expect(values({ action })).toEqual(["0.3 → 0.6 ETH", "0.012 → 0.027 ETH"]);
    expect(values({ action, amount: null })).toEqual(["—", "—"]);
    expect(values({ action: { ...action, campaign: true } })).toEqual([
      "0.3 → 0.6 ETH",
    ]);
    expect(values({ action: { ...action, addedYearly: null } })).toEqual([
      "0.3 → 0.6 ETH",
    ]);
    expect(
      values({
        action: {
          ...action,
          balanceRate: yieldRewardRateFixture({ total: 0 }),
        },
      })
    ).toEqual(["0.3 → 0.6 ETH"]);
    expect(
      values({ action, balances: [balance({ isEarning: false })] })
    ).toEqual(["1.0 → 1.3 ETH"]);
  });

  it("projects full and partial exits in the same units, never a negative balance", () => {
    const action = { kind: "exit", campaign: false, rate } as const;
    expect(values({ action })).toEqual(["0.3 → 0 ETH", "0.015 → 0 ETH"]);
    expect(values({ action, amount: exactDecimal("0.1") })).toEqual([
      "0.3 → 0.2 ETH",
      "0.015 → 0.010 ETH",
    ]);
    expect(values({ action, amount: exactDecimal("0.4") })).toEqual(["—", "—"]);
  });

  it("uses the incremental estimate without extrapolating a campaign or a non-earning stake", () => {
    const action = {
      kind: "enter",
      campaign: false,
      rate,
      addedYearly: exactDecimal("0.012"),
    } as const;
    expect(values({ action })).toEqual(["0.3 → 0.6 ETH", "0.015 → 0.027 ETH"]);
    expect(values({ action: { ...action, campaign: true } })).toEqual([
      "0.3 → 0.6 ETH",
      "0.012 ETH",
    ]);
    expect(values({ action: { kind: "exit", campaign: true, rate } })).toEqual([
      "0.3 → 0 ETH",
    ]);
    expect(
      values({ action, balances: [balance({ isEarning: false })] })
    ).toEqual(["1.0 → 1.3 ETH"]);
    expect(
      values({ action: { ...action, rate: { ...rate, earning: false } } })
    ).toEqual(["0.3 → 0.6 ETH"]);
  });

  it("does not convert alternative inputs or combine contracts that share a symbol", () => {
    const other = balance({
      token: {
        ...token,
        address: "0x1234567890123456789012345678901234567890",
      },
    });
    expect(values({ token: other.token, balances: [] })).toEqual([]);
    expect(values({ balances: [...input.balances, other] })).toEqual([]);
    expect(
      values({
        yieldDto: {
          ...yieldDto,
          mechanics: {
            ...yieldDto.mechanics,
            fee: { deposit: exactDecimal("0.01") },
          },
        },
      })
    ).toEqual([]);
  });

  it("does not project encrypted, partially hidden or revealed private balances", () => {
    const vault = confidentialYieldFixture();
    expect(
      values({ yieldDto: vault, token: vault.token, balances: [] })
    ).toEqual([]);
    expect(
      values({
        balances: [
          ...input.balances,
          balance({ isEncrypted: true, amount: "0" }),
        ],
      })
    ).toEqual([]);
    expect(
      values({
        action: { kind: "exit", campaign: false, rate },
        yieldDto: vault,
      })
    ).toEqual([]);
  });
});
