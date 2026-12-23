/**
 * The Yield Review (spec §5): what it previews from its intake, when Confirm
 * hands off, and what it shows of the action, its facts, fees, gas warning
 * and KYC. Pure: the Review component feeds it its queries and Model.
 */
import type BigNumber from "bignumber.js";
import { type DateTime, Result, Schema, Predicate } from "effect";
import { toLowerCase } from "effect/String";
import type { TFunction } from "i18next";

import type { DirectTransaction } from "../../../domain/action/direct-transaction.ts";
import { getPendingActionLabelContext } from "../../../domain/action/pending-action.ts";
import {
  findYieldToken,
  getTransactionGasEstimate,
  getValidStakeSessionTx,
  type TransactionType,
} from "../../../domain/action/rules.ts";
import type {
  ActionCommand,
  ManageActionCommand,
  YieldAction,
} from "../../../domain/earn/action-models.ts";
import type { WalletCampaignStanding } from "../../../domain/earn/campaign-rewards.ts";
import {
  type ConfidentialPreparation,
  getConfidentialPreparation,
} from "../../../domain/earn/confidential-vault.ts";
import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import type { EarnProvider } from "../../../domain/earn/provider.ts";
import {
  type EarnValidator,
  validatorDisplayName,
} from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  type ExtendedYieldType,
  getExtendedYieldType,
  getYieldOutputAmount,
  isBittensorStaking,
  isUnstakeYieldType,
} from "../../../domain/earn/yield.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import { checkGasAmount } from "../../../domain/finance/gas.ts";
import type { TokenBalance } from "../../../domain/finance/models.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import type { ProviderOption } from "../../../domain/identity/identifiers.ts";
import { equalTokens, type Token } from "../../../domain/token/token.ts";
import type { WalletScopeOwner } from "../../../domain/wallet/wallet-scope.ts";
import {
  type ActionValidators,
  commandValidators,
} from "../../../domain/yield-flow/action-validators.ts";
import { EnterReviewIntake } from "../../../domain/yield-flow/enter-review-intake.ts";
import { ExitReviewIntake } from "../../../domain/yield-flow/exit-review-intake.ts";
import { ManageReviewIntake } from "../../../domain/yield-flow/manage-review-intake.ts";
import { formatTokenAmountInUSD } from "../../../shared/lib/formatters.ts";
import { formatAddress } from "../../../shared/lib/general.ts";
import {
  formatRewardRatePercent,
  formatTokenAmount,
  formatUsd,
  withFigureUnit,
} from "../../../shared/lib/number-format.ts";
import type { YieldCampaignView } from "../../campaigns/index.ts";
import type { YieldKycGate } from "../../kyc/index.ts";
import {
  formatRewardRateLabel,
  getYieldEstimatedRewards,
  getYieldTypeLabels,
} from "../../yield-presentation/index.ts";
import {
  getYieldMetaInfo,
  type YieldMetaInfo,
} from "../../yield-summary/index.ts";
import {
  type FeeWarning,
  formatFeeWithUsd,
  formatReviewDestination,
  getLockupPeriodFact,
  getNetworkFeeWarning,
  getRedelegationFacts,
  getReviewUsdValue,
  getSignaturesFact,
  getUnlockPeriodFact,
  localizeReviewFee,
  type ReviewFact,
} from "./review-facts.ts";

/**
 * What a Yield flow's Review previews, by variant: an entry (Earn, or
 * staking more into a position), an exit, or a pending action.
 */
export const YieldFlowIntake = Schema.Union([
  Schema.TaggedStruct("Enter", { intake: EnterReviewIntake }),
  Schema.TaggedStruct("Exit", { intake: ExitReviewIntake }),
  Schema.TaggedStruct("Manage", { intake: ManageReviewIntake }),
]);
export type YieldFlowIntake = typeof YieldFlowIntake.Type;

/** The Wallet Scope Owner the intake was made for. */
export const intakeOwner = (flow: YieldFlowIntake): WalletScopeOwner => ({
  address: flow.intake.request.address,
  network: flow.intake.network,
});

/**
 * The validators that run the action, as every page and the host wallet name
 * them: the ones its command names, such as those a vote chooses; else those
 * the exited position, or a pending action's balance, is staked with. A
 * Redelegation is run by the ones it leaves, never by those it moves to,
 * which its command names.
 */
export const intakeValidators = (flow: YieldFlowIntake): ActionValidators => {
  if (flow._tag === "Manage" && flow.intake.redelegatesTo.length > 0) {
    return { addresses: flow.intake.validatorAddresses };
  }
  const named = commandValidators(flow.intake.request);
  return flow._tag === "Enter" || named.addresses.length > 0
    ? named
    : { addresses: flow.intake.validatorAddresses };
};

