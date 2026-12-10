import type BigNumber from "bignumber.js";

import type { ActionSimulation } from "#legacy/domain/earn/action-models.ts";
import type { WalletCampaignStanding } from "#legacy/domain/earn/campaign-rewards.ts";
import { pinCampaignYields } from "#legacy/domain/earn/campaign.ts";
import type { RevealedBalances } from "#legacy/domain/earn/confidential-balance.ts";
import type { YieldCategory } from "#legacy/domain/earn/contract.ts";
import type { EarnYieldWithProvider } from "#legacy/domain/earn/yield-schema.ts";
import { sortYields, type YieldSort } from "#legacy/domain/earn/yield-sort.ts";
import {
  getExtendedYieldType,
  getTokensPricesRequest,
  getYieldCategory,
  getYieldRewardTokens,
  isBittensorStaking,
} from "#legacy/domain/earn/yield.ts";
import { exactDecimal } from "#legacy/domain/finance/exact.ts";
import { isFundedBalance } from "#legacy/domain/finance/funded-balance.ts";
import { getTokenPriceInUSD } from "#legacy/domain/finance/price.ts";
import type { Prices } from "#legacy/domain/finance/prices.ts";
import type {
  WalletAddress,
  YieldId,
} from "#legacy/domain/identity/identifiers.ts";
import { hasActivePositionForYield } from "#legacy/domain/portfolio/positions.ts";
import { tokenString } from "#legacy/domain/token/token.ts";
import type { AdditionalAddresses } from "#legacy/domain/wallet/address.ts";
import { fromAmountValue } from "#legacy/shared/lib/amount-value.ts";
import { compositeKey } from "#legacy/shared/lib/composite-key.ts";

import { identityMemo } from "../../../shared/identity-memo.ts";
import type { YieldCampaignView } from "../../campaigns/index.ts";
import {
  getMaxGasReserve,
  getMaxGasReserveNote,
  getNetworkFeeEstimate,
  getYieldEntryPriceToken,
  getYieldEntrySimulations,
  projectYieldEntry,
  resolveYieldEntryTokenBalance,
  type YieldEntryProjectionInput,
  type YieldEntryReadiness,
} from "../../yield-entry/index.ts";
import { resolveYieldSummaryView } from "../../yield-summary/index.ts";
import type {
  EarnSelection,
  EarnSelectionView,
  EarnTokenOption,
} from "./earn-selection/types.ts";
import { getSearchTerms, matchesSearchTerms } from "./search.ts";

export type EarnTokenSelectionItem = EarnTokenOption & {
  /** Positive balance worth showing; the UI formats it. */
  readonly fundedAmount: BigNumber | null;
  /** USD value of `fundedAmount` when priced. */
  readonly fundedUsd: BigNumber | null;
};

const positiveAmount = (option: EarnTokenOption) =>
  option.amount?.isGreaterThan(0) ? option.amount : null;

const toSelectionItem = (
  option: EarnTokenOption,
  prices: Prices | null
): EarnTokenSelectionItem => {
  const amount = positiveAmount(option);
  const price = amount
    ? (prices?.getByToken(option.token)?.price ?? null)
    : null;
  const funded =
    amount !== null && isFundedBalance({ amount, priceUsd: price });
  return {
    ...option,
    fundedAmount: funded ? amount : null,
    fundedUsd: funded && price?.isGreaterThan(0) ? amount.times(price) : null,
  };
};

/** The listed tokens with their funded balances; the same for the same reads. */
const selectionItems = identityMemo(
  (options: ReadonlyArray<EarnTokenOption>, prices: Prices | null) =>
    options.map((option) => toSelectionItem(option, prices))
);

/** The tokens a search matches; the same for the same tokens and search. */
const matchingItems = identityMemo(
  (all: ReadonlyArray<EarnTokenSelectionItem>, search: string) => {
    const searchTerms = getSearchTerms(search);
    return searchTerms.length > 0
      ? all.filter((option) =>
          matchesSearchTerms(searchTerms, [
            option.token.name,
            option.token.symbol,
            option.token.address,
          ])
        )
      : all;
  }
);

/** The tokens the token sheet lists, filtered by its search. */
export const earnTokenSelection = ({
  prices,
  search,
  view,
}: {
  /** The prices of the positive balances, as Earn ranks them with. */
  readonly prices: Prices | null;
  readonly search: string;
  readonly view: EarnSelectionView;
}) => {
  const { tokenOptions } = view.resources;
  const all = selectionItems(tokenOptions.items, prices);
  const filtered = matchingItems(all, search);
  return {
    all,
    filtered,
    isLoading:
      view.loading.wallet ||
      view.loading.tokens ||
      view.loading.initialSelection ||
      (tokenOptions.waiting && all.length === 0),
    selected: view.selection.token,
  } as const;
};

