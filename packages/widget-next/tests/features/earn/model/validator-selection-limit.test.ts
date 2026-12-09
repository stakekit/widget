import { describe, expect, it } from "vitest";

import type { EarnValidator } from "#legacy/domain/earn/validator.ts";
import { getMaxSelectedValidators } from "#legacy/domain/earn/validator.ts";

import { selectValidator } from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import { makeDefaultEarnIntent } from "../../../../src/features/earn/model/earn-selection/types.ts";

const SUBSTRATE_LIMIT = 16;

const validators = Array.from(
  { length: SUBSTRATE_LIMIT + 1 },
  (_, index) =>
    ({
      address: `validator-${index}`,
      key: `validator-${index}`,
    }) as unknown as EarnValidator
);

describe("Validator selection limit", () => {
  it("caps Substrate nominations at 16 and leaves other networks unbounded", () => {
    expect(getMaxSelectedValidators("polkadot")).toBe(SUBSTRATE_LIMIT);
    expect(getMaxSelectedValidators("kusama")).toBe(SUBSTRATE_LIMIT);
    expect(getMaxSelectedValidators("cosmos")).toBeNull();
  });

  it("does not add a validator to an Earn selection already at the limit", () => {
    const atLimit = {
      ...makeDefaultEarnIntent(),
      selectedValidators: validators.slice(0, SUBSTRATE_LIMIT),
    };

    const next = selectValidator({
      fallbackSelection: [],
      intent: atLimit,
      maxSelected: SUBSTRATE_LIMIT,
      multiselect: true,
      validator: validators[SUBSTRATE_LIMIT]!,
    });

    expect(next.selectedValidators).toHaveLength(SUBSTRATE_LIMIT);

    const deselected = selectValidator({
      fallbackSelection: [],
      intent: atLimit,
      maxSelected: SUBSTRATE_LIMIT,
      multiselect: true,
      validator: validators[0]!,
    });
    expect(deselected.selectedValidators).toHaveLength(SUBSTRATE_LIMIT - 1);
  });
});
