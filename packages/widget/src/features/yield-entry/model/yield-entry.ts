import type BigNumber from "bignumber.js";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  ActionCommand,
  type ActionSimulation,
} from "../../../domain/earn/action-models.ts";
import {
  getLiveCampaignBalance,
  getWalletCampaignStanding,
  type WalletCampaignRewardsPage,
  type WalletCampaignStanding,
} from "../../../domain/earn/campaign-rewards.ts";
import {
  type CampaignAtTime,
  getCampaignLifecycle,
  getCampaignMinimum,
  getCampaignMinimumShortfall,
  isCampaignEarning,
} from "../../../domain/earn/campaign.ts";
import type { RevealedBalances } from "../../../domain/earn/confidential-balance.ts";
import {
  getConfidentialChainId,
  isConfidentialYield,
} from "../../../domain/earn/confidential.ts";
import {
  getMaxAmount,
  getMinStakeAmount,
  getMinUnstakeAmount,
  isForceMaxAmount,
  stakeTokenSameAsGasToken,
} from "../../../domain/earn/stake.ts";
import type { TronResource } from "../../../domain/earn/tron-resource.ts";
import {
  type EarnValidator,
  exceedsMaxSelectedValidators,
} from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getTokensPricesRequest,
  getYieldActionArg,
  isBittensorStaking,
  resolveYieldProviderOption,
} from "../../../domain/earn/yield.ts";
import {
  exactZero,
  roundUpToTokenDecimals,
  truncateToTokenDecimals,
} from "../../../domain/finance/exact.ts";
import { getTokenPriceInUSD } from "../../../domain/finance/price.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import type { ProviderOption } from "../../../domain/identity/identifiers.ts";
import {
  equalTokens,
  getTokenArgumentAddress,
  tokenString,
  type Token,
} from "../../../domain/token/token.ts";
import type { EnterReviewIntake } from "../../../domain/yield-flow/enter-review-intake.ts";
import type {
  ApiInputReadError,
  ApiReadError,
} from "../../../queries/conventions.ts";
import {
  type EarnPositionsResults,
  heldInYield,
  unseenYieldIds,
} from "../../../queries/earn-positions/earn-positions.ts";
import {
  canAskHostToConnect,
  hostClosesYield,
} from "../../../services/config/external-provider-snapshot.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import {
  type YieldEntrySupport,
  yieldActionSupport,
} from "../../../services/wallet/yield-action-support.ts";
import { toPresentable } from "../../../shared/effect/async-result.ts";
import { fromAmountValue } from "../../../shared/lib/amount-value.ts";
import type { WalletShare } from "../../wallet/index.ts";
import { getYieldEstimatedRewards } from "../../yield-presentation/index.ts";
import { resolveYieldSummaryView } from "../../yield-summary/index.ts";
import {
  confidentialEntryUnderlying,
  resolveYieldEntryTokenBalance,
} from "./confidential-token-balance.ts";
import { getNetworkFeeEstimate, projectEntryMax } from "./network-fee.ts";

export type YieldEntryContext = Readonly<{
  wallet: Pick<WalletShare, "connection" | "ready">;
  configuration: Pick<WidgetConfig, "externalProviders" | "hideGasFee">;
  kyc: Readonly<{ blocking: boolean; loading: boolean }>;
  campaign: CampaignAtTime | null;
  queries: Readonly<{
    /** All positions, not just the balances selected for a top-up. */
    positions?: EarnPositionsResults["positions"];
    campaignRewards?: AsyncResult.AsyncResult<
      typeof WalletCampaignRewardsPage.Type,
      ApiReadError
    >;
    /** A query accessor is undefined while its arguments are being resolved. */
    revealed?: AsyncResult.AsyncResult<RevealedBalances, never> | undefined;
    entryPrices?:
      | AsyncResult.AsyncResult<Prices, ApiInputReadError>
      | undefined;
    feeSimulation?:
      | AsyncResult.AsyncResult<ActionSimulation, ApiInputReadError>
      | undefined;
    reserveSimulation?:
      | AsyncResult.AsyncResult<ActionSimulation, ApiInputReadError>
      | undefined;
  }>;
}>;

type YieldEntryReadiness =
  | "Empty"
  | "Loading"
  | "Refreshing"
  | "Ineligible"
  | "Ready";