/** What the API previews for an intake. */
export type ActionPreviewRequest =
  | Readonly<{ intent: "enter" | "exit"; command: ActionCommand }>
  | Readonly<{ intent: "manage"; command: ManageActionCommand }>;

export const previewRequestOf = (
  flow: YieldFlowIntake
): ActionPreviewRequest => {
  switch (flow._tag) {
    case "Enter":
      return { intent: "enter", command: flow.intake.request };
    case "Exit":
      return { intent: "exit", command: flow.intake.request };
    case "Manage":
      return { intent: "manage", command: flow.intake.request };
  }
};

/**
 * How a confidential vault's action is created instead of previewed: its
 * amount encrypted, or its withdrawal decrypted. Null for any other yield.
 */
export const confidentialPreparationOf = (
  flow: YieldFlowIntake,
  yieldDto: EarnYieldWithProvider
): ConfidentialPreparation | null => {
  switch (flow._tag) {
    case "Enter":
      return getConfidentialPreparation({
        command: flow.intake.request,
        intent: "enter",
        token: flow.intake.selectedToken,
        yieldDto,
      });
    case "Exit":
      return getConfidentialPreparation({
        command: flow.intake.request,
        intent: "exit",
        yieldDto,
      });
    case "Manage":
      return getConfidentialPreparation({
        command: flow.intake.request,
        handle: flow.intake.confidentialHandle,
        intent: "manage",
        yieldDto,
      });
  }
};

/** Why a preview gave Review no executable action. */
export type PreviewFailure =
  /** The request failed; another may succeed. */
  | "Request"
  /** The API refused to create the action, as it would again. */
  | "Refused"
  /** The API rejected the request's input. */
  | "InvalidRequest"
  /** The previewed action cannot be executed. */
  | "InvalidAction";

/** The previewed action, if the wallet can execute it. */
export const executablePreview = (
  action: YieldAction
): Result.Result<YieldAction, PreviewFailure> =>
  Result.mapError(getValidStakeSessionTx(action), () => "InvalidAction");

/** Where Review's preview stands. */
type ReviewPreview =
  /** Waiting for the KYC gate before previewing. */
  | Readonly<{ _tag: "Idle" }>
  | Readonly<{ _tag: "Loading" }>
  | Readonly<{ _tag: "Loaded"; action: YieldAction }>
  | Readonly<{
      _tag: "Failed";
      failure: PreviewFailure;
      /** The Rich Error Identity of a refusal the API has its own error for. */
      refusal?: string;
    }>;

/** Whether Review offers confirmation, retry, or neither. */
export type ConfirmDecision =
  /** Hands off the previewed action; a confidential vault's may be null. */
  | Readonly<{ _tag: "HandOff"; action: YieldAction | null }>
  | Readonly<{ _tag: "RetryPreview" }>
  | Readonly<{ _tag: "Rejected" }>;

/**
 * Confirm hands off the previewed action; Try again retries a failed request;
 * anything else (KYC blocking, a preview still loading or not executable)
 * does nothing. A confidential vault's action Review could not prepare is
 * prepared on Steps instead, unless the API refused it.
 */
const decideConfirm = ({
  kyc,
  preview,
  confidential,
  loading,
}: {
  readonly kyc: YieldKycGate;
  readonly preview: ReviewPreview;
  /** The intake is a confidential vault's. */
  readonly confidential: boolean;
  readonly loading: boolean;
}): ConfirmDecision => {
  if (kyc.blocking || kyc.checking || loading) return { _tag: "Rejected" };
  switch (preview._tag) {
    case "Loaded":
      return { _tag: "HandOff", action: preview.action };
    case "Failed":
      if (preview.failure === "Refused") return { _tag: "Rejected" };
      if (confidential) return { _tag: "HandOff", action: null };
      return preview.failure === "Request"
        ? { _tag: "RetryPreview" }
        : { _tag: "Rejected" };
    case "Idle":
    case "Loading":
      return { _tag: "Rejected" };
  }
};

/** The transactions the wallet signs for an action, in order: those not yet signed. */
const awaitsSignature: Readonly<Record<string, boolean>> = {
  BLOCKED: true,
  CREATED: true,
  FAILED: true,
  NOT_FOUND: true,
  WAITING_FOR_SIGNATURE: true,
};

export const transactionsToSign = (
  action: Pick<YieldAction, "transactions">
): ReadonlyArray<TransactionType> =>
  action.transactions
    .filter(({ status }) => awaitsSignature[status] === true)
    .map(({ type }) => type);

/**
 * The approve and wrap a confidential deposit of the underlying token still
 * signs before its action, and what they cost in the gas token (null when
 * that cannot be told), once planned.
 */
export type ReviewConversion =
  | Readonly<{ _tag: "Idle" }>
  | Readonly<{ _tag: "Loading" }>
  | Readonly<{
      _tag: "Planned";
      pending: ReadonlyArray<DirectTransaction["type"]>;
      gas: BigNumber | null;
    }>;

