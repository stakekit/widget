import type BigNumber from "bignumber.js";
import { Array as EArray, Option } from "effect";

import type { ActionSimulation } from "../../../domain/earn/action-models.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";
import type { WalletCampaignStanding } from "../../../domain/earn/campaign-rewards.ts";
import type { RevealedBalances } from "../../../domain/earn/confidential-balance.ts";
import type { TronResource } from "../../../domain/earn/tron-resource.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getYieldActionArg,
  isYieldValidatorSelectionRequired,
  resolveYieldProviderOption,
} from "../../../domain/earn/yield.ts";
import { exactDecimal, exactZero } from "../../../domain/finance/exact.ts";
import type { TokenBalance } from "../../../domain/finance/models.ts";
import { getTokenPriceInUSD } from "../../../domain/finance/price.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import type { WalletAddress } from "../../../domain/identity/identifiers.ts";
import { getBalanceValidators } from "../../../domain/portfolio/positions.ts";
import {
  equalTokens,
  sameTokenContract,
  type Token,
} from "../../../domain/token/token.ts";
import type { AdditionalAddresses } from "../../../domain/wallet/address.ts";
import { fromAmountValue } from "../../../shared/lib/amount-value.ts";
import {
  getMaxGasReserve,
  getMaxGasReserveNote,
  getNetworkFeeEstimate,
  getYieldEntryPriceToken,
  getYieldEntrySimulations,
  isHiddenTokenBalance,
  projectYieldEntry,
  resolveYieldEntryTokenBalance,
  type YieldEntryProjectionInput,
} from "../../yield-entry/index.ts";
import { resolveYieldSummaryView } from "../../yield-summary/index.ts";
import {
  getPositionEnterTokens,
  type PositionEnterTokenOption,
  resolvePositionEnterToken,
} from "./enter-token.ts";

/** What the form entering a position further holds. */
export type PositionEnterForm = Readonly<{
  /** The amount as typed, a decimal string; null until the user typed. */
  amount: string | null;
  useMax: boolean;
  /** The token chosen; null keeps the yield token. */
  token: Token | null;
  tronResource: TronResource | null;
  /** The entry was submitted while it could not be. */
  submitted: boolean;
}>;

export const emptyPositionEnterForm: PositionEnterForm = {
  amount: null,
  useMax: false,
  token: null,
  tronResource: null,
  submitted: false,
};

/** The connected wallet, as an entry reads it. */
type PositionEnterWallet = Readonly<{
  ready: boolean;
  connected: boolean;
  connecting: boolean;
  isLedgerLive: boolean;
  isLedgerLiveAccountPlaceholder: boolean;
  address: WalletAddress | null;
  additionalAddresses: AdditionalAddresses | null;
}>;

/** An estimate: null while there is none, pending while one loads. */
type SimulationRead = Readonly<{
  pending: boolean;
  simulation: ActionSimulation | null;
}>;

export type PositionEnterInput = Readonly<{
  integration: EarnYieldWithProvider;
  /** The position's balances, whose validators an entry stakes with. */
  balances: ReadonlyArray<EarnBalance>;
  form: PositionEnterForm;
  /** The wallet's token balances; null until scanned. */
  tokenBalances: ReadonlyArray<TokenBalance> | null;
  /** What the owner revealed of confidential balances; null until read. */
  revealed: RevealedBalances | null;
  wallet: PositionEnterWallet;
  externalProviders: boolean;
  kyc: Readonly<{ blocking: boolean; loading: boolean }>;
  /** The campaign the yield shows, and what the wallet holds toward it. */
  campaign: YieldEntryProjectionInput["campaign"];
  campaignStanding: WalletCampaignStanding;
}>;

/** The tron resource an entry requires, when there is one to default to. */
const defaultTronResource = (integration: EarnYieldWithProvider) => {
  const argument = getYieldActionArg(integration, "enter", "tronResource");
  return argument?.required
    ? EArray.head(argument.options).pipe(Option.getOrNull)
    : null;
};