type YieldEntryInput<T extends Token | null = Token | null> =
  YieldEntryContext &
    Readonly<{
      readiness: YieldEntryReadiness;
      selectedYieldHasActivePosition: boolean;
      publicAmount: BigNumber | null;
      /** Null defaults to Min. An empty string is the user's explicit choice. */
      amount: string | null;
      validateAmount: boolean;
      submitted: boolean;
      selectedProviderOption: ProviderOption | null;
      token: T;
      tronResource: TronResource | null;
      useMaxAmount: boolean;
      validators: ReadonlyArray<EarnValidator>;
      yield: EarnYieldWithProvider | null;
    }>;

const valueOf = <A, E>(read: AsyncResult.AsyncResult<A, E> | undefined) =>
  read ? Option.getOrNull(AsyncResult.value(read)) : null;

/**
 * Whether the selected yield is an Unchecked Yield no earlier read had a
 * position in, so the wallet may hold one there or not.
 */
const holdingUnknown = ({
  queries,
  yield: selectedYield,
}: Pick<YieldEntryInput, "queries" | "yield">) => {
  const read = valueOf(queries.positions);
  return (
    read !== null &&
    selectedYield !== null &&
    unseenYieldIds(read).includes(selectedYield.id)
  );
};

/**
 * Neither a missing rewards read nor an unchecked yield is evidence that the
 * wallet holds nothing.
 */
const campaignStandingOf = (
  input: YieldEntryInput,
  connected: boolean
): WalletCampaignStanding => {
  const { campaign, queries, yield: selectedYield } = input;
  if (!selectedYield) return { _tag: "Unknown" };
  if (!campaign || !connected) return { _tag: "Counted", held: exactZero() };
  const rewards = valueOf(queries.campaignRewards);
  if (!rewards) return { _tag: "Unknown" };
  const { balances } = heldInYield(queries.positions, selectedYield.id);
  const standing = getWalletCampaignStanding({
    liveBalance: getLiveCampaignBalance(
      balances,
      tokenString(selectedYield.token)
    ),
    rewards:
      rewards.items.find((item) => item.campaignId === campaign.campaign.id) ??
      null,
  });
  return standing._tag === "Counted" && holdingUnknown(input)
    ? { _tag: "Unknown" }
    : standing;
};

/** Why the selected yield cannot be entered as selected, for the CTA. */
type YieldEntrySelectionBlocker =
  | "SelectProvider"
  | "SelectValidator"
  | "TooManyValidators"
  | "YieldClosed";

const blockedSelection = (blocker: YieldEntrySelectionBlocker) =>
  ({ _tag: "Blocked", blocker }) as const;

/**
 * What the enter needs chosen: the yield open to deposits, the provider it
 * requires and the validators it requires, no more than its network takes
 * (a top-up stakes with all of its position's), built as its arguments.
 */
const resolveYieldEntrySelection = (
  selectedYield: EarnYieldWithProvider,
  entry: YieldEntryInput,
  validators: ReadonlyArray<EarnValidator>
) => {
  // The yield read last can predate the host's latest list.
  if (
    !selectedYield.status.enter ||
    hostClosesYield(entry.configuration.externalProviders, selectedYield.id)
  )
    return blockedSelection("YieldClosed");
  if (
    getYieldActionArg(selectedYield, "enter", "providerId")?.required &&
    !entry.selectedProviderOption
  ) {
    return blockedSelection("SelectProvider");
  }
  const severalValidators = getYieldActionArg(
    selectedYield,
    "enter",
    "validatorAddresses"
  )?.required;
  if (
    severalValidators &&
    exceedsMaxSelectedValidators(selectedYield.network, validators.length)
  ) {
    return blockedSelection("TooManyValidators");
  }

  const validatorArguments = (() => {
    if (severalValidators) {
      return validators.length > 0
        ? {
            validatorAddresses: validators.map(
              (validator) => validator.address
            ),
          }
        : null;
    }

    const subnetIdRequired = Boolean(
      getYieldActionArg(selectedYield, "enter", "subnetId")?.required
    );
    const validatorAddressRequired = Boolean(
      getYieldActionArg(selectedYield, "enter", "validatorAddress")?.required
    );
    if (!validatorAddressRequired && !subnetIdRequired) return {};

    const validator = validators[0];
    if (!validator) return null;

    const subnetId = subnetIdRequired ? validator.subnet?.id : undefined;
    if (subnetIdRequired && subnetId === undefined) return null;

    return {
      validatorAddress: validator.address,
      ...(subnetId === undefined ? {} : { subnetId }),
    };
  })();
  return validatorArguments
    ? ({ _tag: "Ready", validatorArguments } as const)
    : blockedSelection("SelectValidator");
};