/**
 * What the flow's transactions are estimated to cost in the gas token: the
 * action's, plus the conversion before it (`conversionGas`). Null when any
 * part is unknown, so no partial total shows, or when it is zero.
 */
export const reviewGasAmount = (
  action: YieldAction | null,
  conversionGas: BigNumber | null
) => {
  if (!action || conversionGas === null) return null;
  const estimates = action.transactions.map(getTransactionGasEstimate);
  if (estimates.some((estimate) => !estimate)) return null;
  const total = estimates.reduce<BigNumber>(
    (sum, estimate) => sum.plus(estimate?.amount ?? 0),
    conversionGas
  );
  return total.isZero() ? null : total;
};

/**
 * The conversion's gas: none without a conversion (`null`), unknown until
 * it is planned.
 */
export const conversionGasOf = (conversion: ReviewConversion | null) => {
  if (conversion === null) return exactDecimal(0);
  return conversion._tag === "Planned" ? conversion.gas : null;
};

/** The token the reviewed amount is in. */
export const reviewTokenOf = (flow: YieldFlowIntake): Token => {
  switch (flow._tag) {
    case "Enter":
      return flow.intake.selectedToken;
    case "Exit":
      return flow.intake.unstakeToken;
    case "Manage":
      return flow.intake.amount?.token ?? flow.intake.interactedToken;
  }
};

/** The amount the reviewed command names; zero without one. */
export const requestAmount = (flow: YieldFlowIntake) =>
  exactDecimal(flow.intake.request.arguments?.amount ?? 0);

/**
 * Whether the gas balance falls short of the estimate; an entry of the gas
 * token itself leaves less of it for gas. Null while it cannot be told.
 */
export const gasShortfall = ({
  balances,
  flow,
  gasAmount,
  gasToken,
}: {
  readonly balances: ReadonlyArray<TokenBalance> | null;
  readonly flow: YieldFlowIntake;
  readonly gasAmount: BigNumber | null;
  readonly gasToken: Token;
}): boolean | null => {
  if (gasAmount === null) return false;
  return checkGasAmount({
    gasEstimate: gasAmount,
    gasTokenBalance: balances?.find(({ token }) =>
      equalTokens(token, gasToken)
    ),
    ...(flow._tag === "Enter"
      ? {
          isStake: true as const,
          stakeAmount: requestAmount(flow),
          stakeToken: flow.intake.selectedToken,
        }
      : { isStake: false as const }),
  });
};

/** The wallet's standing toward the yield's campaign, as Earn handed it. */
export const campaignStandingOf = (
  intake: typeof EnterReviewIntake.Type
): WalletCampaignStanding => {
  const standing = intake.campaignStanding;
  return standing._tag === "Counted"
    ? { _tag: "Counted", held: exactDecimal(standing.held) }
    : standing;
};

/** Who runs the action: its logo leads the destination. */
export type ReviewAttribution = Readonly<{
  logo: string | undefined;
  name: string;
  shape: "round" | "square";
}>;

/**
 * Who runs the action, as Review, Steps and Complete all name it: its
 * validators, else the provider the user chose, else the yield's. Null when
 * none is named.
 */
export const reviewAttribution = ({
  provider,
  validators,
  yieldDto,
}: {
  readonly provider: EarnProvider | null;
  readonly validators: ReadonlyArray<EarnValidator>;
  readonly yieldDto: EarnYieldWithProvider | null;
}): ReviewAttribution | null => {
  if (validators.length > 0) {
    return {
      logo: validators.find(({ logoURI }) => logoURI)?.logoURI,
      name: validators
        .map((validator) => validatorDisplayName(validator, formatAddress))
        .join(", "),
      shape: "square",
    };
  }
  const shown = provider ?? yieldDto?.provider;
  return shown?.name
    ? { logo: shown.logoURI ?? undefined, name: shown.name, shape: "round" }
    : null;
};

/** Who runs the reviewed action; null while its validators are first read. */
const attributionOf = ({
  provider,
  validators,
  yieldDto,
}: Pick<ReviewInput, "provider" | "validators"> & {
  readonly yieldDto: EarnYieldWithProvider | null;
}) =>
  validators === null
    ? null
    : reviewAttribution({ provider, validators, yieldDto });

/** A row of Review's fees. */
type ReviewFeeRow = Readonly<{
  label: string;
  testId: string;
  /** The fee's explanation, behind an info button: its key and copy. */
  info?: Readonly<{ id: string; label: string; text: string }> | undefined;
}> &
  (
    | Readonly<{ value: string; loading?: never }>
    | Readonly<{ loading: true; value?: never }>
  );

