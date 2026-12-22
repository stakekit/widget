import type { Html } from "effect/ui/html";

import { isDepositYieldType } from "../../../domain/earn/yield.ts";
import { ActionSimulation } from "../../../queries/action-simulation/action-simulation.ts";
import { RevealedValues } from "../../../queries/revealed-balances/revealed-balances.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../queries/token-prices/token-prices.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { amountSeparators } from "../../../shared/lib/amount-value.ts";
import {
  formatNumber,
  formatTokenAmount,
} from "../../../shared/lib/number-format.ts";
import { AmountPanel } from "../../../ui/index.ts";
import type { EntryBalanceReveal } from "../model/confidential-token-balance.ts";
import { getNetworkFeeNotes } from "../model/network-fee-notes.ts";
import type { projectYieldEntry } from "../model/yield-entry.ts";
import {
  changeEntryBalance,
  ConfidentialEntryBalance,
  confidentialEntryBalance,
} from "./confidential-entry-balance.ts";

type Projection = ReturnType<typeof projectYieldEntry>;

/** Only retain an estimate for the same command, never a different amount or owner. */
const yieldEntryQueries = <Current>(
  projection: (current: Current) => Projection | null,
  estimating?: (current: Current) => boolean
) => {
  const simulation = (kind: "fee" | "reserve") => ({
    query: ActionSimulation,
    dropPrevious: true,
    args: (current: Current) => {
      if (estimating && !estimating(current)) return undefined;
      const command = projection(current)?.simulations[kind];
      return command ? { command, intent: "enter" as const } : undefined;
    },
  });
  return {
    revealed: {
      query: RevealedValues,
      args: (current: Current) =>
        projection(current)?.confidential ? {} : undefined,
    },
    entryPrices: {
      query: TokenPrices,
      dropPrevious: true,
      args: (current: Current) => {
        const request = projection(current)?.prices;
        return request ? tokenPricesArgs(request) : undefined;
      },
    },
    feeSimulation: simulation("fee"),
    reserveSimulation: simulation("reserve"),
  };
};

const amountMessage = (
  entry: Projection["form"],
  { t, language: locale }: Translator,
  warnBeforeTyping: boolean
): Readonly<{ error?: string; warning?: string | undefined }> => {
  const {
    symbol,
    balanceWarning,
    validation: { errors },
  } = entry;
  const warning = () => {
    if (!warnBeforeTyping || !balanceWarning) return undefined;
    const context =
      entry.yieldType && isDepositYieldType(entry.yieldType)
        ? { context: "deposit" }
        : {};
    if (balanceWarning._tag === "NoBalance")
      return t("details.amount_error.no_balance", { ...context, symbol });
    return t("details.amount_error.balance_below_minimum", {
      ...context,
      amount: formatNumber(balanceWarning.minimum, locale),
      symbol,
    });
  };
  // No amount helps, so nothing about the amount shows.
  if (entry.walletLimit) {
    return {
      warning: t(
        `details.wallet_unsupported.${entry.walletLimit.reason}` as const,
        { wallet: entry.walletLimit.wallet }
      ),
    };
  }
  if (warnBeforeTyping && entry.amountValue === "")
    return { warning: warning() };
  if (errors.stakeAmountGreaterThanAvailableAmount)
    return { error: t("shared.insufficient_balance") };
  if (errors.stakeAmountGreaterThanMax && entry.stakeMaxAmount) {
    return {
      error: t("details.amount_error.above_maximum", {
        amount: formatTokenAmount(entry.stakeMaxAmount, locale, "down"),
        symbol,
      }),
    };
  }
  if (errors.stakeAmountLessThanMin && entry.minAmount) {
    return {
      error:
        warning() ??
        t("details.amount_error.below_minimum", {
          amount: formatNumber(entry.minAmount, locale),
          symbol,
        }),
    };
  }
  return {};
};

type EntryAmountOptions<M> = Pick<
  Parameters<typeof AmountPanel<M>>[1],
  | "key"
  | "label"
  | "labelPlacement"
  | "labelPending"
  | "onChange"
  | "token"
  | "fiatValue"
  | "fiatValueLoading"
  | "shrink"
  | "testIds"
> &
  Readonly<{
    entry: Projection["form"];
    translator: Translator;
    reveal: EntryBalanceReveal;
    expanded: boolean;
    fillFromBalance: boolean;
    warnBeforeTyping: boolean;
    onMax: M;
    onMin: M;
    onReveal: M;
    onHide: M;
    onToggle: M;
  }>;

/** The two surfaces supply their own labels, token picker, fiat placeholder and messages. */
export const EntryAmountPanel = <M>(
  h: Html.H<M>,
  {
    entry,
    translator,
    reveal,
    expanded,
    fillFromBalance,
    warnBeforeTyping,
    onMax,
    onMin,
    onReveal,
    onHide,
    onToggle,
    ...panel
  }: EntryAmountOptions<M>
) => {
  const { t, language: locale } = translator;
  const { availableAmount, symbol, minAmount, stakeMaxAmount, validation } =
    entry;
  const message = amountMessage(entry, translator, warnBeforeTyping);
  const max =
    entry.maxAmount === null || !entry.canChangeAmount
      ? undefined
      : {
          label: t("shared.max"),
          onPress: onMax,
          disabled: entry.fillMax === null,
        };
  return AmountPanel(h, {
    ...panel,
    value: entry.amountValue,
    disabled: !entry.canChangeAmount,
    separators: amountSeparators(locale),
    pasteError: t("shared.amount_paste_error"),
    ...message,
    invalid:
      (validation.submitted && validation.errors.stakeAmountIsZero) ||
      message.error !== undefined,
    balance:
      confidentialEntryBalance<M>({
        hidden: entry.hiddenTokenBalance,
        canReveal: entry.revealTarget !== null,
        revealed: entry.revealedTokenBalance,
        reveal,
        onReveal,
        onHide,
        symbol,
        translator,
        shown:
          availableAmount === null
            ? null
            : {
                short: `${formatTokenAmount(availableAmount, locale, "down")} ${symbol} ${t("shared.available")}`,
                ...(fillFromBalance && max && !max.disabled
                  ? { fill: max }
                  : {
                      full: {
                        text: `${formatNumber(availableAmount, locale)} ${symbol} ${t("shared.available")}`,
                        expanded,
                        onToggle,
                      },
                    }),
              },
      }) ?? undefined,
    minimum:
      minAmount === null
        ? undefined
        : {
            text: `${t("shared.min")} ${formatNumber(minAmount, locale)} ${symbol}`,
            fill: entry.fillMin
              ? { label: t("shared.fill_minimum"), onPress: onMin }
              : undefined,
          },
    limits:
      stakeMaxAmount === null
        ? undefined
        : `${t("shared.max")} ${formatTokenAmount(stakeMaxAmount, locale, "down")} ${symbol}`,
    max,
    notes: getNetworkFeeNotes({
      fee: entry.networkFee,
      locale,
      maxGasReserve: entry.maxGasReserveNote,
      t,
    }),
  });
};

EntryAmountPanel.queries = yieldEntryQueries;
EntryAmountPanel.changeBalance = changeEntryBalance;
EntryAmountPanel.layer = ConfidentialEntryBalance.layer;