/** The fee simulation and Review use the very same executable command. */
const entryCommands = (
  input: YieldEntryInput,
  validators: ReadonlyArray<EarnValidator>
) => {
  const {
    yield: selectedYield,
    token,
    wallet: { connection },
  } = input;
  if (!selectedYield || !token || connection.status !== "connected")
    return null;
  const selection = resolveYieldEntrySelection(
    selectedYield,
    input,
    validators
  );
  if (selection._tag === "Blocked") return selection;
  return {
    _tag: "Ready",
    command: (amount: BigNumber, useMaxAmount: boolean) =>
      ActionCommand.make({
        address: connection.address,
        yieldId: selectedYield.id,
        arguments: {
          amount: amount.toFixed(),
          inputToken: getTokenArgumentAddress(token),
          ...(connection.isLedgerLive
            ? { ledgerWalletApiCompatible: true }
            : {}),
          ...(input.tronResource ? { tronResource: input.tronResource } : {}),
          ...(useMaxAmount ? { useMaxAmount: true } : {}),
          ...(input.selectedProviderOption
            ? { providerId: input.selectedProviderOption }
            : {}),
          ...selection.validatorArguments,
          ...connection.additionalAddresses,
        },
      }),
  } as const;
};

type YieldEntryCtaActionOf<Tag extends string> = Readonly<{
  readonly _tag: Tag;
  readonly disabled: boolean;
  readonly loading: boolean;
}>;

type YieldEntryCtaAction =
  | YieldEntryCtaActionOf<"AddLedgerAccount">
  | YieldEntryCtaActionOf<"ConnectWallet">
  | (YieldEntryCtaActionOf<"Submit"> &
      Readonly<{
        /** Why the disabled CTA cannot submit, once nothing is loading. */
        readonly blocker: YieldEntryCtaBlocker | null;
      }>);

export type YieldEntryCta =
  | Readonly<{ readonly _tag: "Hidden" }>
  | YieldEntryCtaAction;

type YieldEntryValidationErrors = Readonly<{
  readonly stakeAmountGreaterThanAvailableAmount: boolean;
  readonly stakeAmountGreaterThanMax: boolean;
  readonly stakeAmountIsZero: boolean;
  readonly stakeAmountLessThanMin: boolean;
  readonly tronResource: boolean;
}>;

/** Why a connected entry cannot be submitted, for the CTA to name. */
export type YieldEntryCtaBlocker =
  | "AboveMaximum"
  | "BalanceUnavailable"
  | "BelowMinimum"
  | "EnterAmount"
  | "InsufficientBalance"
  /** The wallet can't sign every entry, and its positions couldn't be read. */
  | "PositionUnavailable"
  | "VerifyIdentity"
  | "WalletUnsupported"
  | YieldEntrySelectionBlocker;

/** What of the entry the named wallet can't sign, for the form to say. */
type YieldEntryWalletLimit = Readonly<{
  reason: "top_up" | "yield";
  wallet: string;
}>;

const walletLimitReason = {
  Supported: null,
  TopUpUnsupported: "top_up",
  Unknown: null,
  YieldUnsupported: "yield",
} as const satisfies Record<
  YieldEntrySupport,
  YieldEntryWalletLimit["reason"] | null
>;

const getWalletLimit = (
  support: YieldEntrySupport,
  { connector }: WalletShare["connection"]
): YieldEntryWalletLimit | null => {
  const reason = walletLimitReason[support];
  return reason === null || connector === null
    ? null
    : { reason, wallet: connector.name };
};

const getYieldEntryCta = ({
  blocker,
  connected,
  hostConnects,
  kycBlocking,
  kycLoading,
  ledgerAccountPlaceholder,
  preparationAvailable,
  readiness,
  unsupportedNetwork,
}: {
  readonly blocker: YieldEntryCtaBlocker | null;
  readonly connected: boolean;
  /** The host connects its own wallet, and can't be asked to. */
  readonly hostConnects: boolean;
  readonly kycBlocking: boolean;
  readonly kycLoading: boolean;
  readonly ledgerAccountPlaceholder: boolean;
  readonly preparationAvailable: boolean;
  readonly readiness: YieldEntryReadiness;
  /** The wallet is connected on a network the Widget does not support. */
  readonly unsupportedNetwork: boolean;
}): YieldEntryCta => {
  if (connected && readiness === "Empty") return { _tag: "Hidden" };
  if (connected && !ledgerAccountPlaceholder) {
    const disabled =
      readiness !== "Ready" || !preparationAvailable || kycBlocking;
    const loading = readiness === "Refreshing" || kycLoading;
    const settled = disabled && !loading && readiness !== "Loading";
    return {
      _tag: "Submit",
      blocker: settled ? blocker : null,
      disabled,
      loading,
    };
  }
  // The user can still switch the host's wallet back from here.
  if (hostConnects && !unsupportedNetwork) return { _tag: "Hidden" };
  const appLoading = readiness === "Loading";
  return {
    _tag: ledgerAccountPlaceholder ? "AddLedgerAccount" : "ConnectWallet",
    disabled: appLoading,
    loading: appLoading,
  };
};