/** Review's call to action. */
type ReviewCta = Readonly<{
  label: string;
  disabled: boolean;
  loading: boolean;
  variant: "primary" | "secondary";
}>;

/**
 * What Review says beside Confirm, by its translation key: a key, so that
 * its flow can announce it in the language it shows.
 */
export const ReviewStatusKey = Schema.Union([
  Schema.Literals([
    "review.action_refused",
    "review.checking_details",
    "review.details_failed",
    "review.gas_check_failed",
    "review.gas_warning",
    "review.preparing_preview",
    "review.preview_changed",
    "review.preview_failed",
    "review.preview_invalid",
    "review.wallet_unanswered",
    "review.yield_closed",
  ]),
  // A refusal the API has its own error for.
  Schema.TemplateLiteral(["errors.", Schema.String, ".title"]),
]);

/** Progress, a warning or a recoverable problem, beside Confirm. */
export type ReviewStatus = Readonly<{
  key: typeof ReviewStatusKey.Type;
  tone: "muted" | "danger" | "warning";
  retry?: "yield" | "preview" | "gas";
}>;

/** Everything a Review shows. */
export type ReviewView = Readonly<{
  title: string;
  /** The formatted amount with its symbol, such as "1.5 ETH". */
  amount: string;
  amountFiat: string | null;
  /** Undefined until who runs the action is known. */
  destination: string | undefined;
  attribution: ReviewAttribution | null;
  /** What it says beside Confirm. KYC has its own card. */
  status: ReviewStatus | null;
  token: Token;
  facts: ReadonlyArray<ReviewFact>;
  /** Null when hiding the gas estimate leaves no fee to show. */
  fees: Readonly<{
    loading: boolean;
    rows: ReadonlyArray<ReviewFeeRow>;
  }> | null;
  /** Shown once fees settle, when the network fee eats much of the value. */
  feeWarning: FeeWarning | null;
  /** What entering the yield means, where the host shows it on Review. */
  additionalInfo: YieldMetaInfo | null;
  /** The KYC card, when KYC needs attention or is being checked. */
  kyc: YieldKycGate["notice"];
  cta: ReviewCta;
}>;

/** What a Review reads to show itself. */
export type ReviewInput = Readonly<{
  flow: YieldFlowIntake;
  yieldDto: EarnYieldWithProvider;
  /** The validators that run the action; null until they are first read. */
  validators: ReadonlyArray<EarnValidator> | null;
  /** The validators a Redelegation moves to; none for any other action. */
  redelegatesTo: ReadonlyArray<EarnValidator>;
  /** The provider of an entry's provider option; null without one. */
  provider: EarnProvider | null;
  preview: ReviewPreview;
  /** A confidential preparation's plan; null outside confidential flows. */
  conversion: ReviewConversion | null;
  now: DateTime.Utc | null;
  kyc: YieldKycGate;
  /** The gas token balances; an unavailable check is advisory only. */
  gasBalances: ReadonlyArray<TokenBalance> | null;
  gasUnavailable?: boolean;
  /** The host doesn't let the user enter this yield now. */
  closed: boolean;
  /** The host's wallet hasn't answered an earlier request of the account. */
  walletUnanswered: boolean;
  prices: Prices | null;
  /** The yield's campaign now, for an entry's estimated rewards. */
  campaign: YieldCampaignView | null;
  hideGasFee: boolean;
  /** Whether the host shows an entry's additional info. */
  showsAdditionalInfo: boolean;
  locale: string;
  t: TFunction;
  /** A token's logo, for the facts that name one. */
  tokenLogo: (
    token: Token
  ) => Readonly<{ src?: string | undefined; name: string }>;
}>;

/** A fee charged as a percentage of an amount: its amount and ratio. */
type PercentageFee = Readonly<{ amount: BigNumber; ratio: BigNumber }>;

const percentageFee = (
  amount: BigNumber,
  percentage: BigNumber | null | undefined
): PercentageFee | null =>
  percentage == null || !percentage.isGreaterThan(0)
    ? null
    : {
        amount: amount.multipliedBy(percentage).dividedBy(100),
        ratio: percentage.dividedBy(100),
      };

/** The symbol an entry's rewards are paid in: a Bittensor subnet's token, else the entered one. */
export const rewardsTokenSymbol = (
  flow: Extract<YieldFlowIntake, { _tag: "Enter" }>,
  yieldDto: EarnYieldWithProvider,
  validators: ReadonlyArray<EarnValidator>
) =>
  isBittensorStaking(yieldDto.id)
    ? (validators[0]?.subnet?.tokenSymbol ?? flow.intake.selectedToken.symbol)
    : flow.intake.selectedToken.symbol;

const pendingRewardFacts = (t: TFunction): ReadonlyArray<ReviewFact> => [
  { label: t("review.estimated_yearly_rewards"), loading: true },
  { label: t("review.estimated_monthly_rewards"), loading: true },
];

