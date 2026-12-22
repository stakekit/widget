import { tokenString } from "../../../domain/token/token.ts";
import { formatTokenAmount } from "../../../shared/lib/number-format.ts";
import { PickerTrigger, SelectSheet, Stack } from "../../../ui/index.ts";
import { campaignFooterNote } from "../../campaigns/views.ts";
import { tokenLogo } from "../../widget-instance/index.ts";
import { PageCtaButton, type PageCta } from "../../widget-shell/views.ts";
import { blockerLabel, blockerRetry } from "../../yield-entry/index.ts";
import {
  EntryAmountPanel,
  TronResourceSelection,
} from "../../yield-entry/views.ts";
import { getYieldTypeLabels } from "../../yield-presentation/index.ts";
import { MetaInfo } from "../../yield-summary/views.ts";
import { getPricedFiat } from "../model/priced-fiat.ts";
import {
  PositionActionsMessage as Msg,
  type H,
  reviewIntent,
} from "./position-action-message.ts";
import {
  positionImpact,
  type AmountView,
  positionKyc,
} from "./position-amount.ts";
import type { EnterControls, enterOf } from "./position-enter-state.ts";

type EnterView = AmountView &
  Readonly<{
    projection: ReturnType<typeof enterOf>;
    controls: typeof EnterControls.Type;
  }>;

/** The form entering the position further: an amount, then Review. */
export const enterView = (h: H, input: EnterView) => {
  const {
    integration,
    translator,
    configuration,
    projection,
    controls,
    position,
  } = input;
  const { t, language: locale } = translator;
  if (!projection) return null;
  const {
    entry: { form: enter },
    tokenOptions,
  } = projection;
  const {
    symbol,
    validation: { errors, submitted },
  } = enter;
  const { campaign, rate } = position;
  const { name: _, ...logo } = tokenLogo(configuration, enter.token);
  const tokenTrigger =
    tokenOptions.length > 1
      ? Stack(h).children(
          PickerTrigger(h, {
            label: symbol,
            logo,
            testId: "position-details-stake-token",
            pickerKey: "enter-token-sheet",
            onPress: Msg.OpenedEnterTokens(),
          }),
          SelectSheet(h, {
            key: "enter-token-sheet",
            title: t("select_token.title"),
            closeLabel: t("shared.close"),
            listLabel: t("select_token.title"),
            open: controls.enterTokensOpen,
            onClose: Msg.ClosedEnterTokens(),
            options: tokenOptions.map((option) => ({
              id: tokenString(option.token),
              title: option.token.symbol,
              subtitle: option.token.name,
              logo: tokenLogo(configuration, option.token),
              testId: `position-details-stake-token-${option.token.symbol}`,
              value: option.amount?.isGreaterThan(0)
                ? formatTokenAmount(option.amount, locale, "down")
                : undefined,
            })),
            selectedId: tokenString(enter.token),
            onSelect: (id) => Msg.SelectedEnterToken({ id }),
            testIds: {
              container: "select-modal__container",
              title: "select-modal__title",
            },
          })
        )
      : PickerTrigger(h, { label: symbol, logo, readOnly: true });
  const cta = ((): PageCta<Msg> => {
    const yieldLabel = getYieldTypeLabels(integration, t).cta;
    switch (enter.cta._tag) {
      case "Hidden":
        return null;
      case "AddLedgerAccount":
        return {
          disabled: enter.cta.disabled,
          loading: enter.cta.loading,
          label: t("init.ledger_add_account"),
          onPress: Msg.PressedEnter(),
        };
      case "ConnectWallet":
      case "Submit":
        return {
          disabled: enter.cta.disabled,
          loading: enter.cta.loading,
          label:
            enter.cta._tag === "Submit" && enter.cta.blocker
              ? blockerLabel(enter.cta.blocker, symbol, t)
              : yieldLabel,
          onIntent:
            enter.submission._tag === "StartYieldFlow"
              ? reviewIntent
              : undefined,
          onPress: Msg.PressedEnter(),
        };
    }
  })();
  return [
    EntryAmountPanel(h, {
      key: "enter-amount",
      shrink: !configuration.disableResizingInputFontSize,
      label: t("shared.amount"),
      onChange: (value) => Msg.ChangedEnterAmount({ value }),
      entry: enter,
      translator,
      reveal: controls.tokenReveal,
      expanded: controls.balanceExpanded,
      fillFromBalance: false,
      warnBeforeTyping: false,
      onMax: Msg.PressedEnterMax(),
      onMin: Msg.PressedEnterMin(),
      onToggle: Msg.ToggledBalancePrecision(),
      onReveal: Msg.PressedRevealTokenBalance(),
      onHide: Msg.PressedHideTokenBalance(),
      token: tokenTrigger,
      ...getPricedFiat({
        amountUsd: enter.priceUsd,
        locale,
        status: enter.pricesStatus,
      }),
      testIds: {
        root: "position-details-enter-amount",
        minimum: "position-details-enter-min-button",
      },
    }),
    positionImpact(h, input, {
      action: {
        kind: "enter",
        campaign: campaign !== null,
        rate,
        addedYearly: enter.estimatedRewards?.yearly ?? null,
      },
      amount: enter.validation.hasErrors ? null : enter.amount,
      token: enter.token,
      yieldDto: integration,
    }),
    MetaInfo(h, {
      notes:
        campaign === null ? [] : [campaignFooterNote(campaign, translator)],
      loading: projection.balanceLoading,
      now: position.now,
      selectedStake: integration,
      selectedToken: enter.token,
      selectedValidators: [...enter.selectedValidators.values()],
      textSize: "small",
      translator,
    }),
    positionKyc.Notice(h, input.notice),
    TronResourceSelection(h, {
      selectedYield: integration,
      value: enter.tronResource,
      invalid: submitted && errors.tronResource,
      open: controls.tronOpen,
      onOpenChange: (open) => Msg.ChangedTronOpen({ open }),
      onSelect: (value) => Msg.SelectedTronResource({ value }),
      translator,
    }),
    PageCtaButton(h, {
      cta,
      secondary: blockerRetry(enter.cta, t, Msg.PressedRetryBalance()),
    }),
  ];
};