/** The tokens to price for the token sheet: every positive balance. */
export const positiveBalanceTokens = (view: EarnSelectionView) =>
  view.resources.tokenOptions.items.flatMap((option) =>
    positiveAmount(option) === null ? [] : [option.token]
  );

/**
 * The yields a search and category leave, in the chosen order; the same
 * for the same yields, search, category, order and campaign yields.
 */
const listedYields = identityMemo(
  (
    all: ReadonlyArray<EarnYieldWithProvider>,
    search: string,
    category: YieldCategory | null,
    sort: YieldSort,
    campaignYieldIds: ReadonlySet<YieldId>
  ) => {
    const searchTerms = getSearchTerms(search);
    const searchFiltered =
      searchTerms.length > 0
        ? all.filter((item) =>
            matchesSearchTerms(searchTerms, [
              item.token.name,
              item.token.symbol,
              item.metadata.name,
              item.provider?.name,
              ...getYieldRewardTokens(item).flatMap((rewardToken) => [
                rewardToken.name,
                rewardToken.symbol,
              ]),
            ])
          )
        : all;
    const inView = searchFiltered.filter(
      (item) => !category || getYieldCategory(item) === category
    );
    return sort === "recommended"
      ? pinCampaignYields(inView, campaignYieldIds)
      : sortYields(inView, sort);
  }
);

/**
 * The yields the yield sheet lists: filtered by its search and, while Earn
 * groups yields by category, by the selected one; in the chosen order. The
 * recommended order pins campaign yields first in their run; a chosen sort
 * orders every yield, campaign yields included.
 */
export const earnYieldSelection = ({
  campaignYieldIds,
  categoryGrouping,
  search,
  sort,
  view,
}: {
  /** The yields that show a campaign, upcoming and paused ones included. */
  readonly campaignYieldIds: ReadonlySet<YieldId>;
  readonly categoryGrouping: boolean;
  readonly search: string;
  readonly sort: YieldSort;
  readonly view: EarnSelectionView;
}) => {
  const all = view.resources.yields.items;
  const tokenOptions = view.resources.tokenOptions;
  return {
    all,
    filtered: listedYields(
      all,
      search,
      categoryGrouping ? view.selection.category : null,
      sort,
      campaignYieldIds
    ),
    isLoading:
      view.loading.wallet ||
      view.loading.initialSelection ||
      view.loading.yields ||
      (tokenOptions.waiting && tokenOptions.items.length === 0),
    selected: view.selection.yield,
  } as const;
};

/**
 * The selection a submitted validation stands for: a new category, yield or
 * token starts it over.
 */
export const earnValidationKey = (selection: EarnSelection): string =>
  compositeKey([
    selection.category,
    selection.yield?.id ?? null,
    selection.token ? tokenString(selection.token.token) : null,
  ]);

