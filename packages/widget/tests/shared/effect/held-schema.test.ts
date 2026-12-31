import BigNumber from "bignumber.js";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { Decimal } from "../../../src/domain/finance/scalars.ts";
import { held, opaque } from "../../../src/shared/effect/held-schema.ts";

/**
 * Effect UI's DevTools encode values through their Schemas' JSON form
 * (`Schema.toCodecJson`); a held value or runtime handle must have one, or
 * the DevTools show a placeholder and log "failed to encode".
 */
type Service = { readonly run: () => void };
const isService = (value: unknown): value is Service =>
  typeof value === "object" && value !== null && "run" in value;

describe("an opaque runtime handle", () => {
  const Handle = opaque("Service", isService);
  const Json = Schema.toCodecJson(Schema.Struct({ service: Handle }));

  it("encodes as its label", () => {
    expect(Schema.encodeUnknownSync(Json)({ service: { run() {} } })).toEqual({
      service: "<Service>",
    });
  });

  it("never decodes from its label", () => {
    expect(() =>
      Schema.decodeUnknownSync(Json)({ service: "<Service>" })
    ).toThrow("<Service> is a runtime handle");
  });

  it("still rejects what its guard rejects", () => {
    expect(Schema.is(Handle)({})).toBe(false);
  });
});

describe("a held value", () => {
  type Amount = { readonly value: BigNumber; readonly positive: true };
  const Held = held(
    "Amount",
    (value): value is Amount =>
      typeof value === "object" &&
      value !== null &&
      "positive" in value &&
      value.positive === true,
    Schema.Struct({ value: Decimal, positive: Schema.Boolean })
  );
  const Json = Schema.toCodecJson(Held);

  it("encodes as its Schema's JSON form", () => {
    expect(
      Schema.encodeUnknownSync(Json)({
        value: new BigNumber("1.5"),
        positive: true,
      })
    ).toEqual({ value: "1.5", positive: true });
  });

  it("decodes back through its Schema", () => {
    const decoded = Schema.decodeUnknownSync(Json)({
      value: "2",
      positive: true,
    });
    expect(decoded.value.isEqualTo(2)).toBe(true);
  });

  it("decodes only what its guard accepts, of its wider Schema", () => {
    expect(() =>
      Schema.decodeUnknownSync(Json)({ value: "2", positive: false })
    ).toThrow();
  });
});
