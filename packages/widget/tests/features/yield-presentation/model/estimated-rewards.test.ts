import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import {
  exactDecimal,
  exactZero,
} from "../../../../src/domain/finance/exact.ts";
import { getYieldEstimatedRewards } from "../../../../src/features/yield-presentation/index.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const rewardRate = { components: [], rateType: "APY", total: 0.1 } as const;

const rated = (address: string, total: number) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({
      address,
      rewardRate: { rateType: "APY", total },
    })
  );

const unrated = (address: string) => {
  const { rewardRate: _, ...validator } = yieldApiValidatorFixture({ address });
  return Schema.decodeSync(EarnValidator)(validator);
};

const estimate = (
  validators: ReadonlyArray<EarnValidator>,
  yieldDto = yieldApiYieldFixture({ rewardRate })
) =>
  getYieldEstimatedRewards({
    amount: exactDecimal(100),
    campaign: null,
    campaignStanding: { _tag: "Counted", held: exactZero() },
    validators: new Map(
      validators.map((validator) => [validator.key, validator])
    ),
    yield: yieldDto,
  });

describe("getYieldEstimatedRewards", () => {
  it("estimates at the yield's rate when no chosen validator has one", () => {
    expect(estimate([unrated("a")])?.yearly?.toFixed()).toBe("10");
  });

  it("averages only the chosen validators that have a rate", () => {
    const chosen = [rated("a", 0.2), unrated("b")];
    expect(estimate(chosen)?.yearly?.toFixed()).toBe("20");
  });

  it.each(["bittensor-native-staking", "bittensor-subnet-staking"])(
    "counts %s rewards in the subnet's token",
    (id) => {
      const validator = Schema.decodeSync(EarnValidator)({
        ...yieldApiValidatorFixture({
          address: "yuma",
          rewardRate: { rateType: "APY", total: 0.1 },
        }),
        subnet: { id: 64, pricePerShare: "0.5" },
      } as typeof EarnValidator.Encoded);
      expect(
        estimate(
          [validator],
          yieldApiYieldFixture({ id, rewardRate })
        )?.yearly?.toFixed()
      ).toBe("20");
    }
  );
});
