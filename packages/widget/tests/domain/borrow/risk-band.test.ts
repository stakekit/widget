import BigNumber from "bignumber.js";
import { describe, expect, it } from "vitest";

import {
  classifyRiskBand,
  liquidationPriceDrop,
} from "../../../src/domain/borrow/risk-band.ts";

const band = ({
  healthFactor = null,
  ltv = null,
  maxLtv = null,
}: {
  readonly healthFactor?: string | null;
  readonly ltv?: string | null;
  readonly maxLtv?: string | null;
}) =>
  classifyRiskBand({
    healthFactor: healthFactor === null ? null : new BigNumber(healthFactor),
    ltv: ltv === null ? null : new BigNumber(ltv),
    maxLtv: maxLtv === null ? null : new BigNumber(maxLtv),
  });

describe("Borrow risk band", () => {
  it.each([
    ["2", "safe"],
    ["1.5", "safe"],
    ["1.4999", "caution"],
    ["1.1", "caution"],
    ["1.0999", "danger"],
    ["0.95", "danger"],
  ] as const)("reads a health factor of %s as %s", (healthFactor, expected) => {
    expect(band({ healthFactor })).toBe(expected);
  });

  it.each([
    ["0.5", "safe"],
    ["0.7199", "safe"],
    ["0.72", "caution"],
    ["0.8", "caution"],
    ["0.8001", "danger"],
    ["1", "danger"],
  ] as const)(
    "without a health factor, reads an LTV of %s against an 80%% max LTV as %s",
    (ltv, expected) => {
      expect(band({ ltv, maxLtv: "0.8" })).toBe(expected);
    }
  );

  it.each([
    // Zero-LTV collateral lowers max LTV and still protects the position.
    ["1.79", "0.45", "0.4", "safe"],
    ["2", "1.2", "0.8", "safe"],
    ["1.3", "0.4", "0.8", "caution"],
    ["1.05", "0.4", "0.8", "danger"],
    ["1.03", "0.92", "0.8", "danger"],
  ] as const)(
    "lets a health factor of %s alone decide, at LTV %s against max LTV %s",
    (healthFactor, ltv, maxLtv, expected) => {
      expect(band({ healthFactor, ltv, maxLtv })).toBe(expected);
    }
  );

  it("has no band without debt", () => {
    expect(band({ ltv: "0", maxLtv: "0.8" })).toBeNull();
    expect(band({})).toBeNull();
  });

  it("judges an LTV alone without a known max LTV only at 100%", () => {
    expect(band({ ltv: "0.95" })).toBe("safe");
    expect(band({ ltv: "1" })).toBe("danger");
  });
});

describe("Liquidation price drop", () => {
  it("is the share of collateral value that brings the health factor to 1", () => {
    expect(liquidationPriceDrop(new BigNumber("1.25")).toString()).toBe("0.2");
    expect(liquidationPriceDrop(new BigNumber("2")).toString()).toBe("0.5");
  });

  it("is zero at or below a health factor of 1", () => {
    expect(liquidationPriceDrop(new BigNumber("1")).isZero()).toBe(true);
    expect(liquidationPriceDrop(new BigNumber("0.9")).isZero()).toBe(true);
  });
});
