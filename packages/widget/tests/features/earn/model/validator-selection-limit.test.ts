import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import type { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { getMaxSelectedValidators } from "../../../../src/domain/earn/validator.ts";
import { Token } from "../../../../src/domain/token/token.ts";
import type { EarnEntryState } from "../../../../src/features/earn/model/earn-selection/entry-state.ts";
import { selectValidator } from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import {
  type EarnSelection,
  nothingEntered,
} from "../../../../src/features/earn/model/earn-selection/types.ts";
import { toggleValidator } from "../../../../src/features/position-details/model/pending-actions.ts";

const SUBSTRATE_LIMIT = 16;
const TRON_LIMIT = 5;

const validators = Array.from(
  { length: SUBSTRATE_LIMIT + 1 },
  (_, index) =>
    ({
      address: `validator-${index}`,
      key: `validator-${index}`,
    }) as unknown as EarnValidator
);

describe("Validator selection limit", () => {
  it("caps Substrate nominations at 16, Tron votes at 5 and leaves other networks unbounded", () => {
    expect(getMaxSelectedValidators("polkadot")).toBe(SUBSTRATE_LIMIT);
    expect(getMaxSelectedValidators("kusama")).toBe(SUBSTRATE_LIMIT);
    expect(getMaxSelectedValidators("tron")).toBe(TRON_LIMIT);
    expect(getMaxSelectedValidators("cosmos")).toBeNull();
  });

  it("does not add a validator to an Earn selection already at the limit", () => {
    const atLimit: EarnEntryState = {
      owner: null,
      categoryGrouping: false,
      sort: "recommended",
      initialized: true,
      seed: null,
      chosen: null,
      entered: {
        ...nothingEntered,
        selectedValidators: validators.slice(0, SUBSTRATE_LIMIT),
      },
    };
    const shown: EarnSelection = {
      category: null,
      token: {
        token: Schema.decodeSync(Token)({
          decimals: 10,
          name: "Polkadot",
          network: "polkadot",
          symbol: "DOT",
        }),
        availableYields: [],
        amount: null,
        funded: false,
        valueUsd: null,
        source: "default",
      },
      yield: null,
      validators: [],
    };
    const selectedAfter = (validator: EarnValidator) =>
      selectValidator(atLimit, shown, {
        network: "polkadot",
        multiselect: true,
        validator,
      }).entered.selectedValidators;

    expect(selectedAfter(validators[SUBSTRATE_LIMIT]!)).toHaveLength(
      SUBSTRATE_LIMIT
    );
    expect(selectedAfter(validators[0]!)).toHaveLength(SUBSTRATE_LIMIT - 1);
  });

  it("does not add a pending-action validator beyond the Tron limit", () => {
    const next = toggleValidator({
      network: "tron",
      selection: {
        offerId: "VOTE-passthrough",
        multiSelect: true,
        excluded: [],
        stakedWith: [],
        chosen: validators
          .slice(0, TRON_LIMIT)
          .map(({ key, address }) => ({ key, address })),
      },
      validator: validators[TRON_LIMIT]!,
    });
    expect(next.chosen).toHaveLength(TRON_LIMIT);
  });

  it("does not add a pending-action validator beyond the Substrate limit", () => {
    const atLimit = {
      offerId: "VOTE-passthrough",
      multiSelect: true,
      excluded: [],
      stakedWith: [],
      chosen: validators
        .slice(0, SUBSTRATE_LIMIT)
        .map(({ key, address }) => ({ key, address })),
    };

    const next = toggleValidator({
      network: "polkadot",
      selection: atLimit,
      validator: validators[SUBSTRATE_LIMIT]!,
    });
    expect(next.chosen).toHaveLength(SUBSTRATE_LIMIT);

    const deselected = toggleValidator({
      network: "polkadot",
      selection: atLimit,
      validator: validators[0]!,
    });
    expect(deselected.chosen).toHaveLength(SUBSTRATE_LIMIT - 1);
  });
});
