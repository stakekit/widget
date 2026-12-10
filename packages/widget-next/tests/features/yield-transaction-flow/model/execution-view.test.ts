/**
 * The summary heading Steps (ported from the old package's
 * `yield-steps-summary.dom.test.tsx`).
 */
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { stepsSummary } from "../../../../src/features/yield-transaction-flow/model/execution-view.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import { yieldApiValidatorFixture } from "../../../fixtures/index.ts";
import { enterFlow, stake, subject } from "../fixtures.ts";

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
