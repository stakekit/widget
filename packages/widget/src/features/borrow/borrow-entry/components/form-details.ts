import type BigNumber from "bignumber.js";
import type { Html } from "effect/ui/html";

import type { Market } from "../../../../domain/borrow/market.ts";
import type { RiskGateBlockReason } from "../../../../domain/borrow/risk-gate.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import {
  Card,
  DetailList,
  DetailRow,
  Notice,
  Stack,
  Text,
} from "../../../../ui/index.ts";
import type { BorrowMarketWalletBalances } from "../../action-preparation/index.ts";
import type { BorrowFormProjection } from "../model/borrow-entry.ts";
import { getBorrowDetailsModel } from "../model/details.ts";

/**
 * The form's projection under its amounts, and what the Risk Gate says
 * about it (ADR 0012): a block, a warning the user can still submit, or the
 * LTV note.
 */
export const borrowFormDetails = <M>(
  h: Html.H<M>,
  options: Readonly<{
    translator: Translator;
    borrowAmount: BigNumber;
    collateralAmount: BigNumber;
    market: Market;
    projection: BorrowFormProjection;
    riskBlock: RiskGateBlockReason | null;
    riskWarning: boolean;
    walletBalances: BorrowMarketWalletBalances | null;
  }>
) => {
  const { t, language } = options.translator;
  const model = getBorrowDetailsModel({
    collateralToken:
      options.walletBalances?.selectedCollateralToken?.collateralToken ?? null,
    borrowAmount: options.borrowAmount,
    collateralAmount: options.collateralAmount,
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
    if (options.riskWarning) {
      return Notice(h, {
        tone: "warning",
        body: t("borrow.form.validation.ltv"),
      });
    }
    return Notice(h, { tone: "neutral", body: t("borrow.form.ltv_note") });
  };

  return Stack(h, { gap: 16 }).children(
    Text(h, { variant: "heading", as: "h3" }).children(
      t("borrow.form.details")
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
          }).key(row.id)
        )
      )
    ),
    riskNote()
  );
};
