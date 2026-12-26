import { Schema } from "effect";

import {
  type EligibleValidator,
  policyFor,
} from "../../src/domain/earn/validator-policy.ts";
import { EarnValidator } from "../../src/domain/earn/validator.ts";
import { yieldApiYieldFixture } from "../fixtures/index.ts";

export const decodeValidator = (validator: typeof EarnValidator.Encoded) =>
  Schema.decodeSync(EarnValidator)(validator);

/** The validators of a yield whose host sets no Validator Policy: all eligible. */
export const eligibleValidators = (
  validators: ReadonlyArray<typeof EarnValidator.Encoded>
): ReadonlyArray<EligibleValidator> =>
  policyFor(new Map(), yieldApiYieldFixture()).eligible(
    validators.map(decodeValidator),
    "given"
  );
