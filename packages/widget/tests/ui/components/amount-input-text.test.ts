import { describe, expect, it } from "vitest";

import {
  type AmountSeparators,
  dropFractionDigits,
  pasteAmount,
  toAmountText,
  typeAmount,
} from "../../../src/ui/components/amount-input-text.ts";

const english: AmountSeparators = { decimal: ".", group: "," };
const german: AmountSeparators = { decimal: ",", group: "." };
const french: AmountSeparators = { decimal: ",", group: "\u202F" };

describe("pasteAmount", () => {
  const paste = (text: string, separators = english) =>
    pasteAmount("", { text, start: 0, end: 0 }, separators);

  it.each([
    ["  1,234,567.8900 ", "1234567.8900"],
    ["1.234.567,8900", "1234567.8900"],
    ["1,234,567", "1234567"],
    ["1.234.567", "1234567"],
    ["12 345,06", "12345.06"],
    ["12\u00a0345.06", "12345.06"],
    ["12\u202f345,06", "12345.06"],
    ["12\u202f345", "12345"],
    ["123,45", "123.45"],
    ["123,4567", "123.4567"],
    ["0.123", "0.123"],
    ["0,001", "0.001"],
    ["1234,567", "1234.567"],
    [",5", "0.5"],
    [
      "123,456,789,012,345,678,901.123456789012345678901",
      "123456789012345678901.123456789012345678901",
    ],
  ])("reads %s without guessing the source locale", (text, value) => {
    expect(paste(text, english)?.value).toBe(value);
    expect(paste(text, french)?.value).toBe(value);
  });

  it("only resolves a three-digit ambiguity in favor of the active decimal", () => {
    expect(paste("1.234", english)?.value).toBe("1.234");
    expect(paste("1.234", french)).toBeNull();
    expect(paste("1,234", french)?.value).toBe("1.234");
    expect(paste("1,234", english)).toBeNull();
  });

  it.each([
    "12 34",
    "1  234",
    "1234 567",
    "1,23.45",
    "1.234.56",
    "1,234,12",
    "0 000,5",
    "1,234 567",
    "1 234,567.89",
    "12.3,4",
    "1,23,456",
    "12\n34",
    "12e3",
    "+10",
    "-10",
    "12 ETH",
    "01",
    ".",
    "1.",
    "",
    "1".repeat(80),
  ])("refuses malformed or oversized %s as a whole", (text) => {
    expect(paste(text, english)).toBeNull();
    expect(paste(text, french)).toBeNull();
  });

  it("does not charge automatic groups against the precision limit", () => {
    const n = "9".repeat(79);
    expect(paste(n)?.value).toBe(n);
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

describe("typeAmount", () => {
  const type = (value: string) =>
    typeAmount(
      "",
      { value, caret: value.length, inputType: "insertText" },
      english
    );

  it("distinguishes a decimal draft from the amount it represents", () => {
    expect(type(".")).toEqual({ value: "", text: ".", caret: 1 });
    expect(type(".5")?.value).toBe("0.5");
    expect(
      typeAmount(
        "5",
        { value: "5,", inputType: "insertText", caret: 2 },
        english
      )
    ).toEqual({ value: "5", text: "5.", caret: 2 });
  });

  it("keeps a new decimal even when existing groups now fall after it", () => {
    expect(
      typeAmount(
        "1,234,567",
        { value: "1,23,4,567", inputType: "insertText", caret: 5 },
        english
      )
    ).toEqual({ value: "123.4567", text: "123.4567", caret: 4 });
  });

  it("does not confuse a decimal key with the group it replaces", () => {
    expect(
      typeAmount(
        "1,234",
        { value: "1,4", inputType: "insertText", caret: 2 },
        english
      )
    ).toEqual({ value: "1.4", text: "1.4", caret: 2 });
  });

  it("allows deleting through groups even when zeros are exposed", () => {
    expect(
      typeAmount(
        "1,005",
        { value: "1005", inputType: "deleteContentBackward", caret: 1 },
        english
      )
    ).toEqual({ value: "5", text: "5", caret: 0 });
  });

  it("reads the whole text an undo or redo restores", () => {
    // The browser selects what it restores, so the caret can start the text.
    expect(
      typeAmount(
        "",
        { value: "50", inputType: "historyUndo", caret: 0 },
        english
      )?.value
    ).toBe("50");
    // The restored group is formatting, not a decimal key.
    expect(
      typeAmount(
        "1",
        { value: "1,234", inputType: "historyUndo", caret: 5 },
        english
      )
    ).toEqual({ value: "1234", text: "1,234", caret: 5 });
    expect(
      typeAmount(
        "1.234,5",
        { value: "", inputType: "historyRedo", caret: 0 },
        german
      )?.value
    ).toBe("");
  });

  it("refuses text that is no amount", () => {
    expect(type("12a")).toBeNull();
    expect(type("1.2.3")).toBeNull();
    expect(type("01")).toBeNull();
    expect(type("1.2,3")).toBeNull();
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