type YieldAmountConstraintsInput = Readonly<{
  readonly availableAmount: BigNumber | null;
  readonly yield: EarnYieldWithProvider | null;
}> &
  (
    | Readonly<{
        readonly type: "enter";
        readonly selectedYieldHasActivePosition: boolean;
      }>
    | Readonly<{
        readonly type: "exit";
        readonly pricePerShare: BigNumber | null;
        /** The decimals of the token the exit amount is in. */
        readonly tokenDecimals: number;
      }>
  );

const resolveMinimum = (
  input: YieldAmountConstraintsInput,
  forceMax: boolean
) => {
  if (forceMax) return input.availableAmount;
  if (!input.yield) return null;

  return input.type === "enter"
    ? getMinStakeAmount(input.yield, input.selectedYieldHasActivePosition)
    : getMinUnstakeAmount({
        pricePerShare: input.pricePerShare,
        tokenDecimals: input.tokenDecimals,
        yieldDto: input.yield,
      });
};

const resolveMaximum = (
  input: YieldAmountConstraintsInput,
  forceMax: boolean,
  candidate: BigNumber | null
) => {
  if (forceMax) return input.availableAmount;
  return candidate?.isGreaterThan(0) ? candidate : null;
};

export const getYieldAmountConstraints = (
  input: YieldAmountConstraintsInput
) => {
  const amountArgument = input.yield
    ? getYieldActionArg(input.yield, input.type, "amount")
    : null;
  const forceMax = isForceMaxAmount(amountArgument);
  const minimum = resolveMinimum(input, forceMax);
  const configuredMaximum = amountArgument?.maximum;
  const candidateMaximum = configuredMaximum == null ? null : configuredMaximum;
  const maximum = resolveMaximum(input, forceMax, candidateMaximum);
  const allowedMaximum = getMaxAmount({
    availableAmount: input.availableAmount ?? exactZero(),
    gasEstimateTotal: exactZero(),
    integrationMaxLimit: maximum,
  });

  return {
    allowedMaximum,
    allowedMinimum: minimum ?? exactZero(),
    forceMax,
    maximum,
    minimum,
  } as const;
};

/** Validate the amount that can be sent, even when its balance is confidential. */
const validateEntryAmount = (
  amount: BigNumber,
  availableAmount: BigNumber | null,
  { allowedMinimum, maximum }: ReturnType<typeof getYieldAmountConstraints>
) => {
  const amountGreaterThanAvailable =
    availableAmount?.isLessThan(amount) ?? false;
  const amountGreaterThanMaximum = maximum?.isLessThan(amount) ?? false;
  const amountIsZero = !amount.isFinite() || !amount.isGreaterThan(0);
  const amountLessThanMinimum = amount.isLessThan(allowedMinimum);
  return {
    amountGreaterThanAvailable,
    amountGreaterThanMaximum,
    amountIsZero,
    amountLessThanMinimum,
    usable:
      !amountGreaterThanAvailable &&
      !amountGreaterThanMaximum &&
      !amountIsZero &&
      !amountLessThanMinimum,
  };
};

const getYieldEntryValidation = ({
  amountValidation,
  selectedYield,
  submitted,
  tronResource,
  validateAmount,
}: {
  readonly amountValidation: ReturnType<typeof validateEntryAmount>;
  readonly selectedYield: EarnYieldWithProvider | null;
  readonly submitted: boolean;
  readonly tronResource: TronResource | null;
  readonly validateAmount: boolean;
}) => {
  const errors: YieldEntryValidationErrors = {
    stakeAmountGreaterThanAvailableAmount:
      validateAmount && amountValidation.amountGreaterThanAvailable,
    stakeAmountGreaterThanMax:
      validateAmount && amountValidation.amountGreaterThanMaximum,
    stakeAmountIsZero: validateAmount && amountValidation.amountIsZero,
    stakeAmountLessThanMin:
      validateAmount && amountValidation.amountLessThanMinimum,
    tronResource:
      validateAmount &&
      Boolean(
        selectedYield &&
        getYieldActionArg(selectedYield, "enter", "tronResource")?.required
      ) &&
      !tronResource,
  };

  return {
    errors,
    hasErrors: Object.values(errors).some(Boolean),
    submitted: validateAmount && submitted,
  } as const;
};