/** The token the wallet holds, as the scan reports it; zero once scanned. */
const heldAmount = (
  tokenBalances: ReadonlyArray<TokenBalance> | null,
  token: Token
): BigNumber | null => {
  if (tokenBalances === null) return null;
  const balance = tokenBalances.find(
    (item) =>
      equalTokens(item.token, token) || sameTokenContract(item.token, token)
  );
  return balance ? exactDecimal(balance.amount) : exactZero();
};

/** The selected token's balance: hidden while a confidential one is masked. */
const selectedTokenBalance = ({
  integration,
  form,
  revealed,
  tokenBalances,
  wallet,
}: PositionEnterInput) => {
  const token = resolvePositionEnterToken(integration, form.token);
  return {
    token,
    ...resolveYieldEntryTokenBalance({
      owner: wallet.address,
      publicAmount: isHiddenTokenBalance(integration, token)
        ? null
        : heldAmount(tokenBalances, token),
      token,
      values: revealed,
      yield: integration,
    }),
  };
};

/**
 * The entry's input to the Yield Entry projection: staking more targets the
 * validators already holding the position, the amount defaults to the
 * yield's minimum, and the selected token is the chosen one while the yield
 * accepts it.
 */
const projectionInput = (
  input: PositionEnterInput
): YieldEntryProjectionInput => {
  const {
    balances,
    campaign,
    campaignStanding,
    externalProviders,
    form,
    integration,
    kyc,
    tokenBalances,
    wallet,
  } = input;
  const { token, availableAmount } = selectedTokenBalance(input);
  const validators = isYieldValidatorSelectionRequired(integration)
    ? balances.flatMap(getBalanceValidators)
    : [];
  const fetching = wallet.connected && tokenBalances === null;
  const readiness = ((): YieldEntryProjectionInput["readiness"] => {
    if (!wallet.ready || wallet.connecting) return { _tag: "Loading" };
    if (fetching) return { _tag: "Refreshing" };
    return { _tag: "Ready" };
  })();
  return {
    amountInitialization:
      form.amount === null ? "DefaultToMinimum" : "PreserveIntent",
    availableAmount,
    campaign,
    campaignStanding,
    connected: wallet.connected,
    entry: {
      amount: fromAmountValue(form.amount ?? ""),
      selectedProviderOption: resolveYieldProviderOption(integration, null),
      token,
      tronResource: form.tronResource ?? defaultTronResource(integration),
      useMaxAmount: form.useMax,
      validators: new Map(
        validators.map((validator) => [validator.key, validator] as const)
      ),
      yield: integration,
    },
    externalProviders,
    hasNoYields: false,
    isKycBlocking: kyc.blocking,
    isKycLoading: kyc.loading,
    isLedgerAccountPlaceholder:
      wallet.connected && wallet.isLedgerLiveAccountPlaceholder,
    providers: resolveYieldSummaryView({ validators, yield: integration })
      .providers,
    readiness,
    selectedYieldHasActivePosition: balances.some(
      (item) => item.type === "active"
    ),
    validateAmount: wallet.connected,
    wallet: {
      additionalAddresses: wallet.connected ? wallet.additionalAddresses : null,
      address: wallet.connected ? wallet.address : null,
      isLedgerLive: wallet.isLedgerLive,
    },
  };
};

/** What the entry asks the API to estimate: its fee, and Max's gas reserve. */
export const positionEnterSimulations = (input: PositionEnterInput) =>
  getYieldEntrySimulations(projectionInput(input));

/** The prices the entry's amount is valued with. */
export const positionEnterPriceTokens = (
  integration: EarnYieldWithProvider,
  form: PositionEnterForm
): ReadonlyArray<Token> => {
  const token = getYieldEntryPriceToken(
    integration,
    resolvePositionEnterToken(integration, form.token)
  );
  return token ? [token, integration.mechanics.gasFeeToken] : [];
};

