import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { ProviderId } from "../../../../src/domain/identity/identifiers.ts";
import { resolveYieldSummaryView } from "../../../../src/features/yield-summary/model/yield-summary.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

describe("Yield Summary", () => {
  it("publishes semantic provider and reward-token facts", () => {
    const selectedYield = yieldApiYieldFixture();
    const view = resolveYieldSummaryView({
      validators: new Map(),
      yield: selectedYield,
    });

    expect(view).toMatchObject({
      providers: [
        {
          name: selectedYield.metadata.name,
        },
      ],
      rewardToken: null,
    });
  });

  it("names each validator with its own return and rate type", () => {
    const view = resolveYieldSummaryView({
      validators: [
        Schema.decodeSync(EarnValidator)(
          yieldApiValidatorFixture({
            name: "Validator A",
            rewardRate: { components: [], rateType: "APR", total: 0.07 },
          })
        ),
      ],
      yield: yieldApiYieldFixture({
        rewardRate: { components: [], rateType: "APY", total: 0.05 },
      }),
    });

    expect(view.providers).toMatchObject([
      {
        name: "Validator A",
        rewardRate: exactDecimal("0.07"),
        rewardType: "apr",
      },
    ]);
  });

  it.each(["", "  "])("reads the blank name %j as none", (name) => {
    const validator = Schema.decodeSync(EarnValidator)(
      yieldApiValidatorFixture({ name })
    );
    const yieldDto = yieldApiYieldFixture();
    const nameOf = (validators: ReadonlyArray<EarnValidator>) =>
      resolveYieldSummaryView({
        validators,
        yield: {
          ...yieldDto,
          provider: {
            id: ProviderId.make("provider"),
            name,
            logoURI: "",
            website: "",
            tvlUsd: null,
          },
        },
      }).providers?.[0]?.name;

    expect(nameOf([validator])).toBe(validator.address);
    expect(nameOf([])).toBe(yieldDto.metadata.name);
  });
});
