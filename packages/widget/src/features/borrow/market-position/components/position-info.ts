import type { Html } from "effect/ui/html";

import type { MarketPosition } from "../../../../domain/borrow/market-position.ts";
import type { RiskGateBlockReason } from "../../../../domain/borrow/risk-gate.ts";
import { toRepresentationNumber } from "../../../../domain/finance/exact.ts";
import type { WidgetConfig } from "../../../../services/config/widget-config-model.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import { formatAddress } from "../../../../shared/lib/general.ts";
import { formatPercent } from "../../../../shared/lib/number-format.ts";
import {
  AssetHeader,
  Button,
  Card,
  DetailList,
  DetailRow,
  Disclosure,
  ListRow,
  Meter,
  Notice,
  PositionSummary,
  Skeleton,
  Stack,
  Switch,
  Text,
} from "../../../../ui/index.ts";
import { formatLtv } from "../../../borrow-presentation/index.ts";
import { riskBandMeterTone } from "../../../borrow-transaction-flow/index.ts";
import { tokenLogo } from "../../../widget-instance/index.ts";
import {
  type BorrowPositionAction,
  type BorrowPositionDetailsModel,
  findBorrowCollateralToggleAction,
} from "../model/details.ts";

type CollateralItem = BorrowPositionDetailsModel["collateralItems"][number];

/** A collateral switch: its action, and why the Risk Gate blocks it. */
export type CollateralToggle = Readonly<{
  action: BorrowPositionAction;
  canSubmit: boolean;
  riskBlock: RiskGateBlockReason | null;
}>;

/**
 * The head of a market position's page: a 40px logo, the pair, who provides
 * it and its network. The risk shows in the summary under it, so no status.
 */
export const borrowPositionHeader = <M>(
  h: Html.H<M>,
  {
    configuration,
    translator: { t },
    model,
    position,
  }: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    model: BorrowPositionDetailsModel;
    position: MarketPosition;
  }>
) => {
  const providerLogo = position.integration.metadata.logoURI;
  return AssetHeader(h, {
    density: "compact",
    title: model.title,
    token: tokenLogo(configuration, model.headerToken),
    provider: {
      name: model.providerName,
      label: t("positions.via", { providerName: model.providerName, count: 1 }),
      ...(providerLogo ? { src: providerLogo } : {}),
    },
    details: [model.networkName],
  });
};

/**
 * Loan to value on a 0–100% scale, with the liquidation threshold marked,
 * in the position's risk band.
 */
const ltvGauge = <M>(
  h: Html.H<M>,
  { t, language }: Translator,
  { currentLtv, liquidationThreshold, riskBand }: BorrowPositionDetailsModel
) => {
  if (currentLtv === null) return null;
  const liquidationLabel =
    liquidationThreshold === null
      ? undefined
      : t("borrow.position_details.liquidation_at", {
          value: formatPercent(liquidationThreshold, language),
        });
  return Meter(h, {
    label: t("borrow.position_details.loan_to_value"),
    value: Math.min(100, toRepresentationNumber(currentLtv.multipliedBy(100))),
    valueText: formatLtv(currentLtv, language),
    tone: riskBand === null ? "accent" : riskBandMeterTone[riskBand],
    scale: {
      start: t("borrow.position_details.low_risk"),
      end: liquidationLabel,
    },
    marker:
      liquidationThreshold === null || liquidationLabel === undefined
        ? undefined
        : {
            value: toRepresentationNumber(
              liquidationThreshold.multipliedBy(100)
            ),
            label: liquidationLabel,
          },
  });
};

/**
 * What the position is worth: its net worth as the hero, its debt and health
 * factor beside it, and the loan to value gauge under them.
 */
export const borrowPositionSummary = <M>(
  h: Html.H<M>,
  translator: Translator,
  model: BorrowPositionDetailsModel
) =>
  PositionSummary(h, {
    label: translator.t("position_details.your_position"),
    value: model.summary.value,
    subvalue: model.summary.subvalue,
    metrics: model.summary.metrics,
    testId: "borrow-position-summary",
    content: ltvGauge(h, translator, model),
  });

/** Says the position is as last read, since its integration's read failed. */
export const borrowPositionNotUpToDate = <M>(
  h: Html.H<M>,
  { t }: Translator,
  onRetry: M
) =>
  Notice(h, {
    tone: "warning",
    title: t("positions.not_up_to_date"),
    body: t("position_details.not_up_to_date_body"),
    testId: "borrow-position-not-up-to-date",
    actions: [
      Button(h, { size: "sm", label: t("shared.retry"), onPress: onRetry }),
    ],
  });

/**
 * A position close to liquidation: the alert in its band's tone, and Repay,
 * the way out the position offers. Adding collateral to an open position is
 * not an action the Borrow API offers, so Repay is the only one.
 */
export const borrowPositionRiskAlert = <M>(
  h: Html.H<M>,
  {
    translator: { t },
    model,
    canRepay,
    onRepay,
  }: Readonly<{
    translator: Translator;
    model: BorrowPositionDetailsModel;
    canRepay: boolean;
    /** Takes the user to repaying: the page chooses Repay and its amount. */
    onRepay: M;
  }>
) =>
  model.riskAlert &&
  Notice(h, {
    tone: model.riskAlert.tone,
    title: model.riskAlert.title,
    body: model.riskAlert.body,
    testId: "borrow-position-risk-alert",
    actions: canRepay
      ? [
          Button(h, {
            size: "sm",
            variant: "primary",
            label: t("borrow.position_details.actions.repay"),
            onPress: onRepay,
          }),
        ]
      : [],
  });