/**
 * The first reason, in the order the user can act on them: a wallet that can't
 * sign the entry or a yield closed to deposits first, as nothing else helps,
 * then identity, an Unknown Earn Balance, the amount, and last a provider or
 * validator still to choose. The limits hold for a hidden confidential balance
 * too, as submission checks them either way.
 */
const getYieldEntryCtaBlocker = ({
  amountValidation,
  balanceUnavailable,
  balanceWarning,
  forceMax,
  kycBlocking,
  selectionBlocker,
  support,
}: {
  readonly amountValidation: ReturnType<typeof validateEntryAmount>;
  readonly balanceUnavailable: boolean;
  readonly balanceWarning: YieldEntryBalanceWarning | null;
  readonly forceMax: boolean;
  readonly kycBlocking: boolean;
  readonly selectionBlocker: YieldEntrySelectionBlocker | null;
  readonly support: YieldEntrySupport;
}): YieldEntryCtaBlocker | null => {
  if (support === "Unknown") return "PositionUnavailable";
  if (support !== "Supported") return "WalletUnsupported";
  if (selectionBlocker === "YieldClosed") return "YieldClosed";
  if (kycBlocking) return "VerifyIdentity";
  if (balanceUnavailable) return "BalanceUnavailable";
  if (balanceWarning) return "InsufficientBalance";
  // A force-max yield takes the whole balance, so a zero amount means none.
  if (amountValidation.amountIsZero)
    return forceMax ? "InsufficientBalance" : "EnterAmount";
  if (amountValidation.amountGreaterThanAvailable) return "InsufficientBalance";
  if (amountValidation.amountLessThanMinimum) return "BelowMinimum";
  if (amountValidation.amountGreaterThanMaximum) return "AboveMaximum";
  return selectionBlocker;
};

/**
 * Why the balance alone cannot fund an entry, known before any amount is
 * typed: there is none, or less than the yield's minimum. Only a known
 * balance of a connected wallet has one.
 */
type YieldEntryBalanceWarning =
  | Readonly<{ readonly _tag: "NoBalance" }>
  | Readonly<{ readonly _tag: "BelowMinimum"; readonly minimum: BigNumber }>;

const getYieldEntryBalanceWarning = ({
  availableAmount,
  connected,
  forceMax,
  minimum,
}: {
  readonly availableAmount: BigNumber | null;
  readonly connected: boolean;
  readonly forceMax: boolean;
  readonly minimum: BigNumber;
}): YieldEntryBalanceWarning | null => {
  if (!connected || availableAmount === null) return null;
  if (availableAmount.isZero()) return { _tag: "NoBalance" };
  if (!forceMax && availableAmount.isLessThan(minimum)) {
    return { _tag: "BelowMinimum", minimum };
  }
  return null;
};

/**
 * The least amount the entry takes, and what Min fills in: the yield's
 * minimum, rounded up to what the token can hold so the amount sent, cut to
 * the token's decimals, still meets it. A yield without a minimum, or one
 * that takes the whole balance, has none.
 */
const getMinEntryAmount = ({
  forceMax,
  minimum,
  token,
}: {
  readonly forceMax: boolean;
  readonly minimum: BigNumber;
  readonly token: Token | null;
}) => {
  if (forceMax || !minimum.isGreaterThan(0)) return null;
  return token ? roundUpToTokenDecimals(minimum, token.decimals) : minimum;
};

/**
 * What the amount means for the yield's earning Campaign: how much more a
 * typed amount needs to reach the Campaign Minimum, counting what the wallet
 * already holds, or that the campaign excludes the wallet. The minimum counts
 * the yield's own token, so another entry token says nothing; so does a
 * standing still unknown.
 */
type YieldEntryCampaignNotice =
  | Readonly<{
      readonly _tag: "BelowCampaignMinimum";
      readonly minimum: BigNumber;
      readonly shortfall: BigNumber;
      readonly token: Token;
    }>
  | Readonly<{ readonly _tag: "NotEligible" }>;