/**
 * The form entering a position further, as its page shows it: the amount's
 * limits, fills and validation, the tokens it may enter with, the call to
 * action, the network fee, and the entry it submits once it can.
 */
export const positionEnter = ({
  fee,
  hideGasFee,
  prices,
  reserve,
  ...input
}: PositionEnterInput &
  Readonly<{
    fee: SimulationRead;
    hideGasFee: boolean;
    prices: Prices | null;
    reserve: SimulationRead;
  }>) => {
  const projected = projectionInput(input);
  const { integration, form, tokenBalances } = input;
  const token = projected.entry.token ?? integration.token;
  const gasReserve = getMaxGasReserve({
    simulation: reserve.simulation,
    stakeToken: token,
    yieldDto: integration,
  });
  const projection = projectYieldEntry({
    gasReserve,
    input: projected,
    submitted: form.submitted,
  });
  const { errors } = projection.validation;
  const amountUsable =
    !errors.stakeAmountGreaterThanAvailableAmount &&
    !errors.stakeAmountGreaterThanMax &&
    !errors.stakeAmountLessThanMin;
  // A masked confidential balance is unknown, so Max would clamp to zero.
  const { hiddenTokenBalance, revealedTokenBalance } =
    selectedTokenBalance(input);
  const priceToken = getYieldEntryPriceToken(integration, token);
  const tokenOptions = getPositionEnterTokens(integration).map(
    (option): PositionEnterTokenOption => {
      const hidden = isHiddenTokenBalance(integration, option);
      return {
        amount: hidden ? null : heldAmount(tokenBalances, option),
        hiddenBalance: hidden,
        selected: equalTokens(option, token),
        token: option,
      };
    }
  );
  return {
    amount: projection.amount,
    /** The amount as the amount field shows it. */
    amountValue: form.amount ?? projection.amount.toFixed(),
    availableAmount: projected.availableAmount,
    canFillMax: !hiddenTokenBalance && projection.maxAmount !== null,
    /** The confidential balance is masked until its owner reveals it. */
    hiddenTokenBalance,
    /** The owner revealed the confidential balance, and may hide it again. */
    revealedTokenBalance,
    /** What the wallet held toward the yield's campaign before the entry. */
    campaignStanding: projected.campaignStanding,
    addedYearly: projection.estimatedRewards?.yearly ?? null,
    maxFillsNothing: projection.maxAmount?.isZero() ?? false,
    maxAmount: projection.maxAmount,
    canFillMin: projection.canFillMin,
    minAmount: projection.minAmount,
    cta: projection.cta,
    preparation: projection.preparation,
    validation: projection.validation,
    maxGasReserveNote: projection.constraints.forceMax
      ? null
      : getMaxGasReserveNote({
          availableAmount: projected.availableAmount,
          hidden: hideGasFee,
          maximum: projection.constraints.maximum,
          reserve: gasReserve,
          reservePending: reserve.pending,
          stakeToken: token,
          yieldDto: integration,
        }),
    networkFee: getNetworkFeeEstimate({
      connected: projected.connected,
      hidden: hideGasFee,
      pending: amountUsable && fee.pending,
      prices,
      simulation: amountUsable ? fee.simulation : null,
    }),
    priceUsd:
      prices && priceToken
        ? getTokenPriceInUSD({
            amount: projection.amount,
            baseToken: integration.token,
            pricePerShare: null,
            prices,
            token: priceToken,
          })
        : null,
    stakeMaxAmount:
      projection.constraints.maximum && !projection.constraints.forceMax
        ? projection.constraints.allowedMaximum
        : null,
    stakeMinAmount: projection.minAmount,
    token,
    tokenOptions,
    /** A lone token needs no picker. */
    tokenSelectable: tokenOptions.length > 1,
    tronResource: projected.entry.tronResource,
  } as const;
};
