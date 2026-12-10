import BigNumber from "bignumber.js";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { ExactDecimal } from "../../../src/domain/finance/scalars.ts";

/**
 * Query results hold decoded decimals (`Schema.toType`), and Effect UI's
 * DevTools encode them to JSON to show them: a decimal must have a JSON form,
 * or every such query logs a "failed to encode" warning in development.
 */
describe("a decoded decimal as JSON", () => {
  const toJson = Schema.encodeUnknownSync(
    Schema.toCodecJson(Schema.toType(ExactDecimal))
  );
  const fromJson = Schema.decodeUnknownSync(
    Schema.toCodecJson(Schema.toType(ExactDecimal))
  );

  it("encodes as its exact decimal string", () => {
    expect(toJson(new BigNumber("0.000000000000000001"))).toBe(
      "0.000000000000000001"
    );
    expect(toJson(new BigNumber("12345678901234567890.5"))).toBe(
      "12345678901234567890.5"
    );
  });

  it("decodes back to the same value", () => {
    const value = fromJson("1.25");
    expect(BigNumber.isBigNumber(value) && value.isEqualTo("1.25")).toBe(true);
  });
});