/**
 * What an entry earns, at the rate of the validators that run it: waiting
 * while they are first read.
 */
const rewardFacts = (
  input: ReviewInput,
  flow: Extract<YieldFlowIntake, { _tag: "Enter" }>
): ReadonlyArray<ReviewFact> => {
  const { yieldDto, validators, prices, locale, t } = input;
  if (validators === null) return pendingRewardFacts(t);
  const token = flow.intake.selectedToken;
  const estimated = getYieldEstimatedRewards({
    amount: requestAmount(flow),
    campaign: input.campaign,
    campaignStanding: campaignStandingOf(flow.intake),
    validators: new Map(
      validators.map((validator) => [validator.key, validator])
    ),
    yield: yieldDto,
  });
  if (!estimated) return [];
  const symbol = rewardsTokenSymbol(flow, yieldDto, validators);
  const rewardFact = (
    reward: BigNumber | null | undefined,
    period: "yearly" | "monthly"
  ): ReviewFact => {
    // Rewards paid in the deposited token carry its fiat value.
    const caption =
      reward && symbol === token.symbol
        ? formatTokenAmountInUSD({ amount: reward, locale, prices, token })
        : null;
    return {
      label: t(`review.estimated_${period}_rewards`),
      testId: `estimated-reward__${period}`,
      value: withFigureUnit(
        reward ? formatTokenAmount(reward, locale, "nearest") : null,
        symbol
      ),
      ...(caption ? { caption } : {}),
    };
  };
  return [
    {
      label: formatRewardRateLabel(yieldDto, t),
      testId: "review-reward-rate",
      value: formatRewardRatePercent(estimated.rewardRateAverage, locale),
    },
    rewardFact(estimated.yearly, "yearly"),
    rewardFact(estimated.monthly, "monthly"),
  ];
};

/** What only an entry's Review shows: its rewards, output, lockup and fees. */
const enterDetails = (
  input: ReviewInput,
  flow: Extract<YieldFlowIntake, { _tag: "Enter" }>
) => {
  const { yieldDto, prices, locale, t } = input;
  const token = flow.intake.selectedToken;
  const amount = requestAmount(flow);
  const received = getYieldOutputAmount(yieldDto, { amount, token });
  const facts: ReadonlyArray<ReviewFact | null> = [
    ...rewardFacts(input, flow),
    received
      ? {
          label: t("review.you_receive"),
          testId: "review-receive",
          value: `${formatTokenAmount(received.amount, locale, "nearest")} ${received.token.symbol}`,
        }
      : null,
    getLockupPeriodFact(yieldDto, t),
    getUnlockPeriodFact(input),
  ];
  const fees = yieldDto.mechanics.fee;
  const localize = (
    fee: PercentageFee | null,
    type: "deposit" | "management" | "performance"
  ) => localizeReviewFee({ fee, locale, prices, t, token, type });
  return {
    facts,
    fees: [
      localize(percentageFee(amount, fees?.deposit), "deposit"),
      localize(percentageFee(amount, fees?.management), "management"),
      localize(percentageFee(amount, fees?.performance), "performance"),
    ],
  };
};

/** The amount is in the Exit Unit (ADR 0014); the receive token names only the payout. */
const exitReceiveFact = (
  { t, tokenLogo }: Pick<ReviewInput, "t" | "tokenLogo">,
  { intake: { receiveToken } }: Extract<YieldFlowIntake, { _tag: "Exit" }>,
  yieldDto: EarnYieldWithProvider | null
): ReviewFact | null => {
  if (!receiveToken) return null;
  const received = yieldDto && findYieldToken(yieldDto, receiveToken.address);
  return {
    label: t("position_details.receive_token.label"),
    testId: "review-receive",
    value: receiveToken.symbol,
    // Its symbol's initials, for a token the yield does not list.
    logo: received ? tokenLogo(received) : { name: receiveToken.symbol },
  };
};

/** What only an exit's Review shows: what it pays out in, its unlock and fee. */
const exitDetails = (
  input: ReviewInput,
  flow: Extract<YieldFlowIntake, { _tag: "Exit" }>
) => {
  const { yieldDto, prices, locale, t } = input;
  const facts = [
    exitReceiveFact(input, flow, yieldDto),
    getUnlockPeriodFact(input),
  ];
  return {
    facts,
    fees: [
      localizeReviewFee({
        fee: percentageFee(
          requestAmount(flow),
          yieldDto.mechanics.fee?.withdrawal
        ),
        locale,
        prices,
        t,
        token: flow.intake.unstakeToken,
        type: "withdrawal",
      }),
    ],
  };
};