const getYieldEntryCampaignNotice = (
  { campaign, token, yield: selectedYield }: YieldEntryInput,
  amount: BigNumber,
  standing: WalletCampaignStanding
): YieldEntryCampaignNotice | null => {
  if (
    !campaign ||
    !isCampaignEarning(getCampaignLifecycle(campaign.campaign, campaign.now))
  ) {
    return null;
  }
  if (standing._tag === "NotEligible") return { _tag: "NotEligible" };
  if (
    standing._tag === "Unknown" ||
    !selectedYield ||
    !token ||
    !equalTokens(token, selectedYield.token) ||
    !amount.isGreaterThan(0)
  ) {
    return null;
  }

  const minimum = getCampaignMinimum(campaign.campaign);
  const shortfall = getCampaignMinimumShortfall({
    campaign: campaign.campaign,
    balance: standing.held.plus(amount),
  });
  return minimum && shortfall?.isGreaterThan(0)
    ? {
        _tag: "BelowCampaignMinimum",
        minimum,
        shortfall,
        token: selectedYield.token,
      }
    : null;
};

type Submission =
  | Readonly<{
      _tag:
        | "AddLedgerAccount"
        | "ConnectWallet"
        | "Invalid"
        | "KycBlocked"
        | "Unavailable"
        | "WrongNetwork";
    }>
  | Readonly<{ _tag: "StartYieldFlow"; intake: EnterReviewIntake }>;

const submissionFor = (
  {
    wallet: { connection },
    token,
    selectedProviderOption,
    kyc,
  }: YieldEntryInput,
  cta: YieldEntryCta,
  invalid: boolean,
  request: ActionCommand | null,
  wrongNetwork: boolean,
  standing: WalletCampaignStanding
): Submission => {
  if (cta._tag === "Hidden") return { _tag: "Unavailable" };
  if (cta._tag !== "Submit") {
    return cta.disabled ? { _tag: "Unavailable" } : { _tag: cta._tag };
  }
  if (wrongNetwork) return { _tag: "WrongNetwork" };
  if (invalid) return { _tag: "Invalid" };
  if (!request || !token || !connection.network) return { _tag: "Unavailable" };
  if (kyc.blocking) return { _tag: "KycBlocked" };
  if (cta.disabled || cta.loading) return { _tag: "Unavailable" };
  return {
    _tag: "StartYieldFlow",
    intake: {
      request,
      selectedToken: token,
      selectedProviderOption,
      network: connection.network,
      campaignStanding:
        standing._tag === "Counted"
          ? { _tag: "Counted", held: standing.held.toString(10) }
          : standing,
    },
  };
};

