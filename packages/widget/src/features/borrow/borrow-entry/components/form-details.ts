import type { Html } from "effect/ui/html";

import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import type { Market } from "../../../../domain/borrow/market.ts";
import type {
  RiskGateBlockReason,
  RiskGateWarning,
} from "../../../../domain/borrow/risk-gate.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import {
  Card,
  DetailList,
  DetailRow,
  Notice,
  Stack,
  Text,
} from "../../../../ui/index.ts";
import type { BorrowFormProjection } from "../model/borrow-entry.ts";
import { getBorrowDetailsModel } from "../model/details.ts";

const riskWarningKeys = {
  RiskCapacityExceeded: "borrow.form.validation.ltv",
  RiskUnavailable: "borrow.form.validation.risk_unavailable",
} as const satisfies Record<RiskGateWarning, string>;

/**
 * The form's projection under its amounts, and what the Risk Gate says
 * about it (ADR 0012): a block, a warning the user can still submit, or the
 * LTV note.
 */
export const borrowFormDetails = <M>(
  h: Html.H<M>,
  options: Readonly<{
    translator: Translator;
    hasAmounts: boolean;
    collateralToken: CollateralToken;
    market: Market;
    projection: BorrowFormProjection;
    riskBlock: RiskGateBlockReason | null;
    riskWarning: RiskGateWarning | null;
  }>
) => {
  const { t, language } = options.translator;
  const model = getBorrowDetailsModel({
    collateralToken: options.collateralToken,
    integration: null,
    locale: language,
    market: options.market,
    projection: options.projection,
    t,
  });
  const riskNote = () => {
    if (options.riskBlock !== null) {
      return Notice(h, {
        tone: "danger",
        title: t("borrow.risk_block.title"),
        body: t(`borrow.risk_block.${options.riskBlock}`),
      });
    }
    if (options.riskWarning !== null) {
      return Notice(h, {
        tone: "warning",
        body: t(riskWarningKeys[options.riskWarning]),
      });
    }
    return Notice(h, { tone: "neutral", body: t("borrow.form.ltv_note") });
  };

  return Stack(h, { gap: 16 }).children(
    Text(h, { variant: "heading", as: "h3" }).children(
      options.hasAmounts
        ? t("borrow.success_page.position.estimated")
        : t("borrow.form.details")
    ),
    Card(h, { padding: 16 }).children(
      DetailList(h).children(
        model.formRows.map((row) =>
          DetailRow(h, {
            label: row.label,
            value: row.value,
            tone: row.tone ?? "default",
            meter: row.meter,
            caption: row.caption,
            wrap: true,
          }).key(row.id)
        )
      )
    ),
    riskNote()
  );
};