/** What only a pending action's Review shows: a Redelegation's ends, a cancel's return. */
const manageDetails = (
  input: Pick<ReviewInput, "t" | "validators" | "redelegatesTo" | "tokenLogo">,
  flow: Extract<YieldFlowIntake, { _tag: "Manage" }>
) => {
  const { t } = input;
  const named = (validators: ReadonlyArray<EarnValidator>) =>
    validators.map((validator) => ({
      name: validatorDisplayName(validator, formatAddress),
      logo: validator.logoURI,
    }));
  const returned = flow.intake.cancelReturnToken;
  const facts: ReadonlyArray<ReviewFact | null> = [
    ...getRedelegationFacts({
      from: named(input.validators ?? []),
      t,
      to: named(input.redelegatesTo),
    }),
    returned
      ? {
          label: t("review.you_receive"),
          testId: "review-receive",
          // Its amount, when it has one, heads the review.
          value: returned.symbol,
          logo: input.tokenLogo(returned),
        }
      : null,
  ];
  return { facts, fees: [] };
};

/** The reviewed action's title, as Steps and Complete name it too. */
export const actionTitle = ({
  flow,
  t,
  yieldDto,
  entryType,
}: Pick<ReviewInput, "flow" | "t"> & {
  readonly yieldDto: EarnYieldWithProvider | null;
  readonly entryType?: ExtendedYieldType | undefined;
}) => {
  switch (flow._tag) {
    case "Enter":
      return getYieldTypeLabels(yieldDto ?? entryType ?? "unknown", t).review;
    case "Exit":
      if (yieldDto === null) return t("review.exit_position");
      return isUnstakeYieldType(getExtendedYieldType(yieldDto))
        ? t("position_details.unstake")
        : t("position_details.withdraw");
    case "Manage": {
      const type = flow.intake.request.action;
      const context = getPendingActionLabelContext(
        type,
        flow.intake.balanceType,
        {
          confidential:
            yieldDto === null
              ? flow.intake.confidentialHandle !== null
              : isConfidentialYield(yieldDto),
        }
      );
      return t(
        `position_details.pending_action_button.${toLowerCase(type)}` as const,
        context === undefined ? {} : { context }
      );
    }
  }
};

/**
 * The amount Review heads with, and the value the network fee compares to:
 * an entry's previewed USD value or its token's; a pending action's amount,
 * unless its balance is encrypted or it names none.
 */
const amountOf = (
  input: Pick<ReviewInput, "flow" | "locale" | "prices" | "t">,
  action: YieldAction | null
) => {
  const { flow, locale, prices, t } = input;
  const token = reviewTokenOf(flow);
  if (flow._tag === "Manage") {
    const named = flow.intake.amount;
    if (named === null || flow.intake.balanceHidden) {
      return {
        text:
          named === null
            ? token.symbol
            : `${t("shared.confidential.hidden")} ${token.symbol}`,
        fiat: null,
        valueUsd: null,
      };
    }
    const shown = exactDecimal(named.amount);
    return {
      text: `${formatTokenAmount(shown, locale, "down")} ${token.symbol}`,
      fiat: formatTokenAmountInUSD({ amount: shown, locale, prices, token }),
      valueUsd: getReviewUsdValue({ amount: shown, prices, token }),
    };
  }
  if (flow.intake.request.arguments?.amount == null) {
    return { text: token.symbol, fiat: null, valueUsd: null };
  }
  const amount = requestAmount(flow);
  const previewedUsd = flow._tag === "Enter" ? action?.amountUsd : undefined;
  const fiat = previewedUsd?.isGreaterThan(0)
    ? formatUsd(previewedUsd, locale)
    : formatTokenAmountInUSD({ amount, locale, prices, token });
  return {
    text: `${formatTokenAmount(amount, locale, "down")} ${token.symbol}`,
    fiat: fiat || null,
    valueUsd: previewedUsd?.isGreaterThan(0)
      ? previewedUsd
      : getReviewUsdValue({ amount, prices, token }),
  };
};

/** What Review says until its yield is read, or once it `failed` to be. */
export const pendingReviewStatus = (failed: boolean): ReviewStatus =>
  failed
    ? { key: "review.details_failed", tone: "danger", retry: "yield" }
    : { key: "review.checking_details", tone: "muted" };

const pendingGasFee = (t: TFunction): ReviewFeeRow => ({
  label: t("review.estimated_gas_fee"),
  loading: true,
  testId: "estimated_gas_fee",
});

