import type BigNumber from "bignumber.js";

import type { EarnBalance } from "../../../domain/earn/balance.ts";
import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import {
  getExitUnit,
  getSharesExitBalance,
  type SharesExitBalance,
} from "../../../domain/earn/denomination.ts";
import {
  isForceMaxAmount,
  isYieldActionAmountEditable,
} from "../../../domain/earn/stake.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getYieldActionArg,
  isBittensorSubnetStaking,
} from "../../../domain/earn/yield.ts";
import {
  exactDecimal,
  exactZero,
  truncateToTokenDecimals,
} from "../../../domain/finance/exact.ts";
import {
  addressIdentity,
  type TokenAddress,
  type WalletAddress,
} from "../../../domain/identity/identifiers.ts";
import {
  getSingleExitTokenSum,
  type PositionBalancesByType,
  type PositionTokenSum,
} from "../../../domain/portfolio/positions.ts";
import type { AdditionalAddresses } from "../../../domain/wallet/address.ts";
import { fromAmountValue } from "../../../shared/lib/amount-value.ts";
import { getYieldAmountConstraints } from "../../yield-entry/index.ts";
import { resolvePositionDetailsExitReceiveTokenSelection } from "./exit-receive-token.ts";
import { resolvePositionDetailsExitSubmission } from "./flow-actions.ts";

/** What the exit form holds: the typed amount, Max, the tokens chosen. */
export type PositionExitForm = Readonly<{
  /** The amount as typed, a decimal string; `""` for none. */
  amount: string;
  /** Max was pressed: the amount follows the most the position allows. */
  useMax: boolean;
  /**
   * The Exit Source chosen, which the amount is in; null until one is chosen
   * or an amount entered, or for a yield without any.
   */
  exitSource: TokenAddress | null;
  /** The Exit Receive Token chosen; null for the yield's default. */
  receiveToken: TokenAddress | null;
  /** The exit was submitted with an amount it could not use. */
  submitted: boolean;
}>;

export const emptyPositionExitForm: PositionExitForm = {
  amount: "",
  useMax: false,
  exitSource: null,
  receiveToken: null,
  submitted: false,
};

/**
 * Why the exit cannot run yet, the first the user can act on, as the Stake
 * button's blocker reads: the exit's call to action says it in place of the
 * verb while disabled, or the page says it in place of the form while
 * `Unavailable`: something the exit has to name isn't known.
 */
type PositionExitBlocker =
  | "AboveMaximum"
  | "AwaitingBalance"
  | "BelowMinimum"
  | "EnterAmount"
  | "InsufficientBalance"
  | "Unavailable"
  | "VerifyIdentity";

/** An exit in Shares also carries its value in the Value Token. */
type ExitBalance = PositionTokenSum & Partial<Pick<SharesExitBalance, "value">>;

/**
 * The Exit Sources held, worth most first: a yield whose exit takes one of
 * several staked tokens, such as Lido's stETH or wstETH, exits one at a time,
 * in that token.
 */
const getExitSources = (
  integration: EarnYieldWithProvider,
  activeBalances: ReadonlyArray<EarnBalance>
) =>
  (getYieldActionArg(integration, "exit", "inputToken")?.options ?? [])
    .flatMap((exitSource) => {
      const balances = activeBalances.filter(
        ({ shareToken }) =>
          shareToken?.address !== undefined &&
          addressIdentity(shareToken.address) === addressIdentity(exitSource)
      );
      const held = getSharesExitBalance(balances);
      return held ? [{ ...held, balances, exitSource }] : [];
    })
    .toSorted(
      (first, second) => second.value.amount.comparedTo(first.value.amount) ?? 0
    );

const getExitBalance = (
  integration: EarnYieldWithProvider,
  activeBalances: ReadonlyArray<EarnBalance>
): ExitBalance | null =>
  getExitUnit(integration, activeBalances) === "shares"
    ? getSharesExitBalance(activeBalances)
    : getSingleExitTokenSum(activeBalances);

/**
 * The amount the exit uses: the most it allows after Max, and the live
 * balance when the amount cannot change or must be the whole balance.
 */
