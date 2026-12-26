import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import {
  canPresentRewardRateHistory,
  getEarnDetailsModel,
} from "../../../../src/features/earn/model/earn-details.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const t = standaloneTranslator("en").t;
const decodeValidator = Schema.decodeSync(EarnValidator);

const makeYield = (
  overrides?: Partial<EarnYieldWithProvider>
): EarnYieldWithProvider =>
  ({
    ...yieldApiYieldFixture(),
    provider: { name: "Midas" },
    ...overrides,
  }) as EarnYieldWithProvider;

describe("canPresentRewardRateHistory", () => {
  it("presents reward-rate history only when validator selection is not required", () => {
    const ordinaryYield = makeYield();
    const validatorMechanicYield = makeYield({
      mechanics: {
        ...ordinaryYield.mechanics,
        requiresValidatorSelection: true,
      },
    });
    const validatorArgumentYield = makeYield({
      mechanics: {
        ...ordinaryYield.mechanics,
        arguments: {
          ...ordinaryYield.mechanics.arguments,
          enter: {
            fields: {
              validatorAddress: {
                required: true,
              },
            },
          },
        },
      },
    });

    expect(canPresentRewardRateHistory(ordinaryYield)).toBe(true);
    expect(canPresentRewardRateHistory(validatorMechanicYield)).toBe(false);
    expect(canPresentRewardRateHistory(validatorArgumentYield)).toBe(false);
  });
});
describe("getEarnDetailsModel", () => {
  it("uses all selected validators in the header provider name", () => {
    const firstValidator = decodeValidator(
      yieldApiValidatorFixture({
        address: "validator-1",
        name: "Kiln",
      })
    );
    const secondValidator = decodeValidator(
      yieldApiValidatorFixture({
        address: "validator-2",
        name: "P2P",
      })
    );

    const model = getEarnDetailsModel({
      locale: "en",
      selectedValidators: new Map([
        [firstValidator.key, firstValidator],
        [secondValidator.key, secondValidator],
      ]),
      t,
      yieldDto: makeYield(),
    });

    expect(model.providerName).toBe("Kiln, P2P");
  });

  it("leads with up to three metric cards and leaves only them out of the yield's facts", () => {
    const model = getEarnDetailsModel({
      locale: "en",
      t,
      yieldDto: makeYield({
        mechanics: {
          ...yieldApiYieldFixture().mechanics,
          type: "staking",
          cooldownPeriod: { seconds: 3600 },
        },
      }),
    });

    expect(model.metricCards).toHaveLength(3);
    expect(model.omittedYieldFacts).toEqual([
      "reward-rate",
      "cooldown",
      "withdrawal",
    ]);
  });
});
