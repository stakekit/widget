import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import { WalletCampaignRewards } from "../../../../src/domain/earn/campaign-rewards.ts";
import type { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import type { YieldId } from "../../../../src/domain/identity/identifiers.ts";
import { getPositionValueTotal } from "../../../../src/domain/portfolio/positions.ts";
import type { PositionCampaignRow } from "../../../../src/features/campaigns/index.ts";
import {
  earnPositionRow,
  type PositionRowPresentation,
} from "../../../../src/features/portfolio/model/position-row.ts";
import type { PositionItem } from "../../../../src/features/portfolio/model/positions.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  yieldApiCampaignRewardsDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";

const { t } = standaloneTranslator();
const integrationData = yieldApiYieldFixture({
  rewardRate: { components: [], rateType: "APY", total: 0.042 },
});
const { token } = integrationData;

const validator = (name: string, status: EarnValidator["status"]) =>
  ({ address: `0x${name}`, name, status }) as EarnValidator;

const createItem = (overrides: Partial<PositionItem> = {}): PositionItem =>
  ({
    integrationId: integrationData.id as YieldId,
    balancesWithAmount: [],
    allBalances: [],
    balanceId: "default",
    requiredAction: null,
    hasPendingRequest: false,
    pointsRewardTokenBalances: [],
    rewardRate: null,
    hasEarningBalances: true,
    hasPendingClaimRewards: false,
    total: [
      { amount: exactDecimal("12.5"), amountUsd: exactDecimal("25"), token },
    ],
    type: "validators",
    validators: [
      validator("Validator A", "active"),
      validator("Validator B", "active"),
    ],
    ...overrides,
  }) as PositionItem;

const compact: PositionRowPresentation = {
  showsMissingAmountPlaceholder: false,
  showsRewardRate: false,
};
const dashboard: PositionRowPresentation = {
  showsMissingAmountPlaceholder: true,
  showsRewardRate: true,
};

const rowOf = (
  item: PositionItem,
  presentation: PositionRowPresentation,
  locale = "en",
  campaignRow: PositionCampaignRow | null = null
) =>
  earnPositionRow({
    item,
    positionYield: { _tag: "Known", yieldDto: integrationData },
    upToDate: true,
    shownCampaign: null,
    campaignRow,
    presentation,
    rateTypeLabel: (rateType) => rateType.toUpperCase() || "APY",
    t,
    locale,
  });

const earningCampaignRow: PositionCampaignRow = {
  lifecycle: "active",
  rewards: {
    rewards: Schema.decodeUnknownSync(WalletCampaignRewards)(
      yieldApiCampaignRewardsDtoFixture({ yieldId: integrationData.id })
    ),
    stage: "earning",
  },
};

describe("Earn position row", () => {
  it("badges a campaign position and leads its details with what it earned", () => {
    const row = rowOf(
      createItem({ type: "default" } as Partial<PositionItem>),
      compact,
      "en",
      earningCampaignRow
    );
    expect(row?.campaignBadge).toEqual({ label: "Campaign", tone: "accent" });
    expect(row?.details[0]?.label).toBe("Campaign rewards earned");
  });

  it("badges a position split by validator without its earned line", () => {
    const row = rowOf(createItem(), compact, "en", earningCampaignRow);
    expect(row?.campaignBadge?.label).toBe("Campaign");
    expect(row?.details).toEqual([]);
  });

  it("waits for its Yield", () => {
    expect(
      earnPositionRow({
        item: createItem(),
        positionYield: { _tag: "Loading" },
        upToDate: true,
        shownCampaign: null,
        campaignRow: null,
        presentation: compact,
        rateTypeLabel: () => "APY",
        t,
        locale: "en",
      })
    ).toBeNull();
  });

  it.each([compact, dashboard])(
    "shows the position name, provider line, and amounts",
    (presentation) => {
      expect(rowOf(createItem(), presentation)).toMatchObject({
        title: integrationData.metadata.name,
        subtitle: "via Validator A + 1 more",
        value: `12.5 ${token.symbol}`,
        subvalue: "≈ $25.00",
      });
    }
  );

  it.each([
    [["A"], "via A", "via A"],
    [["A", "B"], "via A + 1 more", "via A + 1 autre"],
    [["A", "B", "C"], "via A + 2 more", "via A + 2 autres"],
  ])("counts the validators it doesn't name, of %j", (names, en, fr) => {
    const item = createItem({
      validators: names.map((name) => validator(name, "active")),
    } as Partial<PositionItem>);

    expect(rowOf(item, compact)?.subtitle).toBe(en);
    expect(
      earnPositionRow({
        item,
        positionYield: { _tag: "Known", yieldDto: integrationData },
        upToDate: true,
        shownCampaign: null,
        campaignRow: null,
        presentation: compact,
        rateTypeLabel: () => "APY",
        t: standaloneTranslator("fr").t,
        locale: "fr",
      })?.subtitle
    ).toBe(fr);
  });

  it("names the Yield's provider without validators", () => {
    expect(
      rowOf(createItem({ type: "default" } as Partial<PositionItem>), compact)
        ?.subtitle
    ).toBe(`via ${integrationData.metadata.name}`);
  });

  it("shows a total across tokens as its USD value alone", () => {
    const row = rowOf(
      createItem({
        total: [
          { amount: exactDecimal("5"), amountUsd: exactDecimal("5"), token },
          {
            amount: exactDecimal("1000"),
            amountUsd: exactDecimal("1000"),
            token: { ...token, symbol: "FOO" },
          },
        ],
      }),
      compact
    );

    expect(row).toMatchObject({ value: "$1,005.00", subvalue: undefined });
  });

  it("leads with the token amounts when one of them has no price", () => {
    const row = rowOf(
      createItem({
        total: [
          { amount: exactDecimal("5"), amountUsd: exactDecimal("5"), token },
          {
            amount: exactDecimal("1000"),
            amountUsd: exactDecimal("0"),
            token: { ...token, symbol: "FOO" },
          },
        ],
        balancesWithAmount: [
          Schema.decodeSync(EarnBalance)(
            yieldBalanceFixture({
              amount: "1000",
              amountUsd: null,
              token: { ...token, symbol: "FOO" },
            })
          ),
        ],
      }),
      compact
    );

    expect(row).toMatchObject({
      value: `5 ${token.symbol} · 1,000 FOO`,
      subvalue: "≈ $5.00",
    });
  });

  it("shows the USD estimate in the Widget language", () => {
    const row = rowOf(
      createItem({
        total: [
          {
            amount: exactDecimal("12.5"),
            amountUsd: exactDecimal("1234.5"),
            token,
          },
        ],
      }),
      compact,
      "fr"
    );

    // French groups thousands with U+202F and puts U+00A0 before `$`.
    expect(row?.subvalue).toBe("≈ 1\u202f234,50\u00a0$");
  });

  it("shows the reward rate only in the dashboard, and none without earning funds", () => {
    expect(rowOf(createItem(), compact)?.rewardRate).toBeUndefined();
    expect(rowOf(createItem(), dashboard)?.rewardRate).toEqual({
      text: "4.20% APY",
      isPositive: true,
    });
    expect(
      rowOf(createItem({ hasEarningBalances: false }), dashboard)?.rewardRate
    ).toBeUndefined();
  });

  it("shows a dash for a missing amount only in the dashboard", () => {
    const unpriced = createItem({ total: [] });

    expect(rowOf(unpriced, dashboard)?.value).toBe("—");
    expect(rowOf(unpriced, compact)?.value).toBeUndefined();
  });

  it.each([compact, dashboard])(
    "shows Hidden for a hidden position",
    (presentation) => {
      const hidden = createItem({
        total: [],
        balancesWithAmount: [
          { isEncrypted: true } as PositionItem["balancesWithAmount"][number],
        ],
      });

      expect(rowOf(hidden, presentation)?.value).toBe("Hidden");
    }
  );

  it("shows what is revealed beside a balance still hidden", () => {
    const balances = [
      yieldBalanceFixture({ amount: "1000", amountUsd: "1000", token }),
      // An Instant Exit left unfinished: only finishing it reveals it.
      yieldBalanceFixture({
        amount: "0",
        amountRaw: "0",
        isEncrypted: true,
        shareAmountRaw: `0x${"ab".repeat(32)}`,
        token: { ...token, symbol: "cFOO" },
        type: "withdrawable",
      }),
    ].map((balance) => Schema.decodeSync(EarnBalance)(balance));
    const row = rowOf(
      createItem({
        balancesWithAmount: balances,
        total: getPositionValueTotal(balances),
      }),
      compact
    );

    expect(row).toMatchObject({
      value: `1,000 ${token.symbol}`,
      subvalue: "≈ $1,000.00",
    });
  });

  it("draws every status the Manage tab counts in one tone, apart from In progress", () => {
    const statusOf = (item: PositionItem) => rowOf(item, compact)?.status;

    expect(statusOf(createItem({ requiredAction: "other" }))).toMatchObject({
      text: "Action required",
      tone: "warning",
    });
    expect(
      statusOf(createItem({ hasPendingClaimRewards: true }))
    ).toMatchObject({ text: "Rewards to claim", tone: "warning" });
    expect(
      statusOf(
        createItem({
          validators: [validator("Validator A", "jailed")],
        } as Partial<PositionItem>)
      )
    ).toMatchObject({ text: "Jailed", tone: "warning" });
    expect(
      statusOf(
        createItem({
          validators: [validator("Validator A", "inactive")],
        } as Partial<PositionItem>)
      )
    ).toMatchObject({ text: "Inactive", tone: "warning" });
    expect(statusOf(createItem({ hasPendingRequest: true }))).toMatchObject({
      text: "In progress",
      tone: "info",
    });
    expect(statusOf(createItem())).toBeUndefined();
  });
});
