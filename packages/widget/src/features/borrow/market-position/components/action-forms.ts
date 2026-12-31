import type BigNumber from "bignumber.js";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { TokenAddress } from "../../../../domain/borrow/ids.ts";
import { toBorrowNetworkToken } from "../../../../domain/borrow/token.ts";
import type { WidgetConfig } from "../../../../services/config/widget-config-model.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../../shared/lib/number-format.ts";
import {
  Card,
  Checkbox,
  DetailRows,
  Notice,
  PickerTrigger,
  SelectSheet,
  Stack,
  Text,
} from "../../../../ui/index.ts";
import { getBorrowImpact } from "../../../borrow-transaction-flow/index.ts";
import { tokenLogo } from "../../../widget-instance/index.ts";
import { PageCtaButton } from "../../../widget-shell/views.ts";
import type {
  BorrowRepayActionContext,
  BorrowWithdrawActionContext,
} from "../../action-preparation/index.ts";
import { borrowAmountField } from "../../amount-input/views.ts";
import type {
  BorrowPositionActionFormWarning,
  BorrowRepayFormView,
  BorrowWithdrawFormView,
} from "../model/action-form.ts";

const warningTranslationKeys = {
  repayDebt: "borrow.position_details.validation.repay_debt",
  repayMinimum: "borrow.position_details.validation.repay_minimum",
  walletBalance: "borrow.position_details.validation.wallet_balance",
  withdrawBalance: "borrow.position_details.validation.withdraw_balance",
  withdrawLtv: "borrow.position_details.validation.withdraw_ltv",
  withdrawRisk: "borrow.position_details.validation.withdraw_risk",
} as const satisfies Record<BorrowPositionActionFormWarning, string>;

/** The same estimate and risk band as Review, or what the form still needs. */
const actionImpact = <M>(
  h: Html.H<M>,
  { t, language: locale }: Translator,
  { preparation, amount }: BorrowRepayFormView | BorrowWithdrawFormView
) => {
  if (preparation._tag === "Idle") {
    const reason = () => {
      if (amount.gt(0)) return t("borrow.amount_too_small");
      return preparation.projection._tag === "Repay"
        ? t("borrow.enter_repayment")
        : t("borrow.enter_withdrawal");
    };
    return Text(h, { as: "p", variant: "caption", tone: "muted" }).children(
      reason()
    );
  }
  const impact = getBorrowImpact({
    summary: preparation.review.summary,
    locale,
    t,
  });
  return Card(h, { padding: 16 }).children(
    Stack(h, { gap: 12 }).children(
      Text(h, { as: "h3", variant: "heading" }).children(impact.heading),
      DetailRows(h, { rows: impact.rows })
    )
  );
};

/**
 * A position action's amount. Balances carry only a symbol, not a token, so
 * the accessory names the symbol unless the form chooses a token. The field
 * is labelled Amount: the selected action's tab names the verb.
 */
const actionAmount = <M>(
  h: Html.H<M>,
  options: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    amount: BigNumber;
    balanceLabel: string;
    disabled?: boolean;
    focusRequest?: number;
    onAmountChange: (amount: BigNumber) => M;
    max?: Readonly<{ onPress: M; disabled: boolean }> | undefined;
    tokenSelector?: View.Input<M> | undefined;
    tokenSymbol: string;
    usdValue: BigNumber;
    warning: BorrowPositionActionFormWarning | null;
  }>
) =>
  borrowAmountField(h, {
    key: "position-action-amount",
    translator: options.translator,
    shrink: !options.configuration.disableResizingInputFontSize,
    accessory:
      options.tokenSelector ??
      PickerTrigger(h, { readOnly: true, label: options.tokenSymbol }),
    amount: options.amount,
    balance: { short: options.balanceLabel },
    disabled: options.disabled,
    focusRequest: options.focusRequest,
    label: options.translator.t("shared.amount"),
    onAmountChange: options.onAmountChange,
    max: options.max,
    usdValue:
      options.amount.gt(0) && !options.usdValue.gt(0)
        ? undefined
        : options.usdValue,
    warning:
      options.warning === null
        ? null
        : options.translator.t(warningTranslationKeys[options.warning]),
  });

