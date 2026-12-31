import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { EarnBalance } from "../../../domain/earn/balance.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { isYieldValidatorSelectionRequired } from "../../../domain/earn/yield.ts";
import { exactZero } from "../../../domain/finance/exact.ts";
import type { TokenBalance } from "../../../domain/finance/models.ts";
import { getBalanceValidators } from "../../../domain/portfolio/positions.ts";
import { equalTokens, sameTokenContract } from "../../../domain/token/token.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";
import {
  confidentialEntryUnderlying,
  projectYieldEntry,
  type YieldEntryContext,
} from "../../yield-entry/index.ts";
import {
  getPositionEnterTokens,
  type PositionEnterTokenOption,
  resolvePositionEnterToken,
} from "./enter-token.ts";
import type { PositionForms } from "./position-draft.ts";

export type PositionEnterForm = typeof PositionForms.Type.enter;

export const emptyPositionEnterForm: PositionEnterForm = {
  amount: null,
  useMax: false,
  token: null,
  tronResource: null,
  submitted: false,
};

export type PositionEnterInput = YieldEntryContext &
  Readonly<{
    integration: EarnYieldWithProvider;
    /** Only this position's balances choose its validators and subsequent minimum. */
    balances: ReadonlyArray<EarnBalance>;
    form: PositionEnterForm;
    /** Unlike Earn, this surface has no ranked catalog already joined to its scan. */
    tokenBalances:
      | AsyncResult.AsyncResult<ReadonlyArray<TokenBalance>, ApiReadError>
      | undefined;
  }>;

/**
 * Whether the position can be entered further: with an input token the Widget
 * could read, never the yield token in its place. A yield that needs a
 * validator takes the position's own, so it must be held through one.
 */
export const canEnterPosition = (
  integration: EarnYieldWithProvider,
  balances: ReadonlyArray<EarnBalance>
) =>
  integration.status.enter &&
  integration.inputTokens.length > 0 &&
  (!isYieldValidatorSelectionRequired(integration) ||
    balances.some((balance) => getBalanceValidators(balance).length > 0));

/**
 * A top-up uses the position's validators and defaults to Min until edited.
 * Null without a token to enter with.
 */
export const positionEnter = ({
  integration,
  balances,
  form,
  tokenBalances,
  ...context
}: PositionEnterInput) => {
  const token = resolvePositionEnterToken(integration, form.token);
  if (token === null) return null;
  const scan = tokenBalances
    ? Option.getOrNull(AsyncResult.value(tokenBalances))
    : null;
  const tokenOptions = getPositionEnterTokens(integration).map(
    (option): PositionEnterTokenOption => {
      const hiddenBalance =
        confidentialEntryUnderlying(integration, option) !== null;
      // The scan may spell the symbol differently on the very same contract.
      const amount =
        hiddenBalance || scan === null
          ? null
          : (scan.find(
              (item) =>
                equalTokens(item.token, option) ||
                sameTokenContract(item.token, option)
            )?.amount ?? exactZero());
      return {
        token: option,
        selected: equalTokens(option, token),
        amount,
        hiddenBalance,
      };
    }
  );
  const selected = tokenOptions.find((option) => option.selected);
  const balanceLoading =
    !selected?.hiddenBalance &&
    scan === null &&
    tokenBalances?.waiting === true;
  const entry = projectYieldEntry({
    ...context,
    amount: form.amount,
    publicAmount: selected?.amount ?? null,
    readiness: balanceLoading ? "Refreshing" : "Ready",
    selectedProviderOption: null,
    selectedYieldHasActivePosition: balances.some(
      (item) => item.type === "active"
    ),
    submitted: form.submitted,
    token,
    tronResource: form.tronResource,
    useMaxAmount: form.useMax,
    validateAmount: true,
    validators: isYieldValidatorSelectionRequired(integration)
      ? balances.flatMap(getBalanceValidators)
      : [],
    yield: integration,
  });
  return { balanceLoading, entry, tokenOptions };
};
