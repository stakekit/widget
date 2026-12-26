import type { TFunction } from "i18next";

import type { YieldEntryCta, YieldEntryCtaBlocker } from "./yield-entry.ts";

/** The reason a yield action is unavailable replaces its verb on the button. */
export const blockerLabel = (
  blocker: YieldEntryCtaBlocker,
  symbol: string,
  t: TFunction
) => {
  switch (blocker) {
    case "AboveMaximum":
      return t("details.cta_blocker.above_maximum");
    case "BalanceUnavailable":
      return t("borrow.balance_unavailable");
    case "BelowMinimum":
      return t("details.cta_blocker.below_minimum");
    case "EnterAmount":
      return t("details.cta_blocker.enter_amount");
    case "InsufficientBalance":
      return t("details.cta_blocker.insufficient_token", { symbol });
    case "PositionUnavailable":
      return t("borrow.position_unavailable");
    case "SelectProvider":
      return t("details.cta_blocker.select_provider");
    case "SelectValidator":
      return t("details.cta_blocker.select_validator");
    case "TooManyValidators":
      return t("details.cta_blocker.too_many_validators");
    case "VerifyIdentity":
      return t("details.cta_blocker.verify_identity");
    case "WalletUnsupported":
      return t("details.cta_blocker.wallet_unsupported");
    case "YieldClosed":
      return t("details.cta_blocker.yield_closed");
  }
};

/** The second action beside a blocked button, when reading again may unblock it. */
export const blockerRetry = <M>(cta: YieldEntryCta, t: TFunction, onPress: M) =>
  cta._tag === "Submit" &&
  (cta.blocker === "BalanceUnavailable" ||
    cta.blocker === "PositionUnavailable")
    ? { label: t("shared.retry"), disabled: false, loading: false, onPress }
    : null;