/**
 * A collateral's row; with a switch where the position offers one. Toggling
 * starts the action's Review instead of applying at once; a toggle the Risk
 * Gate blocks cannot start Review, so it renders disabled with why. A supply
 * that can't be withdrawn here says so.
 */
const collateralRow = <M>(
  h: Html.H<M>,
  { t }: Translator,
  item: CollateralItem,
  toggle: CollateralToggle | null,
  onToggle: (action: BorrowPositionAction) => M
) => {
  const note = () => {
    if (item.withdrawUnavailable !== null) {
      return { text: item.withdrawUnavailable, tone: "warning" } as const;
    }
    return toggle?.riskBlock == null
      ? undefined
      : ({
          text: t(
            `borrow.position_details.validation.collateral_toggle_risk.${toggle.riskBlock}`
          ),
          tone: "danger",
        } as const);
  };
  return ListRow(h, {
    title: item.label,
    subtitle: item.supplyRate,
    value: item.balance,
    subvalue: item.balanceUsd,
    trailing:
      toggle &&
      Switch(h, {
        checked: item.isCollateral,
        onChange: () => onToggle(toggle.action),
        label: toggle.action.label,
        labelHidden: true,
        disabled: !toggle.canSubmit,
        testId: `borrow-collateral-toggle__${toggle.action.type}`,
      }),
    note: note(),
  }).key(item.id);
};

/**
 * Everything past the summary, open at first: the collateral with its
 * switches, then the borrowed amount, the market's terms and the pool's
 * address.
 */
export const borrowPositionDetails = <M>(
  h: Html.H<M>,
  {
    translator,
    model,
    position,
    actions,
    toggleOf,
    open,
    onOpenChange,
    onToggle,
  }: Readonly<{
    translator: Translator;
    model: BorrowPositionDetailsModel;
    position: MarketPosition;
    actions: ReadonlyArray<BorrowPositionAction>;
    /** A switch's state from its action's form. */
    toggleOf: (action: BorrowPositionAction) => CollateralToggle;
    open: boolean;
    onOpenChange: (open: boolean) => M;
    onToggle: (action: BorrowPositionAction) => M;
  }>
) => {
  const { t } = translator;
  const collateral =
    model.collateralItems.length > 0 &&
    Stack(h, { gap: 8 }).children(
      Text(h, { variant: "label", tone: "muted" }).children(
        t("borrow.position_details.collateral_list")
      ),
      model.collateralItems.map((item) => {
        const action = findBorrowCollateralToggleAction({ actions, item });
        return collateralRow(
          h,
          translator,
          item,
          action && toggleOf(action),
          onToggle
        );
      })
    );
  return Disclosure(h, {
    key: "borrow-position-details",
    framed: true,
    title: t("position_details.details"),
    testId: "borrow-position-details-disclosure",
    open,
    onOpenChange,
    content: Stack(h, { gap: 16 }).children(
      collateral,
      DetailList(h).children(
        model.detailRows.map((row) =>
          DetailRow(h, { label: row.label, value: row.value }).key(row.id)
        ),
        DetailRow(h, {
          label: t("borrow.details.pool_address"),
          value: formatAddress(position.market.poolAddress),
          copyable: {
            value: position.market.poolAddress,
            label: t("wallet_modal.copy_address"),
            copiedLabel: t("wallet_modal.copied"),
          },
        }).key("pool-address")
      )
    ),
  });
};

/** The position's actions column while it loads: header, then actions. */
export const borrowPositionActionsSkeleton = <M>(h: Html.H<M>) =>
  Stack(h, { gap: 24 })
    .attr("aria-busy", "true")
    .children(
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        Skeleton(h, { shape: "circle", size: "lg" }),
        Stack(h, { gap: 4, grow: true }).children(
          Skeleton(h, { shape: "line", width: "half" }),
          Skeleton(h, { shape: "line", width: "threeQuarters" })
        )
      ),
      Stack(h, { gap: 16 }).children(
        Stack(h, { direction: "row", gap: 8 }).children(
          [0, 1].map((index) =>
            Stack(h, { grow: true })
              .key(`tab-${index}`)
              .children(Skeleton(h, { shape: "rect", height: "sm" }))
          )
        ),
        Card(h, { padding: 16 }).children(
          Stack(h, { gap: 8 }).children(
            Skeleton(h, { shape: "line", width: "quarter" }),
            Skeleton(h, { shape: "line", width: "half" })
          )
        )
      )
    );

/** The position's column while it loads: summary, then details. */
export const borrowPositionInfoSkeleton = <M>(
  h: Html.H<M>,
  { t }: Translator
) =>
  Stack(h, { gap: 16 })
    .attr("aria-busy", "true")
    .children(
      PositionSummary(h, {
        loading: true,
        label: t("position_details.your_position"),
        value: "",
        metrics: [
          { label: t("borrow.position_details.debt"), value: "" },
          { label: t("borrow.position_details.health_factor"), value: "" },
        ],
        content: Skeleton(h, { shape: "line" }),
      }),
      Skeleton(h, { shape: "line", width: "quarter" })
    );
