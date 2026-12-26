import type BigNumber from "bignumber.js";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Translator } from "../../../../services/translation/widget-translation.ts";
import {
  amountSeparators,
  fromAmountValue,
  toAmountValue,
} from "../../../../shared/lib/amount-value.ts";
import { formatUsd } from "../../../../shared/lib/number-format.ts";
import { AmountPanel } from "../../../../ui/index.ts";

/**
 * The balance an amount draws on: short, and at full precision once the
 * caller expands it.
 */
type BorrowAmountBalance<M> = Readonly<{
  short: string;
  full?: Readonly<{ text: string; expanded: boolean; onToggle: M }>;
}>;

/**
 * Titled amount panel for Borrow's forms. A warning shows under the amount
 * as its error; the form's own validation still decides whether Review can
 * start.
 */
export const borrowAmountField = <M>(
  h: Html.H<M>,
  options: Readonly<{
    key: string;
    translator: Translator;
    /** Steps the amount's type down as it fills; the host can turn it off. */
    shrink: boolean;
    accessory: View.Input<M>;
    amount: BigNumber;
    balance?: BorrowAmountBalance<M> | undefined;
    disabled?: boolean | undefined;
    /** Each new value above zero focuses the amount. */
    focusRequest?: number | undefined;
    label: string;
    onAmountChange: (amount: BigNumber) => M;
    max?: Readonly<{ onPress: M; disabled?: boolean }> | undefined;
    testId?: string | undefined;
    usdValue?: BigNumber | undefined;
    warning?: string | null | undefined;
  }>
) => {
  const { t, language } = options.translator;
  return AmountPanel(h, {
    key: options.key,
    shrink: options.shrink,
    // The amount's title above its card, as on Earn.
    labelPlacement: "above",
    label: options.label,
    value: toAmountValue(options.amount),
    onChange: (value) => options.onAmountChange(fromAmountValue(value)),
    separators: amountSeparators(language),
    pasteError: t("shared.amount_paste_error"),
    token: options.accessory,
    fiatValue: formatUsd(options.usdValue, language),
    disabled: options.disabled ?? false,
    focusRequest: options.focusRequest ?? 0,
    testIds: {
      input: "number-input",
      max: "stake-token-section-max-button",
      root: options.testId,
    },
    balance: options.balance,
    error: options.warning ?? undefined,
    max:
      options.max === undefined
        ? undefined
        : { label: t("shared.max"), ...options.max },
  });
};
