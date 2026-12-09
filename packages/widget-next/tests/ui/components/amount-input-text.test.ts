import { describe, expect, it } from "vitest";

import {
  type AmountSeparators,
  deleteForwardPastGroup,
  dropFractionDigits,
  isMisgroupedPaste,
  isOtherDecimalSeparator,
  regroupAmountText,
  regroupedCaret,
  toAmountText,
  toDecimalString,
} from "../../../src/ui/components/amount-input-text.ts";

const english: AmountSeparators = { decimal: ".", group: "," };
const german: AmountSeparators = { decimal: ",", group: "." };
const french: AmountSeparators = { decimal: ",", group: "\u202F" };

describe("toDecimalString", () => {
  it("reads typed text as a plain decimal string, digit for digit", () => {
    const typed = "123,456,789,012,345,678,901.123456789012345678901";
    expect(toDecimalString(typed, english)).toBe(
      "123456789012345678901.123456789012345678901"
    );
    expect(toDecimalString("1.234,5", german)).toBe("1234.5");
    expect(toDecimalString("12 345,06", french)).toBe("12345.06");
  });

  it("holds no amount until a digit is typed", () => {
    expect(toDecimalString("", english)).toBeNull();
    expect(toDecimalString(".", english)).toBeNull();
    expect(toDecimalString(".5", english)).toBe("0.5");
    expect(toDecimalString("5.", english)).toBe("5");
  });
});

describe("toAmountText", () => {
  it("shows a decimal string in the language's separators", () => {
    expect(toAmountText("1234567.89", english, true)).toBe("1,234,567.89");
    expect(toAmountText("1234567.89", german, true)).toBe("1.234.567,89");
    expect(toAmountText("1234567.89", english, false)).toBe("1234567.89");
    expect(toAmountText("123", english, true)).toBe("123");
  });
});

describe("regroupAmountText", () => {
  it("regroups the integer part and keeps the fraction as typed", () => {
    expect(regroupAmountText("1,2345", english)).toBe("12,345");
    expect(regroupAmountText("1234567.50", english)).toBe("1,234,567.50");
    expect(regroupAmountText("1234.", english)).toBe("1,234.");
    expect(regroupAmountText("", english)).toBe("");
  });

  it("refuses text that is no amount", () => {
    expect(regroupAmountText("12a", english)).toBeNull();
    expect(regroupAmountText("1.2.3", english)).toBeNull();
    expect(regroupAmountText("01", english)).toBeNull();
    expect(regroupAmountText("1.2,3", english)).toBeNull();
  });

  it("accepts any space a space-grouped language is typed with", () => {
    expect(regroupAmountText("12 345", french)).toBe("12\u202F345");
    expect(regroupAmountText("12\u00A0345,5", french)).toBe("12\u202F345,5");
  });
});

describe("regroupedCaret", () => {
  it("keeps the caret after the same digits once regrouped", () => {
    // "1,234" with "5" typed after the "1": "15,234", caret after the 5.
    expect(regroupedCaret("15,234", 2, "15,234", english)).toBe(2);
    // "15,234" with "6" typed after the 5: "156,234" regrouped.
    expect(regroupedCaret("156,234", 3, "156,234", english)).toBe(3);
    // "1,234" plus a "5" at the end: "1,2345" becomes "12,345".
    expect(regroupedCaret("1,2345", 6, "12,345", english)).toBe(6);
    expect(regroupedCaret("5", 0, "5", english)).toBe(0);
  });
});

describe("dropFractionDigits", () => {
  it("drops trailing fraction digits, rounding down", () => {
    expect(dropFractionDigits("12,345.5705551", english, 3)).toBe(
      "12,345.5705"
    );
    expect(dropFractionDigits("12,345.57", english, 2)).toBe("12,345");
    expect(dropFractionDigits("12,345", english, 2)).toBe("12,345");
    expect(dropFractionDigits("12,345.57", english, 0)).toBe("12,345.57");
  });

  it("never drops an amount below one to zero", () => {
    expect(dropFractionDigits("0.000123", english, 6)).toBe("0.0001");
  });
});

describe("isOtherDecimalSeparator", () => {
  it("spots a group separator followed by one or two digits", () => {
    expect(isOtherDecimalSeparator("123,45", english)).toBe(true);
    expect(isOtherDecimalSeparator("123,4", english)).toBe(true);
    expect(isOtherDecimalSeparator("1,234", english)).toBe(false);
    expect(isOtherDecimalSeparator("1,23.5", english)).toBe(false);
    expect(isOtherDecimalSeparator("123 45", french)).toBe(false);
  });
});

describe("isMisgroupedPaste", () => {
  it("refuses an integer part grouped other than in threes", () => {
    expect(isMisgroupedPaste("123,4567", english)).toBe(true);
    expect(isMisgroupedPaste("1,234", english)).toBe(false);
    expect(isMisgroupedPaste("1234", english)).toBe(false);
    expect(isMisgroupedPaste("12 34", french)).toBe(false);
  });
});

describe("deleteForwardPastGroup", () => {
  it("deletes the digit after a group separator Delete removed", () => {
    expect(deleteForwardPastGroup("1,234", "1234", 1, english)).toBe("134");
  });

  it("leaves any other forward delete as it is", () => {
    expect(deleteForwardPastGroup("1,234", "1,34", 2, english)).toBe("1,34");
  });
});