/** Only the submission and its display identity, never a preview or a cached estimate. */
export const pendingReviewView = (
  input: Pick<
    ReviewInput,
    | "flow"
    | "validators"
    | "redelegatesTo"
    | "provider"
    | "prices"
    | "locale"
    | "t"
    | "tokenLogo"
    | "hideGasFee"
  > &
    Readonly<{
      yieldDto: EarnYieldWithProvider | null;
      entry: Readonly<{ name: string; type: ExtendedYieldType }> | null;
      failed: boolean;
    }>
): ReviewView => {
  const { flow, t, yieldDto, entry, failed } = input;
  const amount = amountOf(input, null);
  const attribution = attributionOf(input);
  const yieldName = yieldDto?.metadata.name ?? entry?.name;
  const destination = yieldName
    ? formatReviewDestination({ yieldName, providerName: attribution?.name, t })
    : attribution?.name;
  const facts: Array<ReviewFact | null> = [];
  if (flow._tag === "Exit") facts.push(exitReceiveFact(input, flow, yieldDto));
  if (flow._tag === "Manage") facts.push(...manageDetails(input, flow).facts);
  if (!failed) {
    if (flow._tag === "Enter") facts.push(...pendingRewardFacts(t));
    if (flow._tag !== "Manage")
      facts.push({ label: t("review.unlock_period"), loading: true });
    facts.push(getSignaturesFact({ loading: true, t, transactions: null }));
  }
  return {
    title: actionTitle({ flow, yieldDto, t, entryType: entry?.type }),
    amount: amount.text,
    amountFiat: amount.fiat,
    token: reviewTokenOf(flow),
    attribution,
    destination: input.validators === null ? undefined : destination,
    facts: facts.filter(Predicate.isNotNull),
    fees:
      failed || input.hideGasFee
        ? null
        : { loading: false, rows: [pendingGasFee(t)] },
    feeWarning: null,
    additionalInfo: null,
    kyc: null,
    status: pendingReviewStatus(failed),
    cta: {
      label: t("shared.confirm"),
      variant: "primary",
      disabled: true,
      loading: !failed,
    },
  };
};

/** What the checks before Confirm read. */
export type ReviewChecks = Pick<
  ReviewInput,
  | "flow"
  | "yieldDto"
  | "kyc"
  | "preview"
  | "conversion"
  | "gasBalances"
  | "gasUnavailable"
  | "closed"
  | "walletUnanswered"
  | "validators"
>;

/** Where the checks before Confirm stand, and what Review says of them. */
export const reviewChecks = (input: ReviewChecks) => {
  const readiness = reviewReadiness(input);
  const { loading, decision, gasAmount } = readiness;
  const shortfall = gasShortfall({
    balances: input.gasBalances,
    flow: input.flow,
    gasAmount,
    gasToken: input.yieldDto.mechanics.gasFeeToken,
  });
  const { preview, kyc, closed, walletUnanswered } = input;
  const statusOf = (): ReviewStatus | null => {
    // First, because what it was asked for may have been sent.
    if (walletUnanswered)
      return { key: "review.wallet_unanswered", tone: "warning" };
    if (closed) return { key: "review.yield_closed", tone: "danger" };
    if (shortfall === true)
      return { key: "review.gas_warning", tone: "warning" };
    if (kyc.blocking || kyc.checking) return null;
    if (loading) {
      return {
        key:
          preview._tag === "Idle" || preview._tag === "Loading"
            ? "review.preparing_preview"
            : "review.checking_details",
        tone: "muted",
      };
    }
    if (decision._tag === "RetryPreview") {
      return {
        key: "review.preview_failed",
        tone: "danger",
        retry: "preview",
      };
    }
    if (preview._tag === "Failed" && preview.failure === "Refused") {
      const { refusal } = preview;
      return {
        key:
          refusal === undefined
            ? "review.action_refused"
            : `errors.${refusal}.title`,
        tone: "danger",
      };
    }
    if (decision._tag === "Rejected") {
      return { key: "review.preview_invalid", tone: "danger" };
    }
    if (shortfall === null) {
      return { key: "review.gas_check_failed", tone: "warning", retry: "gas" };
    }
    return null;
  };
  return {
    ...readiness,
    /**
     * The gas check expects the action to fail for want of gas: Confirm then
     * reads "Confirm anyway".
     */
    gasWarning: shortfall === true,
    status: statusOf(),
  };
};

/**
 * Both the button and the handoff wait for estimates and for who runs the
 * action, but not a disabled or failed gas check.
 */
export const reviewReadiness = ({
  kyc,
  preview,
  conversion,
  gasBalances,
  gasUnavailable,
  closed,
  walletUnanswered,
  validators,
}: Pick<
  ReviewInput,
  | "kyc"
  | "preview"
  | "conversion"
  | "gasBalances"
  | "gasUnavailable"
  | "closed"
  | "walletUnanswered"
  | "validators"
>) => {
  const action = preview._tag === "Loaded" ? preview.action : null;
  const previewLoading =
    !closed &&
    !kyc.blocking &&
    !kyc.checking &&
    (preview._tag === "Idle" || preview._tag === "Loading");
  const conversionLoading =
    !kyc.blocking && conversion !== null && conversion._tag !== "Planned";
  const gasAmount = reviewGasAmount(action, conversionGasOf(conversion));
  const loading =
    previewLoading ||
    conversionLoading ||
    validators === null ||
    (gasAmount !== null && gasBalances === null && !gasUnavailable);
  const decision: ConfirmDecision =
    closed || walletUnanswered
      ? { _tag: "Rejected" }
      : decideConfirm({
          kyc,
          preview,
          confidential: conversion !== null,
          loading,
        });
  return {
    action,
    previewLoading,
    conversionLoading,
    gasAmount,
    loading,
    decision,
  };
};

