import { describe, expect, it } from "@effect/vitest";
import { DateTime } from "effect";

import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import {
  getLockupPeriodFact,
  getNetworkFeeWarning,
  getRedelegationFacts,
  getSignaturesFact,
  getUnlockPeriodFact,
} from "../../../../src/features/yield-transaction-flow/model/review-facts.ts";
import { transactionsToSign } from "../../../../src/features/yield-transaction-flow/model/review.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  confidentialYieldFixture,
  yieldApiTransactionFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const { t } = standaloneTranslator();

const withPeriods = (
  yieldDto: EarnYieldWithProvider,
  periods: {
    readonly cooldownSeconds?: number;
    readonly lockupSeconds?: number;
  }
): EarnYieldWithProvider => ({
  ...yieldDto,
  mechanics: {
    ...yieldDto.mechanics,
    ...(periods.cooldownSeconds === undefined
      ? {}
      : { cooldownPeriod: { seconds: periods.cooldownSeconds } }),
    ...(periods.lockupSeconds === undefined
      ? {}
      : { lockupPeriod: { seconds: periods.lockupSeconds } }),
  },
});

describe("getUnlockPeriodFact", () => {
  const unlock = (yieldDto: EarnYieldWithProvider) =>
    getUnlockPeriodFact({
      now: DateTime.makeUnsafe("2026-10-19T12:00:00Z"),
      t,
      yieldDto,
    })?.value;

  it.each([
    [0, "No cooldown"],
    [6 * 3600, "6 hours"],
    [25 * 3600, "25 hours"],
    [7 * 86400, "7 days"],
  ] as const)(
    "shows the stated cooldown of %i seconds",
    (cooldownSeconds, expected) => {
      expect(
        unlock(withPeriods(yieldApiYieldFixture(), { cooldownSeconds }))
      ).toBe(expected);
    }
  );

  it("omits unpublished timing, closed withdrawals and static confidential estimates", () => {
    const timed = withPeriods(yieldApiYieldFixture(), {
      cooldownSeconds: 3600,
    });
    expect(unlock(yieldApiYieldFixture())).toBeUndefined();
    expect(
      unlock({ ...timed, status: { ...timed.status, exit: false } })
    ).toBeUndefined();
    expect(
      unlock(withPeriods(confidentialYieldFixture(), { cooldownSeconds: 3600 }))
    ).toBeUndefined();
  });

  it("uses the published redemption batch instead of a fixed cooldown", () => {
    const path = {
      cadence: "daily_cutoff",
      cutoffTime: "15:00",
      kind: "standard",
      status: "open",
      currentWindow: {
        opensAt: "2026-10-19T00:00:00Z",
        closesAt: "2026-10-19T16:00:00Z",
      },
    } as const;
    expect(
      unlock({
        ...withPeriods(confidentialYieldFixture(), { cooldownSeconds: 3600 }),
        investmentSchedule: {
          redemption: { paths: [path] },
          subscription: { paths: [path] },
          timezone: "UTC",
        },
      })
    ).toBe("Next batch in 4 hours");
  });
});

describe("getLockupPeriodFact", () => {
  it("does not round a 25-hour lockup down to one day", () => {
    expect(
      getLockupPeriodFact(
        withPeriods(yieldApiYieldFixture(), { lockupSeconds: 25 * 3600 }),
        t
      )?.value
    ).toBe("25 hours");
  });

  it("shows the yield's lockup", () => {
    expect(
      getLockupPeriodFact(
        withPeriods(yieldApiYieldFixture(), { lockupSeconds: 30 * 86400 }),
        t
      )
    ).toMatchObject({ label: "Lock-up period", value: "30 days" });
  });

  it("shows nothing without a lockup", () => {
    expect(getLockupPeriodFact(yieldApiYieldFixture(), t)).toBeNull();
  });
});

// The planned conversion of a confidential deposit joins these with Steps (20).
describe("transactionsToSign", () => {
  it("leaves out confirmed transactions", () => {
    const transactions = transactionsToSign({
      transactions: [
        yieldApiTransactionFixture({ status: "CONFIRMED", type: "APPROVAL" }),
        yieldApiTransactionFixture({ status: "CREATED", type: "APPROVAL" }),
        yieldApiTransactionFixture({ status: "CREATED", type: "STAKE" }),
      ],
    });

    expect(transactions).toEqual(["APPROVAL", "STAKE"]);
    expect(getSignaturesFact({ loading: false, t, transactions })).toEqual({
      caption: "Approval, Stake",
      label: "Wallet signatures",
      testId: "review-signatures",
      value: "2",
    });
  });

  it("shows no signatures fact once nothing is left to sign", () => {
    expect(
      getSignaturesFact({
        loading: false,
        t,
        transactions: transactionsToSign({
          transactions: [yieldApiTransactionFixture({ status: "CONFIRMED" })],
        }),
      })
    ).toBeNull();
  });
});

describe("getNetworkFeeWarning", () => {
  const warn = (
    feeUsd: string | null,
    valueUsd: string | null,
    subject: "amount" | "rewards" = "rewards"
  ) =>
    getNetworkFeeWarning({
      feeUsd: feeUsd === null ? null : exactDecimal(feeUsd),
      subject,
      t,
      valueUsd: valueUsd === null ? null : exactDecimal(valueUsd),
    });

  it("warns when the fee is higher than the rewards to claim", () => {
    expect(warn("0.52", "0.12")).toEqual({
      message: "The network fee is higher than the rewards you'd claim.",
      title: "High network fee",
    });
  });

  it("warns from half of the value", () => {
    expect(warn("0.5", "1")).toEqual({
      message: "The network fee is more than half the rewards you'd claim.",
      title: "High network fee",
    });
    expect(warn("2", "3", "amount")?.message).toBe(
      "The network fee is more than half the amount of this transaction."
    );
    expect(warn("3", "3", "amount")?.message).toBe(
      "The network fee is higher than the amount of this transaction."
    );
  });

  it("stays quiet below half of the value", () => {
    expect(warn("0.49", "1")).toBeNull();
  });

  it.each([
    ["the fee", null, "1"],
    ["the value", "0.5", null],
    ["a zero value", "0.5", "0"],
  ])("stays quiet without the USD of %s", (_, feeUsd, valueUsd) => {
    expect(warn(feeUsd, valueUsd)).toBeNull();
  });
});

describe("getRedelegationFacts", () => {
  it("names the validator a Redelegation leaves and the one it moves to", () => {
    expect(
      getRedelegationFacts({
        from: [{ name: "Chainflow", logo: "https://chainflow.png" }],
        t,
        to: [{ name: "Everstake" }],
      })
    ).toEqual([
      {
        label: "From validator",
        logo: {
          name: "Chainflow",
          shape: "square",
          src: "https://chainflow.png",
        },
        testId: "review-redelegate-from",
        value: "Chainflow",
      },
      {
        label: "To validator",
        logo: { name: "Everstake", shape: "square" },
        testId: "review-redelegate-to",
        value: "Everstake",
      },
    ]);
  });

  it("names nothing for an action that moves nowhere", () => {
    expect(
      getRedelegationFacts({ from: [{ name: "Chainflow" }], t, to: [] })
    ).toEqual([]);
  });
});