/** The wallet as the Earn form's entry reads it. */
export type EarnEntryWallet = Readonly<{
  connected: boolean;
  connecting: boolean;
  ready: boolean;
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

/**
 * Whether the Earn page can present yet: a token is selected, the wallets
 * have started and none is connecting.
 */
const earnAppLoading = (view: EarnSelectionView, wallet: EarnEntryWallet) =>
  !view.selection.token || !wallet.ready || wallet.connecting;

/**
 * What gates and enriches the entry beyond its selection: the selected
 * yield's campaign and the wallet's standing in it, the KYC gate, and the
 * confidential balances the owner revealed.
 */
export type EarnEntryGates = Readonly<{
  campaign: YieldCampaignView | null;
  campaignStanding: WalletCampaignStanding;
  kyc: Readonly<{ blocking: boolean; loading: boolean }>;
  revealed: RevealedBalances | null;
}>;

/** No campaign, no KYC, nothing revealed. */
export const noEarnEntryGates: EarnEntryGates = {
  campaign: null,
  campaignStanding: { _tag: "Unknown" },
  kyc: { blocking: false, loading: false },
  revealed: null,
};

/** What the entry needs besides the selection, before its estimates. */
const entryProjectionInput = ({
  externalProviders,
  gates,
  view,
  wallet,
}: {
  readonly externalProviders: boolean;
  readonly gates: EarnEntryGates;
  readonly view: EarnSelectionView;
  readonly wallet: EarnEntryWallet;
}): YieldEntryProjectionInput => {
  const selectedYield = view.selection.yield;
  const selectedToken = view.selection.token?.token ?? null;
  const tokenOption = view.selection.token;
  const balance = resolveYieldEntryTokenBalance({
    owner: wallet.address,
    publicAmount:
      tokenOption && tokenOption.amount !== null
        ? exactDecimal(tokenOption.amount)
        : null,
    token: selectedToken,
    values: gates.revealed,
    yield: selectedYield,
  });
  const appLoading = earnAppLoading(view, wallet);
  const isFetching =
    view.loading.positions ||
    view.resources.tokenOptions.waiting ||
    view.resources.yields.waiting;
  const readiness = ((): YieldEntryReadiness => {
    if (view.empty.yields) return { _tag: "Blocked" };
    if (appLoading) return { _tag: "Loading" };
    if (isFetching) return { _tag: "Refreshing" };
    if (!view.can.submit) return { _tag: "Blocked" };
    return { _tag: "Ready" };
  })();
  const connected = wallet.connected;
  return {
    amountInitialization: "PreserveIntent",
    availableAmount: balance.availableAmount,
    campaign: gates.campaign,
    campaignStanding: gates.campaignStanding,
    connected,
    entry: {
      amount: fromAmountValue(view.form.stakeAmount),
      selectedProviderOption: view.form.providerOption,
      token: selectedToken,
      tronResource: view.form.tronResource,
      useMaxAmount: view.form.useMaxAmount,
      validators: new Map(
        view.selection.validators.map((validator) => [validator.key, validator])
      ),
      yield: selectedYield,
    },
    externalProviders,
    hasNoYields: view.empty.yields,
    isKycBlocking: gates.kyc.blocking,
    isKycLoading: gates.kyc.loading,
    isLedgerAccountPlaceholder:
      connected && wallet.isLedgerLiveAccountPlaceholder,
    providers: resolveYieldSummaryView({
      validators: view.selection.validators,
      yield: selectedYield,
    }).providers,
    readiness,
    selectedYieldHasActivePosition: selectedYield
      ? hasActivePositionForYield(
          view.resources.positions.data,
          selectedYield.id
        )
      : false,
    validateAmount: connected && view.form.amountTouched,
    wallet: {
      additionalAddresses: connected ? wallet.additionalAddresses : null,
      address: connected ? wallet.address : null,
      isLedgerLive: wallet.isLedgerLive,
    },
  };
};

/**
 * What the entry asks the API to estimate: the fee of the amount as it
 * stands, and the gas Max must leave of a gas token balance.
 */
export const earnEntrySimulations = (input: {
  readonly externalProviders: boolean;
  readonly gates: EarnEntryGates;
  readonly view: EarnSelectionView;
  readonly wallet: EarnEntryWallet;
}) => getYieldEntrySimulations(entryProjectionInput(input));

/** The prices request of the selected yield's tokens; null without one. */
export const earnEntryPricesRequest = (view: EarnSelectionView) => {
  const selectedYield = view.selection.yield;
  return getTokensPricesRequest({
    token: getYieldEntryPriceToken(
      selectedYield,
      view.selection.token?.token ?? null
    ),
    yieldDto: selectedYield,
  });
};

/**
 * The Earn form's entry as the page shows it: the amount's limits, fills and
 * validation, the call to action, the network fee and the estimated rewards.
 */
export const earnEntry = ({
  externalProviders,
  fee,
  gates,
  hideGasFee,
  prices,
  reserve,
  submittedValidationKey,
  view,
  wallet,
}: {
  readonly externalProviders: boolean;
  readonly fee: SimulationRead;
  readonly gates: EarnEntryGates;
  readonly hideGasFee: boolean;
  /** The prices of the selected yield's tokens. */
  readonly prices: Prices | null;
  readonly reserve: SimulationRead;
  /** The selection whose submit last failed validation, if any. */
  readonly submittedValidationKey: string | null;
  readonly view: EarnSelectionView;
  readonly wallet: EarnEntryWallet;
}) => {
  const input = entryProjectionInput({
    externalProviders,
    gates,
    view,
    wallet,
  });
  const selectedYield = input.entry.yield;
  const selectedToken = input.entry.token;
  const gasReserve = getMaxGasReserve({
    simulation: reserve.simulation,
    stakeToken: selectedToken,
    yieldDto: selectedYield,
  });
  const projection = projectYieldEntry({
    gasReserve,
    input,
    submitted: submittedValidationKey === earnValidationKey(view.selection),
  });
  const { errors } = projection.validation;
  // An amount that cannot be used says so; its fee would only add noise.
  const amountUsable =
    !errors.stakeAmountGreaterThanAvailableAmount &&
    !errors.stakeAmountGreaterThanMax &&
    !errors.stakeAmountLessThanMin;
  const balance = resolveYieldEntryTokenBalance({
    owner: wallet.address,
    publicAmount:
      view.selection.token && view.selection.token.amount !== null
        ? exactDecimal(view.selection.token.amount)
        : null,
    token: selectedToken,
    values: gates.revealed,
    yield: selectedYield,
  });
  const priceToken = getYieldEntryPriceToken(selectedYield, selectedToken);
  const symbol = selectedToken?.symbol ?? "";
  const summary = resolveYieldSummaryView({
    validators: view.selection.validators,
    yield: selectedYield,
  });
  const validators = view.selection.validators;
  return {
    /** The user entered an amount, or the yield forces the balance. */
    amountEntered: view.form.amountTouched,
    /** The amount as typed, a decimal string; `""` for none. */
    amountValue: view.form.stakeAmount,
    appLoading: input.readiness._tag === "Loading",
    /** Why the balance cannot fund any entry, known before typing. */
    balanceWarning: projection.balanceWarning,
    // A hidden balance has no known maximum yet; a gas token one waits for
    // the gas Max must leave.
    canFillMax: !balance.hiddenTokenBalance && projection.maxAmount !== null,
    /** Max has nothing to fill, such as a balance the gas would use up. */
    maxFillsNothing: projection.maxAmount?.isZero() ?? false,
    maxAmount: projection.maxAmount,
    /** Min fills in a minimum the balance can fund. */
    canFillMin: projection.canFillMin,
    /** What the amount means for the yield's earning Campaign. */
    campaignNotice: projection.campaignNotice,
    minAmount: projection.minAmount,
    connected: input.connected,
    cta: projection.cta,
    estimatedRewards: projection.estimatedRewards,
    hiddenTokenBalance: balance.hiddenTokenBalance,
    /** A confidential balance the owner revealed and may hide again. */
    revealedTokenBalance: balance.revealedTokenBalance,
    /** The action the entry submits, once it can be prepared. */
    preparation: projection.preparation,
    maxGasReserveNote: projection.constraints.forceMax
      ? null
      : getMaxGasReserveNote({
          availableAmount: input.availableAmount,
          hidden: hideGasFee,
          maximum: projection.constraints.maximum,
          reserve: gasReserve,
          reservePending: reserve.pending,
          stakeToken: selectedToken,
          yieldDto: selectedYield,
        }),
    networkFee: getNetworkFeeEstimate({
      connected: input.connected,
      hidden: hideGasFee,
      pending: amountUsable && fee.pending,
      prices,
      simulation: amountUsable ? fee.simulation : null,
    }),
    priceUsd:
      prices && priceToken && selectedYield
        ? getTokenPriceInUSD({
            amount: projection.amount,
            baseToken: selectedYield.token,
            pricePerShare: null,
            prices,
            token: priceToken,
          })
        : null,
    providers: summary.providers,
    rewardToken: summary.rewardToken,
    rewardsTokenSymbol:
      selectedYield && isBittensorStaking(selectedYield.id)
        ? (validators[0]?.subnet?.tokenSymbol ?? symbol)
        : symbol,
    selectedStake: selectedYield,
    selectedToken,
    selectedTokenAvailableAmount:
      input.availableAmount === null
        ? null
        : { amount: input.availableAmount, symbol },
    selectedValidators: input.entry.validators,
    stakeAmount: projection.amount,
    // The maximum the amount is told to stay under, unless it is the balance.
    stakeMaxAmount:
      selectedYield &&
      projection.constraints.maximum &&
      !projection.constraints.forceMax
        ? projection.constraints.allowedMaximum
        : null,
    // The minimum as the token can hold it: what Min fills in and the limit
    // the amount is told to reach.
    stakeMinAmount: selectedYield ? projection.minAmount : null,
    symbol,
    tronResource: view.form.tronResource,
    validation: projection.validation,
    yieldType: selectedYield ? getExtendedYieldType(selectedYield) : null,
  } as const;
};