/** Everything a Review shows, from what it read. */
export const reviewView = (input: ReviewInput): ReviewView => {
  const { flow, yieldDto, conversion, kyc, prices, locale, t, hideGasFee } =
    input;
  const {
    action,
    previewLoading,
    conversionLoading,
    gasAmount,
    loading,
    decision,
    gasWarning,
    status,
  } = reviewChecks(input);
  const gasToken = yieldDto.mechanics.gasFeeToken;

  const details = (() => {
    switch (flow._tag) {
      case "Enter":
        return enterDetails(input, flow);
      case "Exit":
        return exitDetails(input, flow);
      case "Manage":
        return manageDetails(input, flow);
    }
  })();
  const facts = [
    ...details.facts,
    getSignaturesFact({
      loading: previewLoading || conversionLoading,
      t,
      transactions:
        action && !conversionLoading
          ? [
              ...(conversion?._tag === "Planned" ? conversion.pending : []),
              ...transactionsToSign(action),
            ]
          : null,
    }),
  ].filter(Predicate.isNotNull);

  const fee = formatFeeWithUsd({
    amount: gasAmount,
    locale,
    prices,
    token: gasToken,
  });
  const configFees = loading ? [] : details.fees.filter(Predicate.isNotNull);
  const gasRow: ReviewFeeRow = loading
    ? pendingGasFee(t)
    : {
        label: t("review.estimated_gas_fee"),
        testId: "estimated_gas_fee",
        value: fee ?? t("review.gas_fee_unavailable"),
      };
  const rows: ReadonlyArray<ReviewFeeRow> = [
    ...(hideGasFee ? [] : [gasRow]),
    ...configFees.map((configFee): ReviewFeeRow => ({
      info: {
        id: configFee.label,
        label: t("review.fee_info", { fee: configFee.label }),
        // The fee's token amount, once known, follows its explanation.
        text: configFee.inUSD
          ? `${configFee.explanation} (${configFee.inUSD.trim()})`
          : configFee.explanation,
      },
      label: configFee.label,
      testId: "protocol_fee",
      value: configFee.inPercentage,
    })),
  ];
  // Hiding the gas estimate can leave no fee to show once fees have loaded.
  const showFees = !hideGasFee || loading || configFees.length > 0;

  const amount = amountOf(input, action);
  const feeWarning =
    loading || hideGasFee
      ? null
      : getNetworkFeeWarning({
          feeUsd: getReviewUsdValue({
            amount: gasAmount,
            prices,
            token: gasToken,
          }),
          subject:
            flow._tag === "Manage" &&
            flow.intake.request.action === "CLAIM_REWARDS"
              ? "rewards"
              : "amount",
          t,
          valueUsd: amount.valueUsd,
        });

  const attribution = attributionOf(input);

  // The gas check expects the action to fail: the user may still go ahead,
  // but only on purpose, with the warning beside the button.
  return {
    title: actionTitle(input),
    amount: amount.text,
    amountFiat: amount.fiat,
    destination:
      input.validators === null
        ? undefined
        : formatReviewDestination({
            providerName: attribution?.name,
            t,
            yieldName: yieldDto.metadata.name,
          }),
    attribution,
    status,
    token: reviewTokenOf(flow),
    facts,
    fees: showFees ? { loading: hideGasFee && loading, rows } : null,
    feeWarning,
    additionalInfo:
      flow._tag === "Enter" && input.showsAdditionalInfo
        ? getYieldMetaInfo({
            now: input.now,
            t,
            token: flow.intake.selectedToken,
            validators: input.validators ?? [],
            yieldDto,
          })
        : null,
    kyc: kyc.notice,
    cta: {
      label: gasWarning ? t("review.confirm_anyway") : t("shared.confirm"),
      variant: gasWarning ? "secondary" : "primary",
      disabled: decision._tag !== "HandOff",
      loading: loading || kyc.checking,
    },
  };
};

/** The provider an entry's provider option names, once the providers loaded. */
export const optionProvider = (
  option: ProviderOption | null,
  providers: ReadonlyMap<string, EarnProvider> | null
): EarnProvider | null =>
  option === null || providers === null
    ? null
    : (providers.get(option) ?? null);
