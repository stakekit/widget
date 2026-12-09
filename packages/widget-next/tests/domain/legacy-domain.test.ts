import { describe, expect, it } from "vitest";

import {
  fromBaseUnits,
  toBaseUnits,
} from "#legacy/domain/finance/base-units.ts";

// `#legacy/*` reads the old package's unchanged modules until cutover.
describe("#legacy/domain", () => {
  it("runs the old package's finance rules", () => {
    const amount = fromBaseUnits(1_234_567n, 6);

    expect(amount.toFixed()).toBe("1.234567");
    expect(toBaseUnits(amount.shiftedBy(-1), 6, "truncate")).toBe(123_456n);
    expect(toBaseUnits(amount.shiftedBy(-1), 6, "round")).toBe(123_457n);
  });
});