const resolveExitAmount = ({
  canChangeAmount,
  forceMax,
  liveBalance,
  maximum,
  typed,
  useMax,
}: {
  readonly canChangeAmount: boolean;
  readonly forceMax: boolean;
  readonly liveBalance: BigNumber | null;
  readonly maximum: BigNumber;
  readonly typed: BigNumber;
  readonly useMax: boolean;
}) => {
  if (useMax) return maximum;
  if (liveBalance && (!canChangeAmount || forceMax)) return liveBalance;
  return typed;
};

/** The share of `value` that `part` of `whole` holds. */
const prorate = ({
  part,
  value,
  whole,
}: {
  readonly part: BigNumber;
  readonly value: BigNumber;
  readonly whole: BigNumber;
}) =>
  // Multiplied first, so the whole prorates to exactly its value.
  whole.isZero() ? exactDecimal(0) : value.multipliedBy(part).dividedBy(whole);

const getExitBlocker = ({
  awaitingBalance,
  amount,
  amountError,
  amountGreaterThanAvailable,
  kycBlocking,
  minimum,
  unavailable,
}: {
  readonly awaitingBalance: boolean;
  readonly amount: BigNumber;
  readonly amountError: boolean;
  readonly amountGreaterThanAvailable: boolean;
  readonly kycBlocking: boolean;
  readonly minimum: BigNumber;
  readonly unavailable: boolean;
}): PositionExitBlocker | null => {
  if (unavailable) return "Unavailable";
  if (kycBlocking) return "VerifyIdentity";
  if (awaitingBalance) return "AwaitingBalance";
  if (amount.isZero()) return "EnterAmount";
  if (amountGreaterThanAvailable) return "InsufficientBalance";
  if (amount.isLessThan(minimum)) return "BelowMinimum";
  return amountError ? "AboveMaximum" : null;
};

/** The connected wallet an exit is submitted from. */
type ExitWallet = Readonly<{
  address: WalletAddress;
  additionalAddresses: AdditionalAddresses | null;
}>;

/**
 * A position's exit form as its page shows it: the amount within the
 * yield's limits and the position's balance, its value, what it pays out
 * in, why it cannot run yet, and the exit it submits once it can. Null
 * while the yield or the position is missing, or the position holds
 * several active tokens (no scalar amount to exit). An amount that follows
 * the balance, such as Max, waits for a current one.
 */
