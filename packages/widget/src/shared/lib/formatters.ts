import type BigNumber from "bignumber.js";
import type { TFunction } from "i18next";

import { getTokenPriceInUSD } from "../../domain/finance/price.ts";
import type { Prices } from "../../domain/finance/prices.ts";
import type { Token } from "../../domain/token/token.ts";
import { formatUsd } from "./number-format.ts";

/** The country's name, or null when the code names none. */
export const formatCountryCode = ({
  language,
  countryCode,
}: {
  language: string;
  countryCode: string;
}): string | null => {
  try {
    return (
      new Intl.DisplayNames([language], { type: "region" }).of(countryCode) ??
      null
    );
  } catch {
    // `of` throws a RangeError for a code that is no region's, such as "".
    return null;
  }
};

/** Several names in one sentence, such as "A, B, and C". */
export const formatList = (items: ReadonlyArray<string>, locale: string) =>
  new Intl.ListFormat(locale, { type: "conjunction" }).format(items);

/** The line naming the first provider, such as "via A + 2 more"; none without one. */
export const formatViaProviders = (
  names: ReadonlyArray<string>,
  t: TFunction
): string | undefined => {
  const [providerName] = names;
  if (providerName === undefined) return undefined;
  return names.length === 1
    ? t("positions.via", { providerName })
    : t("positions.via_more", { providerName, count: names.length - 1 });
};

export const getRewardTypeFormatted = (rewardType: string | undefined) => {
  switch (rewardType?.toLowerCase()) {
    case "apr":
      return "APR";

    case "apy":
      return "APY";

    default:
      return "";
  }
};

/** A token amount's USD value, such as "$2.42"; null when its price is unknown. */
export const formatTokenAmountInUSD = ({
  amount,
  locale,
  prices,
  token,
}: {
  amount: BigNumber;
  locale: string;
  prices: Prices | null;
  token: Token;
}): string | null => {
  if (!prices) return null;
  const inUSD = getTokenPriceInUSD({
    amount,
    prices,
    token,
  });

  return inUSD ? formatUsd(inUSD, locale) : null;
};

export const formatNetworkName = (network: string) =>
  network
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

/**
 * Title-cases snake_case / SCREAMING_SNAKE enum-like strings (e.g. "FOO_BAR" → "Foo Bar").
 * API enums such as pending action types can outpace the translation maps, so
 * this is their i18n `defaultValue`, never a raw translation key.
 */
export const humanizeEnumValue = (value: string): string =>
  value
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");

/** Sentence-cases snake_case / SCREAMING_SNAKE enum-like strings (e.g. "SET_OPERATOR" → "Set operator"). */
export const sentenceCaseEnumValue = (value: string): string => {
  const words = value.split("_").filter(Boolean).join(" ").toLowerCase();

  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const capitalizeFirstLetters = (text: string): string =>
  text
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
