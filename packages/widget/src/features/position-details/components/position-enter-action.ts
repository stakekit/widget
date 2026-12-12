import { tokenString } from "../../../domain/token/token.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import { formatTokenAmount } from "../../../shared/lib/number-format.ts";
import { PickerTrigger, SelectSheet, Stack } from "../../../ui/index.ts";
import { campaignFooterNote } from "../../campaigns/views.ts";
import { tokenLogo } from "../../widget-instance/index.ts";
import { PageCtaButton, type PageCta } from "../../widget-shell/views.ts";
import {
  blockerLabel,
  type EntryBalanceReveal,
  type YieldEntryContext,
} from "../../yield-entry/index.ts";
import {
  EntryAmountPanel,
  TronResourceSelection,
} from "../../yield-entry/views.ts";
import { getYieldTypeLabels } from "../../yield-presentation/index.ts";
import { MetaInfo } from "../../yield-summary/views.ts";
import { positionEnter } from "../model/position-enter.ts";
import type { PositionEnterInput } from "../model/position-enter.ts";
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
import type { PositionActionFacts } from "./position-details-source.ts";

export type EntryQueries = Omit<
  YieldEntryContext["queries"],
  "positions" | "campaignRewards"
> &
  Readonly<{
    tokenBalances?: NonNullable<PositionEnterInput["tokenBalances"]>;
  }>;

/** Query arguments, view and submission use the same top-up projection. */
export const entryFor = identityMemo(
  (
    queries: EntryQueries,
    form: PositionEnterInput["form"],
    position: Pick<
      PositionActionFacts,
      "integration" | "balances" | "campaign" | "entryReads"
    >,
    wallet: YieldEntryContext["wallet"],
    configuration: YieldEntryContext["configuration"],
    blocking: boolean,
    loading: boolean
  ) => {
    const { integration, balances, campaign, entryReads } = position;
    if (!integration?.status.enter) return null;
    return positionEnter({
      integration,
      balances,
      form,
      tokenBalances: queries.tokenBalances,
      // Effect UI exposes query results as inherited getters. Spreading them
      // loses the results; reading them eagerly can evaluate a query's own args.
      queries: {
        ...entryReads,
        get revealed() {
          return queries.revealed;
        },
        get entryPrices() {
          return queries.entryPrices;
        },
        get feeSimulation() {
          return queries.feeSimulation;
        },
        get reserveSimulation() {
          return queries.reserveSimulation;
        },
      },
      wallet,
      configuration,
      kyc: { blocking, loading },
      campaign,
    });
  }
);

type EnterView = AmountView &
  Readonly<{
    projection: ReturnType<typeof entryFor>;
    controls: Readonly<{
      enterTokensOpen: boolean;
      tokenReveal: typeof EntryBalanceReveal.Type;
      balanceExpanded: boolean;
      tronOpen: boolean;
    }>;
  }>;

/** The form entering the position further: an amount, then Review. */
export const enterView = (h: H, input: EnterView) => {
  const {
    integration,
    ctaVariant,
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
          variant: ctaVariant,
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
          variant: ctaVariant,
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
    PageCtaButton(h, { cta }),
  ];
};
