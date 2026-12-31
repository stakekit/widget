/**
 * The text of an `AmountInput`, read and written exactly: as strings, never
 * through a JavaScript `number`, so no digit is lost (ADR 0006). An amount
 * leaves as a plain decimal string: ASCII digits and at most one `.`, such as
 * `"1234.5"`.
 */

/** The decimal and grouping separators of the Widget's language. */
export type AmountSeparators = {
  readonly decimal: string;
  readonly group: string;
};

// Limit the actual amount, not its display. A native maxlength truncates a
// paste before validation and charges every automatic group against the limit.
const maxLength = 79;

const plainText = (text: string, { decimal, group }: AmountSeparators) =>
  text.replaceAll(group, "").replace(decimal, ".");

const asciiDigits = (text: string) =>
  text.replace(/[０-９．，]/gu, (character) =>
    String.fromCharCode(character.charCodeAt(0) - 0xfee0)
  );

/**
 * A clipboard number is independent of the field's existing punctuation.
 * Accept only complete groups, all with the same separator. A lone comma
 * or dot followed by three digits could also be grouping: only the user's
 * decimal mark wins that tie. `0.123` cannot be grouped, in any language.
 */
const pastedAmount = (clipboard: string, { decimal }: AmountSeparators) => {
  const trimmed = clipboard.trim();
  if (trimmed.length > maxLength + Math.floor((maxLength - 1) / 3)) return null;
  const text = asciiDigits(trimmed).replace(/[\u00A0\u202F]/gu, " ");
  if (/^\d+$/u.test(text)) return text;
  const plain = /^(\d*)([.,])(\d+)$/u.exec(text);
  if (plain) {
    const [, whole = "", mark, fraction = ""] = plain;
    if (
      mark !== decimal &&
      /^[1-9]\d{0,2}$/u.test(whole) &&
      fraction.length === 3
    ) {
      return null;
    }
    return `${whole}.${fraction}`;
  }

  const grouped = /^[1-9]\d{0,2}([., ])\d{3}(?:\1\d{3})*(?:([.,])\d+)?$/u.exec(
    text
  );
  const group = grouped?.[1];
  if (group === undefined || group === grouped?.[2]) return null;
  return text.replaceAll(group, "").replace(",", ".");
};

/**
 * Shows a decimal string in the language's separators, with the integer part
 * grouped in threes when `grouped`.
 */
export const toAmountText = (
  value: string,
  separators: AmountSeparators,
  grouped: boolean
) => {
  const [integer = "", fraction] = value.split(".");
  const shownInteger = grouped
    ? integer.replace(/\B(?=(\d{3})+$)/gu, separators.group)
    : integer;

  return fraction === undefined
    ? shownInteger
    : `${shownInteger}${separators.decimal}${fraction}`;
};

/**
 * Replace the selected range, stripping only formatting that was already
 * in the field. Old groups may now be on the fractional side of a newly
 * inserted decimal. Count positions in plain text before regrouping.
 */
const replaceAmount = (
  previous: string,
  start: number,
  end: number,
  inserted: string,
  separators: AmountSeparators
) => {
  const before = plainText(previous.slice(0, start), separators);
  const after = plainText(previous.slice(end), separators);
  const raw = before + inserted + after;
  // Deleting the first digit of e.g. 1,005 must not trap the user on 005.
  const plain = inserted === "" ? raw.replace(/^0+(?=\d)/u, "") : raw;
  if (!/^(?:0|[1-9]\d*)?(?:\.\d*)?$/u.test(plain)) return null;
  if (
    plain.length > maxLength &&
    plain.length >= plainText(previous, separators).length
  ) {
    return null;
  }
  const text = toAmountText(plain, separators, true);
  const amount = plain.endsWith(".") ? plain.slice(0, -1) : plain;
  const value = amount.startsWith(".") ? `0${amount}` : amount;

  // A caret at a group boundary goes immediately after the preceding digit.
  let caret = Math.max(0, plain.length - after.length);
  for (let i = 0; i < caret; i++) {
    if (text[i] === separators.group) caret++;
  }
  return { text, value, caret };
};

export const pasteAmount = (
  previous: string,
  {
    text,
    start,
    end,
  }: { readonly text: string; readonly start: number; readonly end: number },
  separators: AmountSeparators
) => {
  const inserted = pastedAmount(text, separators);
  return inserted === null
    ? null
    : replaceAmount(previous, start, end, inserted, separators);
};

/**
 * The native caret ends the inserted text. Everything to its right is the
 * old suffix; the common prefix to its left tells us what was replaced.
 * A decimal key is always intentional, including on a keyboard whose
 * language differs from the Widget's. An undo or redo restores text the field
 * already formatted, and may select it, so its whole text is read instead.
 */
export const typeAmount = (
  previous: string,
  {
    value,
    inputType,
    caret,
    composition,
  }: {
    readonly value: string;
    readonly inputType: string;
    readonly caret: number;
    readonly composition?: string | undefined;
  },
  separators: AmountSeparators
) => {
  if (inputType.startsWith("history")) {
    const restored = plainText(value, separators);
    return replaceAmount(previous, 0, previous.length, restored, separators);
  }
  const end = previous.length - (value.length - caret);
  if (end < 0 || !previous.endsWith(value.slice(caret))) return null;
  if (inputType.startsWith("delete")) {
    if (end === caret + 1 && previous[caret] === separators.group) {
      if (inputType === "deleteContentForward") {
        return replaceAmount(previous, caret, end + 1, "", separators);
      }
      if (inputType === "deleteContentBackward") {
        return replaceAmount(previous, caret - 1, end, "", separators);
      }
    }
    return replaceAmount(previous, caret, end, "", separators);
  }
  // The newly inserted key isn't part of the prefix, even if it happens
  // to match a selected group. IMEs can commit several characters at once.
  const limit = inputType.startsWith("insert")
    ? caret - (composition?.length ?? 1)
    : caret;
  let start = 0;
  while (start < end && start < limit && previous[start] === value[start])
    start++;
  const fragment = value.slice(start, caret);
  const inserted =
    fragment.length > 1
      ? pastedAmount(fragment, separators)
      : asciiDigits(fragment).replace(",", ".");
  return inserted === null
    ? null
    : replaceAmount(previous, start, end, inserted, separators);
};

/**
 * An amount's text with its last `count` fraction digits dropped, which
 * rounds it down; the decimal separator goes with the last of them.
 */
export const dropFractionDigits = (
  text: string,
  separators: AmountSeparators,
  count: number
) => {
  const [integer = "", fraction] = text.split(separators.decimal);
  if (count <= 0 || fraction === undefined) return text;

  // An amount below one keeps its first non-zero digit, so it never reads 0.
  const significant = /[1-9]/u.test(integer)
    ? 0
    : fraction.search(/[1-9]/u) + 1;
  const kept = fraction.slice(
    0,
    Math.max(significant, fraction.length - count)
  );
  return kept === "" ? integer : `${integer}${separators.decimal}${kept}`;
};