/** Repaying a position's debt: an amount, or the whole debt. */
export const repayActionForm = <M>(
  h: Html.H<M>,
  options: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    context: BorrowRepayActionContext;
    view: BorrowRepayFormView;
    /** Each new value above zero focuses the amount. */
    focusRequest: number;
    onAmountChange: (amount: BigNumber) => M;
    onRepayAllChange: (repayAll: boolean) => M;
    onReview: M;
  }>
) => {
  const { configuration, translator, view } = options;
  const { t, language } = translator;
  const { debtBalance } = options.context;
  return Stack(h, { gap: 16 }).children(
    actionAmount(h, {
      configuration,
      translator,
      amount: view.amount,
      balanceLabel: t("borrow.position_details.outstanding_debt", {
        amount: formatTokenAmount(debtBalance.balance, language, "up"),
        symbol: debtBalance.tokenSymbol,
      }),
      disabled: view.repayAll,
      focusRequest: options.focusRequest,
      onAmountChange: options.onAmountChange,
      tokenSymbol: debtBalance.tokenSymbol,
      usdValue: view.repayUsd,
      warning: view.warning,
    }),
    Card(h, { padding: 16 }).children(
      Checkbox(h, {
        key: "repay-all",
        checked: view.repayAll,
        onChange: options.onRepayAllChange,
        label: Stack(h, { as: "span", gap: 2 }).children(
          Text(h, { weight: "semibold" }).children(
            t("borrow.position_details.repay_full")
          ),
          Text(h, { variant: "caption", tone: "muted" }).children(
            t("borrow.position_details.repay_full_description")
          )
        ),
      })
    ),
    actionImpact(h, translator, view),
    PageCtaButton(h, {
      cta: {
        disabled: !view.canSubmit,
        loading: false,
        label: t("borrow.review_actions.repay"),
        onPress: options.onReview,
      },
    })
  );
};

/** The withdrawal's token sheet, open while the page says so. */
type WithdrawTokenSheet<M> = Readonly<{
  open: boolean;
  onOpen: M;
  onClose: M;
  onSelect: (tokenAddress: TokenAddress) => M;
}>;

/** Chooses which collateral to withdraw, from the amount field. */
const withdrawTokenSelect = <M>(
  h: Html.H<M>,
  {
    configuration,
    translator: { t, language },
    context,
    view,
    sheet,
  }: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    context: BorrowWithdrawActionContext;
    view: BorrowWithdrawFormView;
    sheet: WithdrawTokenSheet<M>;
  }>
) => {
  const { network } = context.position.market;
  const logoOf = (token: BorrowWithdrawActionContext["tokens"][number]) =>
    tokenLogo(
      configuration,
      toBorrowNetworkToken({ network, token: token.collateralToken.token })
    );
  const { selectedToken } = view;
  return [
    PickerTrigger(h, {
      testId: "borrow-withdraw-token-select",
      pickerKey: "borrow-withdraw-token-select",
      label: selectedToken.collateralToken.token.symbol,
      logo: logoOf(selectedToken),
      onPress: sheet.onOpen,
    }),
    SelectSheet(h, {
      key: "borrow-withdraw-token-select",
      open: sheet.open,
      onClose: sheet.onClose,
      testIds: {
        container: "select-modal__container",
        title: "select-modal__title",
      },
      title: t("borrow.position_details.select_withdraw_token"),
      closeLabel: t("shared.close"),
      listLabel: t("borrow.form.collateral_assets"),
      selectedId: selectedToken.action.args.tokenAddress,
      onSelect: (id) => {
        const token = context.tokens.find(
          (candidate) => candidate.action.args.tokenAddress === id
        );
        return token === undefined
          ? sheet.onClose
          : sheet.onSelect(token.action.args.tokenAddress);
      },
      options: context.tokens.map((token) => {
        const { tokenAddress } = token.action.args;
        return {
          id: tokenAddress,
          testId: `borrow-withdraw-token-select__item_${tokenAddress}`,
          title: token.supplyBalance.tokenSymbol,
          value: formatTokenAmount(token.availableAmount, language, "down"),
          subvalue: formatUsd(token.supplyBalance.balanceUsd, language),
          logo: logoOf(token),
        };
      }),
    }),
  ];
};

/** Withdrawing collateral: an amount of one of the supplied tokens. */
export const withdrawActionForm = <M>(
  h: Html.H<M>,
  options: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    context: BorrowWithdrawActionContext;
    view: BorrowWithdrawFormView;
    sheet: WithdrawTokenSheet<M>;
    onAmountChange: (amount: BigNumber) => M;
    onMax: M;
    onReview: M;
  }>
) => {
  const { configuration, translator, context, view } = options;
  const { t, language } = translator;
  const { selectedToken } = view;
  return Stack(h, { gap: 16 }).children(
    actionAmount(h, {
      configuration,
      translator,
      amount: view.amount,
      balanceLabel: t("borrow.position_details.withdrawable", {
        amount: formatTokenAmount(
          selectedToken.availableAmount,
          language,
          "down"
        ),
        symbol: selectedToken.supplyBalance.tokenSymbol,
      }),
      onAmountChange: options.onAmountChange,
      max: { onPress: options.onMax, disabled: !view.canFillMax },
      tokenSelector:
        context.tokens.length > 1
          ? withdrawTokenSelect(h, {
              configuration,
              translator,
              context,
              view,
              sheet: options.sheet,
            })
          : undefined,
      tokenSymbol: selectedToken.supplyBalance.tokenSymbol,
      usdValue: view.withdrawUsd,
      warning: view.warning,
    }),
    actionImpact(h, translator, view),
    view.riskBlock &&
      Notice(h, {
        tone: "danger",
        title: t("borrow.risk_block.title"),
        body: t(`borrow.risk_block.${view.riskBlock}`),
      }),
    PageCtaButton(h, {
      cta: {
        disabled: !view.canSubmit,
        loading: false,
        label: t("borrow.review_actions.withdraw"),
        onPress: options.onReview,
      },
    })
  );
};