/** Resolve once, before the estimates: typing changes the fee but not Max's request. */
const resolveEntry = (input: YieldEntryInput, confidential: boolean) => {
  const {
    token,
    yield: selectedYield,
    wallet: { connection, ready },
  } = input;
  const { externalProviders } = input.configuration;
  const connected = connection.status === "connected";
  const wrongNetwork =
    connected &&
    selectedYield !== null &&
    connection.network !== selectedYield.network;
  const owner =
    ready &&
    connected &&
    !wrongNetwork &&
    !connection.isLedgerLiveAccountPlaceholder
      ? connection.address
      : null;
  const balance = resolveYieldEntryTokenBalance({
    owner,
    publicAmount: owner ? input.publicAmount : null,
    token,
    confidential,
    values: confidential ? valueOf(input.queries.revealed) : null,
  });
  const { availableAmount } = balance;
  const support =
    owner && selectedYield
      ? yieldActionSupport(connection).entry(
          selectedYield,
          heldInYield(input.queries.positions, selectedYield.id)
        )
      : "Supported";
  const balanceUnavailable =
    owner !== null && availableAmount === null && !confidential;
  const constraints = getYieldAmountConstraints({
    type: "enter",
    availableAmount,
    // A wallet that may hold a position is not held to a first deposit's
    // minimum: the API decides.
    selectedYieldHasActivePosition:
      input.selectedYieldHasActivePosition || holdingUnknown(input),
    yield: selectedYield,
  });
  const { forceMax, allowedMinimum, allowedMaximum } = constraints;
  const minAmount = getMinEntryAmount({
    forceMax,
    minimum: allowedMinimum,
    token,
  });
  const amount =
    forceMax || input.amount === null
      ? (minAmount ?? allowedMinimum)
      : fromAmountValue(input.amount);
  const executable = token
    ? truncateToTokenDecimals(amount, token.decimals)
    : amount;
  const amountValidation = validateEntryAmount(
    executable,
    availableAmount,
    constraints
  );
  // The whole balance is no amount to show until it is known.
  const amountUnknown = forceMax && availableAmount === null;
  const validation = getYieldEntryValidation({
    amountValidation,
    selectedYield,
    submitted: input.submitted,
    tronResource: input.tronResource,
    validateAmount: connected && (forceMax || input.validateAmount),
  });
  const balanceWarning = getYieldEntryBalanceWarning({
    availableAmount,
    connected,
    forceMax,
    minimum: minAmount ?? allowedMinimum,
  });
  const selectedValidators = new Map(
    input.validators.map((validator) => [validator.key, validator])
  );
  const commands =
    owner && support === "Supported"
      ? entryCommands(
          input,
          selectedValidators.size === input.validators.length
            ? input.validators
            : [...selectedValidators.values()]
        )
      : null;
  const command = commands?._tag === "Ready" ? commands.command : null;
  const blocker = getYieldEntryCtaBlocker({
    amountValidation,
    balanceUnavailable,
    balanceWarning,
    forceMax,
    kycBlocking: input.kyc.blocking,
    selectionBlocker: commands?._tag === "Blocked" ? commands.blocker : null,
    support,
  });
  const readiness = ((): YieldEntryReadiness => {
    if (input.readiness === "Empty") return "Empty";
    if (!ready || connection.status === "connecting" || !token)
      return "Loading";
    if (input.readiness !== "Ready") return input.readiness;
    if (support === "Unknown" && input.queries.positions?.waiting !== false)
      return "Refreshing";
    if (connected && availableAmount === null && !confidential)
      return "Ineligible";
    return "Ready";
  })();
  const request =
    command && !balanceUnavailable && amountValidation.usable
      ? command(executable, forceMax || input.useMaxAmount)
      : null;
  const cta = getYieldEntryCta({
    blocker,
    connected,
    hostConnects:
      externalProviders !== undefined &&
      !canAskHostToConnect(externalProviders),
    kycBlocking: input.kyc.blocking,
    kycLoading: input.kyc.loading,
    ledgerAccountPlaceholder:
      connected && connection.isLedgerLiveAccountPlaceholder,
    preparationAvailable: request !== null && !validation.errors.tronResource,
    readiness,
    unsupportedNetwork: connection.status === "unsupported",
  });
  const gasToken =
    !forceMax &&
    token &&
    selectedYield &&
    stakeTokenSameAsGasToken({ stakeToken: token, yieldDto: selectedYield })
      ? token
      : null;
  // Confidential vaults take the amount encrypted. Never simulate a plaintext deposit.
  const simulations = (() => {
    if (
      !command ||
      !token ||
      !selectedYield ||
      isConfidentialYield(selectedYield)
    ) {
      return { fee: null, reserve: null };
    }
    const draw =
      gasToken && availableAmount !== null
        ? truncateToTokenDecimals(allowedMaximum, token.decimals)
        : null;
    return {
      fee: input.configuration.hideGasFee ? null : request,
      reserve:
        draw && validateEntryAmount(draw, availableAmount, constraints).usable
          ? command(draw, false)
          : null,
    };
  })();
  return {
    amount,
    amountEntered: !amountUnknown && (forceMax || input.validateAmount),
    amountUnknown,
    balance,
    balanceWarning,
    constraints,
    cta,
    gasToken,
    minAmount,
    owner,
    readiness,
    request,
    selectedValidators,
    simulations,
    validation,
    walletLimit: getWalletLimit(support, connection),
    wrongNetwork,
  };
};

/** The most an entry takes: within the balance, once it is known. */
const limitOf = (
  {
    allowedMaximum,
    forceMax,
    maximum,
  }: ReturnType<typeof getYieldAmountConstraints>,
  availableAmount: BigNumber | null
) => {
  if (!maximum || forceMax) return null;
  return availableAmount === null ? maximum : allowedMaximum;
};

