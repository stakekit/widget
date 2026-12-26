import BigNumber from "bignumber.js";
import { describe, expect, it } from "vitest";

import { deriveBorrowPositions } from "../../../src/domain/borrow/borrow-positions.ts";
import { decodeTokenId } from "../../../src/domain/borrow/ids.ts";
import type { RiskGateVerdict } from "../../../src/domain/borrow/risk-gate.ts";
import {
  type BorrowAccountSnapshotDto,
  type BorrowMarketDto,
  makeBorrowAccountSnapshot,
  makeBorrowCollateralTokenDto,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
} from "../../fixtures/borrow.ts";

const allow = { _tag: "Allow" } as const;
const warn = { _tag: "Warn", warnings: ["RiskCapacityExceeded"] } as const;
const blockLtv = { _tag: "Block", reason: "ltv" } as const;
const blockHealthFactor = { _tag: "Block", reason: "healthFactor" } as const;

type Action = "borrow" | "repay" | "supply" | "withdraw";

/** The verdict on `amount` of an action in an account's only market. */
const verdictOn = (
  market: Partial<BorrowMarketDto>,
  snapshot: Partial<BorrowAccountSnapshotDto>,
  action: Action,
  amount: string,
  /** Whether the account was read now, not kept from an earlier read. */
  upToDate = true
): RiskGateVerdict => {
  const only = makeBorrowMarket(market);
  const { riskFor } = deriveBorrowPositions({
    integrationAccountSnapshots: [
      {
        accountSnapshot: makeBorrowAccountSnapshot(snapshot),
        integration: makeBorrowIntegration(),
      },
    ],
    markets: [only],
    uncheckedIntegrations: upToDate ? [] : [makeBorrowIntegration()],
  });
  return riskFor(only)!.propose([
    action === "borrow" || action === "repay"
      ? { amount: new BigNumber(amount), marketId: only.id, type: action }
      : {
          amount: new BigNumber(amount),
          tokenId: decodeTokenId(only.collateralTokens[0]!.token),
          type: action,
        },
  ]).verdict;
};

type Case = {
  readonly action: Action;
  readonly amount: string;
  readonly case: string;
  readonly verdict: RiskGateVerdict;
};

describe("Risk Gate on an isolated market, at the protocol's prices", () => {
  // 1 WETH the oracle lets back 1,000 USDC, with 100 USDC owed.
  const onIsolated = (action: Action, amount: string) =>
    verdictOn(
      {
        collateralTokens: [
          makeBorrowCollateralTokenDto({
            liquidationThreshold: "0.86",
            maxLtv: "0.86",
          }),
        ],
        type: "isolated",
      },
      {
        debtBalances: [
          makeBorrowDebtBalanceDto({ balance: "100", balanceUsd: "100" }),
        ],
        supplyBalances: [
          makeBorrowSupplyBalanceDto({
            balance: "1",
            balanceUsd: "2000",
            positionState: {
              availableToBorrowUsd: "900",
              currentLtv: "0.086",
              healthFactor: "10",
              liquidationThreshold: "0.86",
            },
          }),
        ],
      },
      action,
      amount
    );

  it.each<Case>([
    { action: "borrow", amount: "900", case: "at the limit", verdict: allow },
    {
      action: "borrow",
      amount: "901",
      case: "past it within the 0.1% snapshot margin",
      verdict: warn,
    },
    {
      action: "borrow",
      amount: "901.01",
      case: "past it beyond the margin",
      verdict: blockHealthFactor,
    },
    {
      action: "withdraw",
      amount: "0.9",
      case: "a withdrawal down to the limit",
      verdict: allow,
    },
    {
      action: "withdraw",
      amount: "0.91",
      case: "a withdrawal past the limit",
      verdict: blockHealthFactor,
    },
  ])("$case", ({ action, amount, verdict }) => {
    expect(onIsolated(action, amount)).toEqual(verdict);
  });
});

describe("Risk Gate on a pooled account, at display prices", () => {
  // 0.5 WETH ($1,000) behind 400 USDC: max LTV 80%, liquidation at 85%.
  const pooled = {
    supplyBalances: [makeBorrowSupplyBalanceDto()],
    totalCollateralUsd: "1000",
  };

  it.each<Case>([
    { action: "borrow", amount: "400", case: "at max LTV", verdict: allow },
    {
      action: "borrow",
      amount: "440",
      case: "exactly at max LTV × 1.05",
      verdict: warn,
    },
    {
      action: "borrow",
      amount: "440.01",
      case: "just past max LTV × 1.05",
      verdict: blockLtv,
    },
    // $850 of capacity: × 1.05 is $892.50.
    {
      action: "borrow",
      amount: "492.51",
      case: "a health factor × 1.05 just below 1",
      verdict: blockHealthFactor,
    },
    // Protocols check max LTV only when debt grows; collateral removals are
    // bounded by the health factor alone.
    {
      action: "withdraw",
      amount: "0.26",
      case: "a withdrawal past max LTV with a healthy factor",
      verdict: warn,
    },
    {
      action: "withdraw",
      amount: "0.27",
      case: "a withdrawal to a health factor of 0.98",
      verdict: warn,
    },
    {
      action: "withdraw",
      amount: "0.28",
      case: "a withdrawal to a health factor of 0.94",
      verdict: blockHealthFactor,
    },
    {
      action: "withdraw",
      amount: "0.5",
      case: "all collateral behind remaining debt",
      verdict: blockHealthFactor,
    },
  ])("$case", ({ action, amount, verdict }) => {
    expect(verdictOn({}, pooled, action, amount)).toEqual(verdict);
  });

  it("blocks debt worth its whole collateral inside both tolerances", () => {
    expect(
      verdictOn(
        {
          collateralTokens: [
            makeBorrowCollateralTokenDto({
              liquidationThreshold: "0.98",
              maxLtv: "0.97",
            }),
          ],
        },
        {
          ...pooled,
          healthFactor: "2.45",
          liquidationThreshold: "0.98",
          maxLtv: "0.97",
        },
        "borrow",
        "600"
      )
    ).toEqual(blockLtv);
  });

  it.each(["repay", "supply"] as const)(
    "never judges a %s, even on an account past every limit",
    (action) => {
      expect(
        verdictOn(
          {},
          {
            ...pooled,
            currentLtv: "1.7",
            debtBalances: [
              makeBorrowDebtBalanceDto({ balance: "1700", balanceUsd: "1700" }),
            ],
            healthFactor: "0.5",
            totalBorrowedUsd: "1700",
          },
          action,
          "0.1"
        )
      ).toEqual(allow);
    }
  );
});

describe("Risk Gate on an account as last read", () => {
  // The debt may have been repaid elsewhere since: 400 USDC, 0.5 WETH.
  const account = {
    supplyBalances: [
      makeBorrowSupplyBalanceDto({
        positionState: {
          availableToBorrowUsd: "450",
          currentLtv: "0.4",
          healthFactor: "2.125",
          liquidationThreshold: "0.85",
        },
      }),
    ],
    totalCollateralUsd: "1000",
    totalSuppliedUsd: "1000",
  };

  it.each([
    ["pool", "borrow", "5000"],
    ["pool", "withdraw", "0.5"],
    ["isolated", "borrow", "5000"],
    ["isolated", "withdraw", "0.5"],
  ] as const)(
    "warns where a current %s account would block a %s",
    (type, action, amount) => {
      const verdict = (upToDate: boolean) =>
        verdictOn({ type }, account, action, amount, upToDate);

      expect(verdict(true)._tag).toBe("Block");
      expect(verdict(false)).toEqual(warn);
    }
  );
});
