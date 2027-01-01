/**
 * The summary heading Steps (ported from the old package's
 * `yield-steps-summary.dom.test.tsx`), and what Complete says an exit paid
 * out.
 */
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Schema } from "effect";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { TokenAddress } from "../../../../src/domain/identity/identifiers.ts";
import type { FlowIntake } from "../../../../src/features/yield-transaction-flow/model/continuation.ts";
import {
  completeView,
  stepsDetails,
  stepsSummary,
} from "../../../../src/features/yield-transaction-flow/model/execution-view.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  yieldApiActionFixture,
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import {
  enterFlow,
  exitFlow,
  owner,
  previewedAction,
  receiptStake,
  stake,
  subject,
} from "../fixtures.ts";

const { t } = standaloneTranslator();

/** Steps of staking 0.5 with the validator the user chose, not the yield's provider. */
const summary = stepsSummary({
  flow: enterFlow("0.5"),
  subject: {
    ...subject,
    validators: [
      Schema.decodeSync(EarnValidator)(
        yieldApiValidatorFixture({
          logoURI: "https://example.com/figment.png",
          name: "Figment",
        })
      ),
    ],
  },
  t,
  locale: "en",
  tokenLogo: (token) => ({ name: token.name, src: token.logoURI }),
});

describe("Yield Steps summary", () => {
  it("heads the amount with the token being sent", () => {
    expect(stake.token.name).not.toBe(stake.metadata.name);
    expect(summary.token).toEqual({
      name: stake.token.name,
      src: stake.token.logoURI,
    });
  });

  it("names the chosen validator with its logo, as Review does", () => {
    expect(summary.detail).toBe("via Figment");
    expect(summary.provider).toEqual({
      name: "Figment",
      shape: "square",
      src: "https://example.com/figment.png",
    });
  });
});

describe("A pending action's title, on Complete", () => {
  it.each([
    ["REVOKE", "revoked", "révoqué"],
    ["VOTE_LOCKED", "voted locked", "bloqués votés"],
    ["REVOTE", "revoted", "revoté"],
    ["REBOND", "rebonded", "re-staké"],
    ["MIGRATE", "migrated", "migré"],
    ["WITHDRAW_ALL", "withdrawn", "retiré"],
  ] as const)("says what %s did", (type, english, french) => {
    const title = (language: "en" | "fr") =>
      completeView({
        flow: {
          _tag: "Continue",
          intake: {
            action: yieldApiActionFixture({
              amount: "5",
              intent: "manage",
              type,
              rawArguments: { amount: "5" },
              yieldId: stake.id,
            }),
            yieldDto: stake,
            validators: [],
            owner,
          },
        },
        subject,
        transactions: [],
        completedAt: null,
        now: null,
        timeZone: DateTime.zoneMakeNamedUnsafe("UTC"),
        position: null,
        t: standaloneTranslator(language).t,
        locale: language,
        tokenLogo: (token) => ({ name: token.name }),
      }).title;

    expect(title("en")).toMatch(new RegExp(`^Successfully ${english} 5 `));
    expect(title("fr")).toMatch(new RegExp(` ${french} avec succès$`));
  });
});

describe("What an entry receives, on Steps and Complete", () => {
  const received = (yieldDto: typeof stake) => {
    const flow = enterFlow("6");
    const presentation = {
      flow,
      subject: { ...subject, yieldDto },
      t,
      locale: "en",
    };
    const action = previewedAction();
    return [
      ...stepsDetails({
        ...presentation,
        source: { _tag: "Action", action, previewedAt: null },
        hideGasFee: false,
      }).filter(({ testId }) => testId === "steps-details-receive"),
      ...completeView({
        ...presentation,
        transactions: [],
        completedAt: null,
        now: null,
        timeZone: DateTime.zoneMakeNamedUnsafe("UTC"),
        position: null,
        tokenLogo: (token) => ({ name: token.name }),
      }).rows,
    ].map(({ value }) => value);
  };

  it("is its amount at the price of a share, and nothing without one", () => {
    expect(received(receiptStake(1.2))).toEqual(["5 sETH", "5 sETH"]);
    expect(received(receiptStake())).toEqual([]);
  });
});

describe("An exit into another token, on Complete", () => {
  const eth = {
    address: "0x00000000000000000000000000000000000000e1",
    decimals: 18,
    name: "Ether",
    network: "ethereum",
    symbol: "ETH",
  } as const;
  const rsEth = {
    ...eth,
    address: "0x00000000000000000000000000000000000000e2",
    name: "Restaked Ether",
    symbol: "rsETH",
  } as const;
  const yieldDto = yieldApiYieldFixture({ token: rsEth, tokens: [rsEth, eth] });
  const exit = exitFlow("10");
  const flows: ReadonlyArray<readonly [string, FlowIntake]> = [
    [
      "an exit from its position",
      {
        ...exit,
        intake: {
          ...exit.intake,
          unstakeToken: yieldDto.token,
          receiveToken: {
            address: TokenAddress.make(eth.address),
            symbol: "ETH",
          },
        },
      },
    ],
    [
      "an exit continued from Activity",
      {
        _tag: "Continue",
        intake: {
          action: yieldApiActionFixture({
            amount: "10",
            intent: "exit",
            type: "UNSTAKE",
            rawArguments: { amount: "10", outputToken: eth.address },
            yieldId: yieldDto.id,
          }),
          yieldDto,
          validators: [],
          owner,
        },
      },
    ],
  ];

  it.each(flows)(
    "names the token without an amount, as Review does: %s",
    (_case, flow) => {
      const view = completeView({
        flow,
        subject: { ...subject, yieldDto },
        transactions: [],
        completedAt: DateTime.makeUnsafe("2026-01-01T00:00:00Z"),
        now: null,
        timeZone: DateTime.zoneMakeNamedUnsafe("UTC"),
        position: null,
        t,
        locale: "en",
        tokenLogo: (token) => ({ name: token.name }),
      });

      expect(view.rows).toEqual([
        expect.objectContaining({
          testId: "complete-received",
          value: "ETH",
          logo: { name: "Ether" },
        }),
      ]);
      // The amount stays with the token it was entered in.
      expect(view.title).toMatch(/10 rsETH/);
    }
  );

  it("shows the symbol's initials for a token the yield does not list", () => {
    const view = completeView({
      flow: {
        ...exit,
        intake: {
          ...exit.intake,
          receiveToken: {
            address: TokenAddress.make(
              "0x00000000000000000000000000000000000000ff"
            ),
            symbol: "stETH",
          },
        },
      },
      subject: { ...subject, yieldDto },
      transactions: [],
      completedAt: null,
      now: null,
      timeZone: DateTime.zoneMakeNamedUnsafe("UTC"),
      position: null,
      t,
      locale: "en",
      tokenLogo: (token) => ({ name: token.name }),
    });

    expect(view.rows).toEqual([
      expect.objectContaining({ value: "stETH", logo: { name: "stETH" } }),
    ]);
  });
});
