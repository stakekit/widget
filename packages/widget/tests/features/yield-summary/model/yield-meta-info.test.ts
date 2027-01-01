import { DateTime } from "effect";
import { describe, expect, it } from "vitest";

import { getConfidentialIncentivesUrl } from "../../../../src/domain/earn/confidential-incentives.ts";
import type {
  EarnInvestmentSchedule,
  EarnYieldWithProvider,
} from "../../../../src/domain/earn/yield-schema.ts";
import { getYieldMetaInfo } from "../../../../src/features/yield-summary/model/yield-meta-info.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const t = standaloneTranslator("en").t;
const translations = {
  en: t,
  fr: standaloneTranslator("fr").t,
} as const;

const usdc = {
  name: "USD Coin",
  symbol: "USDC",
  decimals: 6,
  network: "ethereum",
  address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  logoURI: "https://assets.stakek.it/tokens/usdc.svg",
} as const;
const aUsdc = {
  ...usdc,
  name: "Aave USDC",
  symbol: "aUSDC",
  address: "0x98c23e9d8f34fefb1b7bd6a91b7ff122f4e16f5c",
};
const baseMechanics = yieldApiYieldDtoFixture().mechanics;

const makeYield = ({
  exit = true,
  outputToken = aUsdc,
  providerName = "Aave",
  rewardSchedule = "day",
  stakeSymbol = "USDC",
  type,
}: {
  readonly exit?: boolean;
  readonly outputToken?: typeof usdc | typeof aUsdc;
  readonly providerName?: string;
  readonly rewardSchedule?: "day" | "week" | "campaign";
  readonly stakeSymbol?: string;
  readonly type: "lending" | "vault" | "restaking";
}): EarnYieldWithProvider =>
  ({
    ...yieldApiYieldFixture({
      token: { ...usdc, symbol: stakeSymbol },
      outputToken,
      mechanics: { ...baseMechanics, type, rewardSchedule },
      status: { enter: true, exit },
    }),
    provider: { name: providerName },
  }) as EarnYieldWithProvider;

const metaOf = (
  yieldDto: EarnYieldWithProvider,
  now: DateTime.Utc | null = null,
  translate = t
) =>
  getYieldMetaInfo({
    now,
    t: translate,
    token: yieldDto.token,
    validators: [],
    yieldDto,
  });

// An empty token interpolation leaves "receive ." or "recevrez des .".
const emptyTokenSlot = /\s[.,]|\s$|(du|des)\s*\./;

const confidentialVault = (
  overrides?: Parameters<typeof confidentialYieldFixture>[0]
): EarnYieldWithProvider => {
  const vault = confidentialYieldFixture(overrides);
  return {
    ...vault,
    mechanics: { ...vault.mechanics, type: "vault" },
    provider: { name: "Zama" },
  } as EarnYieldWithProvider;
};

