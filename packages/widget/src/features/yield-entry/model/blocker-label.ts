import type { TFunction } from "i18next";

import type { YieldEntryCtaBlocker } from "./yield-entry.ts";

/** The reason a yield action is unavailable replaces its verb on the button. */
export const blockerLabel = (
  blocker: YieldEntryCtaBlocker,
  symbol: string,
  t: TFunction
) => {
  switch (blocker) {
    case "AboveMaximum":
      return t("details.cta_blocker.above_maximum");
    case "BelowMinimum":
      return t("details.cta_blocker.below_minimum");
    case "EnterAmount":
      return t("details.cta_blocker.enter_amount");
    case "InsufficientBalance":
      return t("details.cta_blocker.insufficient_token", { symbol });
    case "SelectProvider":
      return t("details.cta_blocker.select_provider");
    case "SelectValidator":
      return t("details.cta_blocker.select_validator");
    case "VerifyIdentity":
      return t("details.cta_blocker.verify_identity");
    case "YieldClosed":
      return t("details.cta_blocker.yield_closed");
  }
};