const formOf = <T extends Token | null>(
  input: YieldEntryInput<T>,
  resolved: ReturnType<typeof resolveEntry>,
  priceToken: Token | null
) => {
  const {
    token,
    yield: selectedYield,
    queries,
    configuration,
    wallet: { connection },
  } = input;
  const {
    amount,
    amountUnknown,
    balance,
    balanceWarning,
    constraints,
    cta,
    minAmount,
    readiness,
    request,
    selectedValidators,
    simulations,
    validation,
  } = resolved;
  const { availableAmount, hiddenTokenBalance, revealedTokenBalance } = balance;
  const connected = connection.status === "connected";
  const quote = queries.entryPrices && toPresentable(queries.entryPrices);
  const prices = quote?._tag === "Ready" ? quote.value : null;
  const standing = campaignStandingOf(input, connected);
  const summary = resolveYieldSummaryView({
    validators: selectedValidators,
    yield: selectedYield,
  });
  const symbol = token?.symbol ?? "";
  const chainId =
    selectedYield && (hiddenTokenBalance || revealedTokenBalance)
      ? getConfidentialChainId(selectedYield)
      : null;
  const amountValue = (() => {
    if (amountUnknown) return "";
    return constraints.forceMax || input.amount === null
      ? amount.toFixed()
      : input.amount;
  })();
  return {
    ...summary,
    amount,
    amountValue,
    /** A yield that takes the whole balance leaves no amount to choose. */
    canChangeAmount: !constraints.forceMax,
    amountEntered: resolved.amountEntered,
    appLoading: readiness === "Loading",
    availableAmount,
    balanceWarning,
    campaignNotice: getYieldEntryCampaignNotice(input, amount, standing),
    connected,
    cta,
    estimatedRewards: getYieldEstimatedRewards({
      amount,
      campaign: input.campaign,
      campaignStanding: standing,
      validators: selectedValidators,
      yield: selectedYield,
    }),
    hiddenTokenBalance,
    revealedTokenBalance,
    revealTarget:
      resolved.owner && token && chainId !== null
        ? { owner: resolved.owner, token, chainId }
        : null,
    ...projectEntryMax({
      availableAmount,
      gasToken: resolved.gasToken,
      hidden: configuration.hideGasFee,
      maximum: constraints.maximum,
      result: simulations.reserve ? queries.reserveSimulation : undefined,
    }),
    minAmount,
    fillMin:
      minAmount &&
      (availableAmount === null ||
        availableAmount.isGreaterThanOrEqualTo(minAmount))
        ? { amount: minAmount.toFixed(), useMax: false }
        : null,
    networkFee: getNetworkFeeEstimate({
      connected,
      hidden: configuration.hideGasFee,
      prices,
      result: simulations.fee ? queries.feeSimulation : undefined,
    }),
    pricesStatus: quote?._tag ?? "Loading",
    priceUsd:
      prices && priceToken && selectedYield && !amountUnknown
        ? getTokenPriceInUSD({
            amount,
            prices,
            token: priceToken,
          })
        : null,
    rewardsTokenSymbol:
      selectedYield && isBittensorStaking(selectedYield.id)
        ? (input.validators[0]?.subnet?.tokenSymbol ?? symbol)
        : symbol,
    selectedStake: selectedYield,
    selectedProviderOption: input.selectedProviderOption,
    selectedValidators,
    stakeMaxAmount: limitOf(constraints, availableAmount),
    submission: submissionFor(
      input,
      cta,
      validation.hasErrors,
      request,
      resolved.wrongNetwork,
      standing
    ),
    symbol,
    token,
    tronResource: input.tronResource,
    validation,
    walletLimit: resolved.walletLimit,
  } as const;
};

/** Keep advertised choices; default a single/required provider and a required resource. */
const resolveOptions = <T extends Token | null>(
  input: YieldEntryInput<T>
): YieldEntryInput<T> => {
  if (!input.yield) return input;
  const selectedProviderOption = resolveYieldProviderOption(
    input.yield,
    input.selectedProviderOption
  );
  const resource = getYieldActionArg(input.yield, "enter", "tronResource");
  const tronResource = (() => {
    if (input.tronResource && resource?.options.includes(input.tronResource))
      return input.tronResource;
    return resource?.required ? (resource.options[0] ?? null) : null;
  })();
  return selectedProviderOption === input.selectedProviderOption &&
    tronResource === input.tronResource
    ? input
    : { ...input, selectedProviderOption, tronResource };
};

/**
 * One projection per query context. Args may read only their dependencies:
 * prices and reveal need the selection, simulations also need the balance,
 * and only the rendered form and its interactions read the estimates.
 */
export const projectYieldEntry = <T extends Token | null>(
  intent: YieldEntryInput<T>
) => {
  const input = resolveOptions(intent);
  const underlying = confidentialEntryUnderlying(input.yield, input.token);
  const confidential = underlying !== null;
  const priceToken = underlying ?? input.token;
  const resolved: {
    entry?: ReturnType<typeof resolveEntry>;
    form?: ReturnType<typeof formOf<T>>;
  } = {};
  const entry = () => (resolved.entry ??= resolveEntry(input, confidential));
  return {
    confidential,
    prices: getTokensPricesRequest({
      token: priceToken,
      yieldDto: input.yield,
    }),
    get simulations() {
      return entry().simulations;
    },
    get form() {
      return (resolved.form ??= formOf(input, entry(), priceToken));
    },
  };
};