export const positionExit = ({
  balancesByType,
  form: entered,
  integration,
  kycBlocking,
  upToDate,
  wallet,
}: {
  readonly balancesByType: PositionBalancesByType | null;
  readonly form: PositionExitForm;
  readonly integration: EarnYieldWithProvider | null;
  readonly kycBlocking: boolean;
  /** False when the position's balances are as last read. */
  readonly upToDate: boolean;
  readonly wallet: ExitWallet | null;
}) => {
  const active = balancesByType?.get("active") ?? null;
  if (integration === null || active === null) return null;
  const sources = getExitSources(integration, active);
  const source =
    sources.find(({ exitSource }) => exitSource === entered.exitSource) ??
    sources[0] ??
    null;
  const exitBalance: ExitBalance | null =
    source ?? getExitBalance(integration, active);
  if (exitBalance === null) return null;
  const exitSource = source?.exitSource ?? null;
  // An amount in one token means nothing in another.
  const form =
    entered.exitSource === null || entered.exitSource === exitSource
      ? entered
      : { ...entered, amount: "", useMax: false };
  // A position is held with one validator, so in one subnet at most.
  const subnetPrice = active[0]?.validator?.subnet?.pricePerShare;
  const constraints = getYieldAmountConstraints({
    availableAmount: exitBalance.amount,
    pricePerShare: subnetPrice === undefined ? null : exactDecimal(subnetPrice),
    tokenDecimals: exitBalance.token.decimals,
    type: "exit",
    yield: integration,
  });
  const canChangeAmount = isYieldActionAmountEditable(integration, "exit");
  const awaitingBalance =
    !upToDate && (form.useMax || constraints.forceMax || !canChangeAmount);
  const amount = awaitingBalance
    ? exactZero()
    : truncateToTokenDecimals(
        resolveExitAmount({
          canChangeAmount,
          forceMax: constraints.forceMax,
          liveBalance: exitBalance.amount,
          maximum: constraints.allowedMaximum,
          typed: fromAmountValue(form.amount),
          useMax: form.useMax,
        }),
        exitBalance.token.decimals
      );
  const minimum = constraints.allowedMinimum;
  // A subnet's minimum is converted at a price that can be hours old: it is
  // shown, and the API decides.
  const enforcedMinimum = isBittensorSubnetStaking(integration.id)
    ? exactZero()
    : minimum;
  const greaterThanMax = amount.isGreaterThan(constraints.allowedMaximum);
  const belowMinimumShown =
    !amount.isZero() && amount.isLessThan(enforcedMinimum);
  const amountValid =
    amount.isGreaterThanOrEqualTo(enforcedMinimum) &&
    amount.isLessThanOrEqualTo(constraints.allowedMaximum) &&
    !amount.isZero();
  // Distinct from the yield's limits: more than the position holds.
  const greaterThanAvailable = amount.isGreaterThan(exitBalance.amount);
  const submittedInvalid = form.submitted && !amountValid;
  const canExit = integration.status.exit;
  const amountArgument = getYieldActionArg(integration, "exit", "amount");
  const forceMax = amountArgument ? isForceMaxAmount(amountArgument) : false;
  const receiveTokenSelection = resolvePositionDetailsExitReceiveTokenSelection(
    {
      integration,
      selectedAddress: form.receiveToken,
    }
  );
  const receiveToken = receiveTokenSelection?.selected ?? null;
  const submission = resolvePositionDetailsExitSubmission({
    amountValid,
    canMount: true,
    facts:
      wallet === null
        ? null
        : {
            additionalAddresses: wallet.additionalAddresses,
            address: wallet.address,
            amount,
            inputToken: exitSource,
            integration,
            receiveToken,
            stakedOrLiquidBalances: source?.balances ?? active,
            token: exitBalance.token,
            useMaxAmount: form.useMax || constraints.forceMax,
          },
    kycBlocking,
    token: exitBalance.token,
  });
  const blocker = getExitBlocker({
    awaitingBalance,
    amount,
    amountError: belowMinimumShown || greaterThanMax,
    amountGreaterThanAvailable: greaterThanAvailable,
    kycBlocking,
    minimum: enforcedMinimum,
    unavailable: submission._tag === "Unavailable",
  });

  return {
    amount,
    /** The amount as the amount field shows it. */
    amountValue: amount.toFixed(),
    balance: exitBalance,
    token: exitBalance.token,
    /** The Exit Sources to choose from, and the one the exit takes. */
    sources,
    source,
    canChangeAmount,
    canExit,
    blocker,
    disabled: !canExit || blocker !== null,
    /** The amount is out of the yield's limits, or was submitted unusable. */
    amountError: submittedInvalid || belowMinimumShown || greaterThanMax,
    greaterThanAvailable,
    /** Over the yield's maximum, or under its minimum once typed. */
    limitError:
      (constraints.maximum
        ? amount.isGreaterThan(constraints.maximum)
        : false) ||
      belowMinimumShown ||
      (form.submitted && amount.isLessThan(enforcedMinimum)),
    maximum:
      amountArgument && !forceMax ? (amountArgument.maximum ?? null) : null,
    minimum:
      amountArgument && !forceMax && minimum.isGreaterThan(0) ? minimum : null,
    /** What Max fills in. */
    maxAmount: constraints.allowedMaximum,
    /** Whether Max has a current balance to fill in. */
    canFillMax: upToDate && !exitBalance.amount.isZero(),
    amountUsd:
      exitBalance.amountUsd &&
      prorate({
        part: amount,
        value: exitBalance.amountUsd,
        whole: exitBalance.amount,
      }),
    /** An exit in Shares or an Exit Source, restated in its Value Token. */
    amountValueToken: exitBalance.value
      ? {
          amount: prorate({
            part: amount,
            value: exitBalance.value.amount,
            whole: exitBalance.amount,
          }),
          token: exitBalance.value.token,
        }
      : null,
    receiveTokenSelection,
    receiveToken,
    /** The exit submission would start, or why not. */
    submission,
    /**
     * The exit to estimate the network fee of, once its amount is usable.
     * A confidential exit has none: an estimate would send its amount plain.
     */
    simulation:
      amountValid &&
      submission._tag === "Start" &&
      !isConfidentialYield(integration)
        ? submission.prepared.request
        : null,
  } as const;
};