describe("getYieldMetaInfo", () => {
  describe("confidential vault", () => {
    it("describes batched settlement in the confidential context", () => {
      const yieldDto = confidentialVault();
      const meta = metaOf(yieldDto);

      expect(meta.description).toBe(
        t("details.vault.description", {
          stakeToken: yieldDto.token.symbol,
          depositToken: confidentialFixture.cShare.symbol,
          context: "confidential",
        })
      );
      expect(meta.earnPeriod).toBe(t("details.vault.earn_after_batch"));
      expect(meta.withdrawal).toBe(
        t("details.vault.withdrawn_time_confidential")
      );
    });

    it("names the next batch's timing once presentation time is known", () => {
      const window = {
        closesAt: "2026-10-19T15:00:00Z",
        opensAt: "2026-10-19T00:00:00Z",
      };
      const path = {
        cadence: "daily_cutoff",
        currentWindow: window,
        cutoffTime: "15:00",
        kind: "standard",
        status: "open",
      };
      const schedule = {
        redemption: { paths: [path] },
        subscription: { paths: [path] },
        timezone: "UTC",
      } as EarnInvestmentSchedule;
      const yieldDto = { ...confidentialVault(), investmentSchedule: schedule };

      const meta = metaOf(
        yieldDto,
        DateTime.makeUnsafe("2026-10-19T12:00:00Z")
      );

      expect(meta.earnPeriod).toBe(
        t("details.vault.earn_after_batch", {
          context: "timed",
          duration: "3 hours",
        })
      );
    });

    it("links its Zama incentives page when it has one", () => {
      const yieldDto = confidentialVault({
        id: "ethereum-usdc-zama-steakhouse-usdc-confidential-vault",
      });

      expect(metaOf(yieldDto).confidentialIncentives).toEqual({
        i18nKey: "details.confidential_incentives",
        href: getConfidentialIncentivesUrl(yieldDto),
      });
    });
  });

  describe("lending", () => {
    it("names the provider and the received token", () => {
      const meta = metaOf(makeYield({ type: "lending" }));

      expect(meta.description).toBe(
        t("details.lend.description", {
          stakeToken: "USDC",
          rewardTokens: "aUSDC",
          providerName: "Aave",
        })
      );
      expect(meta.withdrawal).toBe("Withdrawals are currently available.");
    });

    it("uses Compound's own description", () => {
      const meta = metaOf(
        makeYield({ type: "lending", providerName: "Compound v3" })
      );

      expect(meta.description).toBe(
        t("details.lend.description_compound", {
          stakeToken: "USDC",
          rewardTokens: "aUSDC",
        })
      );
    });
  });

  describe("restaking", () => {
    it("says withdrawal is unavailable while exit is closed", () => {
      const meta = metaOf(makeYield({ type: "restaking", exit: false }));

      expect(meta.withdrawal).toBe(
        t("details.restake.withdrawn_not_available", { rewardTokens: "aUSDC" })
      );
    });

    it("distinguishes an explicitly zero cooldown from a missing estimate", () => {
      const restake = makeYield({ type: "restaking" });
      expect(metaOf(restake).withdrawal).toBe(
        "Withdrawals are currently available."
      );
      expect(
        metaOf({
          ...restake,
          mechanics: { ...restake.mechanics, cooldownPeriod: { seconds: 0 } },
        }).withdrawal
      ).toBe("Withdrawals have no cooldown.");
    });
  });

  it("keeps lockup and withdrawal time distinct and respects closed exits", () => {
    const vault = makeYield({ type: "vault" });
    const timed = {
      ...vault,
      mechanics: {
        ...vault.mechanics,
        lockupPeriod: { seconds: 604800 },
        cooldownPeriod: { seconds: 7200 },
      },
    };
    expect(metaOf(timed)).toMatchObject({
      lockupPeriod: "Minimum lock-up: 7 days.",
      withdrawal: "Estimated withdrawal time: 2 hours.",
    });
    expect(
      metaOf({ ...timed, status: { ...timed.status, exit: false } }).withdrawal
    ).toBe("Withdrawals are currently unavailable.");
  });

  describe("reward schedule", () => {
    it.each([
      ["fr", "day", "chaque jour"],
      ["fr", "week", "chaque semaine"],
      ["fr", "campaign", "chaque période de campagne"],
      ["en", "day", "each day"],
      ["en", "campaign", "each campaign period"],
    ] as const)(
      "names it in the user's language: %s, %s",
      (language, rewardSchedule, named) => {
        for (const type of ["lending", "vault", "restaking"] as const) {
          expect(
            metaOf(
              makeYield({ type, rewardSchedule }),
              null,
              translations[language]
            ).earnRewards
          ).toContain(`${named} `);
        }
      }
    );
  });

  it.each([
    ["lending", "en", "You'll start earning 6 hours after you supply"],
    ["vault", "en", "You'll start earning 6 hours after you supply"],
    ["restaking", "en", "You'll start earning 6 hours after you stake."],
    ["lending", "fr", "Vous commencerez à être récompensé 6 heures après"],
    ["vault", "fr", "Vous commencerez à être récompensé 6 heures après"],
    ["restaking", "fr", "Vous commencerez à être récompensé 6 heures après"],
  ] as const)(
    "says when %s starts earning after a warmup under a day (%s)",
    (type, language, note) => {
      const yieldDto = makeYield({ type });
      const warming = {
        ...yieldDto,
        mechanics: { ...yieldDto.mechanics, warmupPeriod: { seconds: 21_600 } },
      };
      expect(
        metaOf(warming, null, translations[language]).earnPeriod
      ).toContain(note);
      expect(metaOf(yieldDto).earnPeriod).toBeNull();
    }
  );

  describe("campaign reward schedule", () => {
    it("gives a campaign-rewarded vault its type's notes and no links", () => {
      const meta = metaOf(
        makeYield({
          type: "vault",
          rewardSchedule: "campaign",
          stakeSymbol: "sUSD",
        })
      );

      expect(meta.description).toBe(
        metaOf(makeYield({ type: "vault", stakeSymbol: "sUSD" })).description
      );
      expect(meta.extra).toBeNull();
      expect(meta.confidentialIncentives).toBeNull();
    });
  });

  describe("received token", () => {
    it.each(["lending", "vault", "restaking"] as const)(
      "names the received token for %s",
      (type) => {
        expect(metaOf(makeYield({ type })).description).toContain("aUSDC");
      }
    );

    it.each([
      ["lending", "en"],
      ["vault", "en"],
      ["restaking", "en"],
      ["lending", "fr"],
      ["vault", "fr"],
      ["restaking", "fr"],
    ] as const)(
      "drops the receive clause for %s (%s) when no token is received",
      (type, language) => {
        const { description } = metaOf(
          makeYield({ outputToken: usdc, type }),
          null,
          translations[language]
        );

        expect(description).toContain("USDC");
        expect(description).not.toMatch(/receive|recevrez/);
        expect(description).not.toMatch(emptyTokenSlot);
      }
    );
  });
});
