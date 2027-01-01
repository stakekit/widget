import { describe, expect, it } from "vitest";

import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import {
  formatNetworkName,
  formatViaProviders,
  humanizeEnumValue,
} from "../../../src/shared/lib/formatters.ts";

describe("shared formatters", () => {
  it("formats network names", () => {
    expect(formatNetworkName("ethereum")).toBe("Ethereum");
    expect(formatNetworkName("arbitrum-one")).toBe("Arbitrum One");
  });

  it.each([
    [[], undefined, undefined],
    [["A"], "via A", "via A"],
    [["A", "B"], "via A + 1 more", "via A + 1 autre"],
    [["A", "B", "C"], "via A + 2 more", "via A + 2 autres"],
  ])("counts the providers it doesn't name, of %j", (names, en, fr) => {
    expect(formatViaProviders(names, standaloneTranslator("en").t)).toBe(en);
    expect(formatViaProviders(names, standaloneTranslator("fr").t)).toBe(fr);
  });

  it("humanizes enum-like values", () => {
    expect(humanizeEnumValue("block")).toBe("Block");
    expect(humanizeEnumValue("WITHDRAWAL_REQUEST")).toBe("Withdrawal Request");
    expect(humanizeEnumValue("FOO__BAR")).toBe("Foo Bar");
  });
});
