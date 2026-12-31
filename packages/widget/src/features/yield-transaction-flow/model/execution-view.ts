/**
 * What a Yield flow's Steps and Complete show of the action Review handed
 * off (spec §5): the summary over the steps and the details under them, the
 * steps' rows, and Complete's success summary. Pure: the flow feeds it its
 * Session and what Review read. Rewritten from the old package's Steps and
 * Complete hooks.
 */
import type BigNumber from "bignumber.js";
import { DateTime, Duration } from "effect";
import { capitalize, toLowerCase } from "effect/String";
import type { TFunction } from "i18next";

import { getPendingActionLabelContext } from "../../../domain/action/pending-action.ts";
import { findYieldToken } from "../../../domain/action/rules.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";
import { getConfidentialPreparationStep } from "../../../domain/earn/confidential-vault.ts";
import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import type { EarnProvider } from "../../../domain/earn/provider.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  getYieldOutputAmount,
  isEthenaUsdeStaking,
} from "../../../domain/earn/yield.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import { getTokenPriceInUSD } from "../../../domain/finance/price.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { getPositionValueTotal } from "../../../domain/portfolio/positions.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import { formatDateTime } from "../../../shared/lib/date.ts";
import { formatTokenAmountInUSD } from "../../../shared/lib/formatters.ts";
import { formatTransactionHash } from "../../../shared/lib/general.ts";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import type { YieldCampaignView } from "../../campaigns/index.ts";
import type { TransactionFlowStepsRow } from "../../transaction-flow/views.ts";
import { describeTransactionFailure } from "../../transaction-steps/index.ts";
import {
  formatNextBatchTiming,
  getYieldEstimatedRewards,
} from "../../yield-presentation/index.ts";
import { exitCompletion, exitUnlockDate } from "./completion.ts";
import {
  type ContinueFlow,
  continuationCompletion,
  continuationSubject,
  continuationTitle,
  continuedPendingAction,
  type FlowIntake,
  flowIntent,
} from "./continuation.ts";
import {
  formatTransactionTypeLabel,
  getYieldTransactionCompletionUrls,
  type YieldStepRow,
} from "./execution.ts";
import { formatFeeWithUsd, formatReviewDestination } from "./review-facts.ts";
import {
  actionTitle,
  campaignStandingOf,
  requestAmount,
  type ReviewAttribution,
  reviewAttribution,
  reviewGasAmount,
  rewardsTokenSymbol,
  type YieldFlowIntake,
} from "./review.ts";
import type { ExecutionSource } from "./workflow-input.ts";

/**
 * What Review read about the action it handed off, which Steps and Complete
 * show again: the yield, the validators that run the action, the provider an
 * entry chose, the prices and the yield's campaign then.
 */
export type ExecutionSubject = Readonly<{
  yieldDto: EarnYieldWithProvider;
  validators: ReadonlyArray<EarnValidator>;
  provider: EarnProvider | null;
  prices: Prices | null;
  campaign: YieldCampaignView | null;
}>;

/** A token's logo, with the host's icon mappings. */
type TokenLogoOf = (
  token: Token
) => Readonly<{ name: string; src?: string | undefined }>;

type Presentation = Readonly<{ t: TFunction; locale: string }>;

/** The action the Steps run, as Review showed it: its amount and token. */
type StepsSubject = Readonly<{
  /** Unknown while the balance is encrypted; null when the action names none. */
  amount: BigNumber | "hidden" | null;
  token: Token;
}>;

const stepsSubjectOf = (flow: FlowIntake): StepsSubject => {
  switch (flow._tag) {
    case "Continue":
      return continuationSubject(flow.intake);
    case "Enter":
      return { amount: requestAmount(flow), token: flow.intake.selectedToken };
    case "Exit":
      return { amount: requestAmount(flow), token: flow.intake.unstakeToken };
    case "Manage": {
      const named = flow.intake.amount;
      if (named === null) {
        return { amount: null, token: flow.intake.interactedToken };
      }
      return {
        amount: flow.intake.balanceHidden
          ? "hidden"
          : exactDecimal(named.amount),
        token: named.token,
      };
    }
  }
};

/** Who ran the action, as the summaries' detail line and its logo name it. */
const attributionLine = (t: TFunction, attribution: ReviewAttribution | null) =>
  attribution === null
    ? {}
    : {
        detail: t("complete.via", { providerName: attribution.name }),
        provider: {
          name: attribution.name,
          shape: attribution.shape,
          src: attribution.logo,
        },
      };

/**
 * The summary heading the Steps: the action with its amount and token, the
 * logo of that token (the one sent, not the yield's), and who runs it with
 * their logo, as Review named them.
 */
export const stepsSummary = ({
  flow,
  subject,
  t,
  locale,
  tokenLogo,
}: Presentation &
  Readonly<{
    flow: FlowIntake;
    subject: ExecutionSubject;
    tokenLogo: TokenLogoOf;
  }>) => {
  const { amount, token } = stepsSubjectOf(flow);
  const shownAmount = (() => {
    if (amount === "hidden") return t("shared.confidential.hidden");
    if (amount === null) return token.symbol;
    return `${formatTokenAmount(amount, locale, "down")} ${token.symbol}`;
  })();
  return {
    title: t("steps.summary", {
      action:
        flow._tag === "Continue"
          ? continuationTitle(t, flow.intake)
          : actionTitle({ flow, t, yieldDto: subject.yieldDto }),
      amount: shownAmount,
    }),
    ...attributionLine(t, reviewAttribution(subject)),
    token: tokenLogo(token),
  };
};

/**
 * What the Steps run, as Review showed it, under them: the amount and its
 * fiat value, the yield and its provider, the estimated gas unless the host
 * hides it, and what an entry returns. A part not known here is left out.
 */
export const stepsDetails = ({
  flow,
  subject,
  source,
  hideGasFee,
  t,
  locale,
}: Presentation &
  Readonly<{
    flow: FlowIntake;
    subject: ExecutionSubject;
    source: ExecutionSource;
    hideGasFee: boolean;
  }>) => {
  const { amount, token } = stepsSubjectOf(flow);
  const { yieldDto, prices } = subject;
  const action = source._tag === "Action" ? source.action : source.prepared;
  // A hidden or unknown amount shows no value of it either.
  const shown = amount === "hidden" ? null : amount;
  const amountUsd = action?.amountUsd;
  const fiat =
    shown &&
    (amountUsd?.isGreaterThan(0)
      ? formatUsd(amountUsd, locale)
      : formatTokenAmountInUSD({ amount: shown, locale, prices, token }));
  // The conversion a confidential deposit runs first has no estimate.
  const gas = formatFeeWithUsd({
    amount:
      source._tag === "Action" && !hideGasFee
        ? reviewGasAmount(source.action, exactDecimal(0))
        : null,
    locale,
    prices,
    token: yieldDto.mechanics.gasFeeToken,
  });
  const received =
    flow._tag === "Enter" && shown
      ? getYieldOutputAmount(yieldDto, { amount: shown, token })
      : null;
  const amountValue = shown
    ? `${formatTokenAmount(shown, locale, "down")} ${token.symbol}`
    : t("shared.confidential.hidden");
  return [
    ...(amount === null
      ? []
      : [
          {
            label: t("steps.details.amount"),
            testId: "steps-details-amount",
            value: amountValue,
            ...(fiat ? { caption: fiat } : {}),
          },
        ]),
    {
      label: t("steps.details.yield"),
      testId: "steps-details-yield",
      logo: {
        name: yieldDto.metadata.name,
        src: yieldDto.metadata.logoURI ?? undefined,
      },
      value: formatReviewDestination({
        providerName: reviewAttribution(subject)?.name,
        t,
        yieldName: yieldDto.metadata.name,
      }),
    },
    ...(gas
      ? [
          {
            label: t("steps.details.gas"),
            testId: "steps-details-gas",
            value: gas,
          },
        ]
      : []),
    ...(received
      ? [
          {
            label: t("steps.details.receive"),
            testId: "steps-details-receive",
            value: `${formatTokenAmount(received.amount, locale, "nearest")} ${received.token.symbol}`,
          },
        ]
      : []),
  ];
};

/** A preparation runs in the browser: one phase, with its own messages. */
const preparationStep = (
  t: TFunction,
  row: YieldStepRow,
  kind: "encrypt" | "decrypt"
): NonNullable<TransactionFlowStepsRow["placed"]> => {
  switch (row.done ? "done" : row.phases.sign) {
    case "done":
      return { state: "done" };
    case "active":
      return { message: t(`steps.${kind}_desc`), state: "active" };
    case "failed": {
      const { failure = null } = row;
      // What Retry may still fix is named by the preparation; the rest says
      // why it can't be.
      const final =
        failure?._tag === "PreparationFailed"
          ? null
          : describeTransactionFailure(t, failure);
      return {
        message: final?.message ?? t(`steps.${kind}_error`),
        state: "failed",
      };
    }
    default:
      return { state: "pending" };
  }
};

/** The Yield workflow's rows as the Steps page lists them. */
export const stepsRows = (
  t: TFunction,
  {
    txStates,
    yieldId,
  }: Readonly<{ txStates: ReadonlyArray<YieldStepRow>; yieldId: YieldId }>
): ReadonlyArray<TransactionFlowStepsRow> => {
  const context = isEthenaUsdeStaking(yieldId) ? "ETHENA_USDE" : undefined;
  return txStates.map((row) => {
    const preparation = getConfidentialPreparationStep(row.type);
    return {
      done: row.done,
      explorerUrl: row.explorerUrl,
      external: row.external ?? null,
      hash: row.hash,
      id: row.id,
      phases: row.phases,
      type: formatTransactionTypeLabel(row.type, t, { context }),
      placed: preparation ? preparationStep(t, row, preparation) : undefined,
    };
  });
};

/** How Steps and Complete are tracked: the journey the Execution runs. */
export const trackedPages = {
  Steps: {
    Enter: "Staking steps",
    Exit: "Unstake steps",
    Manage: "Pending action steps",
  },
  Complete: {
    Enter: "Stake complete",
    Exit: "Unstake complete",
    Manage: "Pending action complete",
  },
} as const;

/** The position the finished flow leads to, as the portfolio holds it. */
type CompletedPosition = Readonly<{
  balances: ReadonlyArray<EarnBalance>;
}>;

/** What Complete reads besides the Session. */
type CompleteInput = Presentation &
  Readonly<{
    flow: FlowIntake;
    subject: ExecutionSubject;
    transactions: TransactionExecution["transactions"];
    /** When the workflow completed; null while unknown. */
    completedAt: DateTime.Utc | null;
    /** The presentation clock; null until it ticked. */
    now: DateTime.Utc | null;
    timeZone: DateTime.TimeZone;
    /** The position balance the flow led to; null until the portfolio holds it. */
    position: CompletedPosition | null;
    tokenLogo: TokenLogoOf;
  }>;

/** What Complete's title names of the action, which is known as it starts. */
type CompletedAction = Readonly<{
  /** Formatted; empty when the action names none, or it is encrypted. */
  amount: string;
  symbol: string;
  /** The batch that settles it; null when it settled at once. */
  batchSide: "subscription" | "redemption" | null;
  /** What a pending action did, in words; empty for any other. */
  pendingAction: Readonly<{ pendingAction?: string }>;
}>;

type TitleInput = Pick<CompleteInput, "flow" | "locale" | "subject" | "t">;

const completedAction = ({
  flow,
  locale,
  subject: { yieldDto },
  t,
}: TitleInput): CompletedAction => {
  const ethena = isEthenaUsdeStaking(yieldDto.id)
    ? { context: "ethena_usde" }
    : {};
  switch (flow._tag) {
    case "Continue": {
      const completion = continuationCompletion(flow.intake);
      const pendingType = continuedPendingAction(flow.intake.action);
      return {
        // One it doesn't name, or that is encrypted, is unknown, not zero.
        amount:
          completion.amount === null || completion.amount === "hidden"
            ? ""
            : formatTokenAmount(completion.amount, locale, "down"),
        symbol: completion.inputToken.symbol,
        batchSide: completion.batchSide,
        pendingAction:
          pendingType === null
            ? {}
            : {
                pendingAction: t(
                  `complete.pending_action.${toLowerCase(pendingType)}` as const,
                  ethena
                ),
              },
      };
    }
    case "Enter":
      return {
        amount: formatTokenAmount(requestAmount(flow), locale, "down"),
        symbol: flow.intake.selectedToken.symbol,
        batchSide: isConfidentialYield(yieldDto) ? "subscription" : null,
        pendingAction: {},
      };
    case "Exit": {
      const completion = exitCompletion(flow, yieldDto);
      return {
        amount: formatTokenAmount(completion.amount, locale, "down"),
        symbol: completion.token.symbol,
        batchSide: completion.batched ? "redemption" : null,
        pendingAction: {},
      };
    }
    case "Manage": {
      const { intake } = flow;
      const context = getPendingActionLabelContext(
        intake.request.action,
        intake.balanceType,
        { confidential: isConfidentialYield(yieldDto) }
      );
      return {
        // An encrypted balance's amount is unknown, not zero.
        amount:
          intake.balanceHidden || intake.amount === null
            ? ""
            : formatTokenAmount(
                exactDecimal(intake.amount.amount),
                locale,
                "down"
              ),
        symbol: (intake.amount?.token ?? intake.interactedToken).symbol,
        batchSide: null,
        pendingAction: {
          pendingAction: t(
            `complete.pending_action.${toLowerCase(intake.request.action)}` as const,
            context === undefined ? ethena : { context }
          ),
        },
      };
    }
  }
};

/** The success title's key, by what the flow did. */
const successKey = (
  flow: FlowIntake,
  batchSide: CompletedAction["batchSide"]
) => {
  if (batchSide === "redemption") return "complete.withdrawal_submitted";
  const intent = flowIntent(flow);
  if (intent === "exit") return "complete.successfully_unstaked";
  if (intent === "manage") return "complete.successfully_pending_action";
  if (batchSide !== null) return "complete.deposit_submitted";
  return "complete.successfully_staked";
};

const titleOf = (
  { flow, subject: { yieldDto }, t }: TitleInput,
  { amount, batchSide, pendingAction, symbol }: CompletedAction
) => {
  const options = isEthenaUsdeStaking(yieldDto.id)
    ? { context: "ethena_usde" }
    : {};
  const yieldType = getExtendedYieldType(yieldDto);
  return t(successKey(flow, batchSide), {
    action:
      flowIntent(flow) === "exit"
        ? t(`complete.unstake.${yieldType}`, options)
        : t(`complete.stake.${yieldType}`, options),
    amount,
    tokenNetwork: symbol,
    ...pendingAction,
  });
};

/** Complete's title, which the flow also announces as Complete shows. */
export const completeTitle = (input: TitleInput) =>
  titleOf(input, completedAction(input));

/** A deposit's year of rewards, as Review estimated them, with their fiat value in the deposited token. */
const yearlyEarnings = (
  input: CompleteInput,
  flow: Extract<YieldFlowIntake, { _tag: "Enter" }>
) => {
  const { subject, locale, t } = input;
  const { yieldDto, validators, prices } = subject;
  const yearly = getYieldEstimatedRewards({
    amount: requestAmount(flow),
    campaign: subject.campaign,
    campaignStanding: campaignStandingOf(flow.intake),
    validators: new Map(
      validators.map((validator) => [validator.key, validator])
    ),
    yield: yieldDto,
  })?.yearly;
  if (!yearly) return undefined;
  const symbol = rewardsTokenSymbol(flow, yieldDto, validators);
  const token = flow.intake.selectedToken;
  const usd =
    prices && symbol === token.symbol
      ? getTokenPriceInUSD({
          amount: yearly,
          prices,
          token,
        })
      : null;
  return {
    label: t("complete.position.yearly_earnings"),
    testId: "complete-yearly-earnings",
    value: `+${formatTokenAmount(yearly, locale, "nearest")} ${symbol}`,
    ...(usd ? { caption: formatUsd(usd, locale) } : {}),
  };
};

/** When an exit's funds unlock, formatted; an unlock within a day shows its time. */
const formatUnlock = (
  { now, locale, timeZone }: CompleteInput,
  unlockDate: DateTime.Utc
) =>
  now === null
    ? null
    : formatDateTime(unlockDate, {
        day: "numeric",
        locale,
        month: "short",
        timeZone,
        ...(Duration.isLessThan(
          DateTime.distance(now, unlockDate),
          Duration.days(1)
        )
          ? { hour: "numeric", minute: "2-digit" }
          : {}),
      });

/**
 * What an exit pays out in, named without an amount as on Review: the exit's
 * amount is in the Exit Unit (ADR 0014).
 */
const receivedRow = (
  { t, tokenLogo }: Pick<CompleteInput, "t" | "tokenLogo">,
  {
    pending,
    symbol,
    token,
  }: Readonly<{
    /** The payout is still to come. */
    pending: boolean;
    symbol: string;
    /** Null when the yield does not list it: its symbol's initials show. */
    token: Token | null;
  }>
) => ({
  label: pending ? t("complete.you_will_receive") : t("complete.you_received"),
  testId: "complete-received",
  value: symbol,
  logo: token === null ? { name: symbol } : tokenLogo(token),
});

/**
 * What a continued action adds to Complete: for an exit, its payout and when
 * its funds unlock.
 */
const continuationVariant = (
  input: CompleteInput,
  intake: ContinueFlow["intake"],
  { amount, symbol }: CompletedAction
) => {
  const { t, subject } = input;
  const completion = continuationCompletion(intake);
  const exit = intake.action.intent === "exit";
  const unlockDate =
    exit && input.completedAt !== null
      ? exitUnlockDate({
          balances: input.position?.balances ?? [],
          batched: completion.batchSide === "redemption",
          completedAt: input.completedAt,
          yieldDto: subject.yieldDto,
        })
      : null;
  const unlocksAt = unlockDate && formatUnlock(input, unlockDate);
  const { receiveToken } = completion;
  return {
    markToken: (receiveToken ?? completion.inputToken) as Token | null,
    rows: receiveToken
      ? [
          receivedRow(input, {
            pending:
              unlockDate !== null || completion.batchSide === "redemption",
            symbol: receiveToken.symbol,
            token: receiveToken,
          }),
        ]
      : [],
    note: unlocksAt
      ? t("complete.unlock_reminder", { amount, date: unlocksAt, symbol })
      : null,
    earnings: undefined,
  };
};

/** What only the flow's own kind adds to Complete, besides its title. */
const completeVariant = (input: CompleteInput, completed: CompletedAction) => {
  const { flow, subject, locale, t } = input;
  const { yieldDto } = subject;
  switch (flow._tag) {
    case "Continue":
      return continuationVariant(input, flow.intake, completed);
    case "Enter": {
      const received =
        completed.batchSide === null
          ? getYieldOutputAmount(yieldDto, {
              amount: requestAmount(flow),
              token: flow.intake.selectedToken,
            })
          : null;
      return {
        markToken: flow.intake.selectedToken as Token | null,
        rows: received
          ? [
              {
                label: t("complete.you_received"),
                testId: "complete-received",
                value: `${formatTokenAmount(received.amount, locale, "nearest")} ${received.token.symbol}`,
              },
            ]
          : [],
        note: null as string | null,
        earnings: yearlyEarnings(input, flow),
      };
    }
    case "Exit": {
      const completion = exitCompletion(flow, yieldDto);
      const unlockDate =
        input.completedAt === null
          ? null
          : exitUnlockDate({
              balances: input.position?.balances ?? [],
              batched: completion.batched,
              completedAt: input.completedAt,
              yieldDto,
            });
      const unlocksAt = unlockDate && formatUnlock(input, unlockDate);
      const { receiveToken } = completion;
      const payoutToken = receiveToken
        ? (findYieldToken(yieldDto, receiveToken.address) ?? null)
        : null;
      return {
        // A payout in another token shows that token, when the yield lists it.
        markToken: receiveToken ? payoutToken : completion.token,
        rows: receiveToken
          ? [
              receivedRow(input, {
                pending: unlockDate !== null || completion.batched,
                symbol: receiveToken.symbol,
                token: payoutToken,
              }),
            ]
          : [],
        note: unlocksAt
          ? t("complete.unlock_reminder", {
              amount: completed.amount,
              date: unlocksAt,
              symbol: completed.symbol,
            })
          : null,
        earnings: undefined,
      };
    }
    case "Manage":
      return {
        markToken: (flow.intake.amount?.token ??
          flow.intake.interactedToken) as Token | null,
        rows: [],
        note: null,
        earnings: undefined,
      };
  }
};

/**
 * Complete's success summary: what happened, with the token it was about
 * and who ran it; the position it left, once the portfolio holds it, and
 * what a deposit should earn there; what it returned, what is left to do,
 * and its transactions on their block explorer.
 */
export const completeView = (input: CompleteInput) => {
  const { subject, transactions, t, locale, tokenLogo } = input;
  const { yieldDto } = subject;
  const completed = completedAction(input);
  const variant = completeVariant(input, completed);
  const nextBatch =
    completed.batchSide === null
      ? null
      : formatNextBatchTiming({
          now: input.now,
          side: completed.batchSide,
          t,
          yieldDto,
        });
  const batchNote = (() => {
    if (nextBatch === null) return null;
    return nextBatch._tag === "due"
      ? t("complete.next_batch_imminent")
      : t("complete.next_batch_in", { duration: nextBatch.duration });
  })();
  const attribution = reviewAttribution(subject);
  const markLogo = variant.markToken ? tokenLogo(variant.markToken) : null;
  // One figure in one token, as Manage shows the position; none otherwise.
  const sums = input.position
    ? getPositionValueTotal(input.position.balances)
    : [];
  const total = sums.length === 1 ? (sums[0] ?? null) : null;
  const typeContext = isEthenaUsdeStaking(yieldDto.id)
    ? "ETHENA_USDE"
    : undefined;
  return {
    title: titleOf(input, completed),
    mark: {
      name: markLogo?.name ?? completed.symbol,
      tokenSrc: markLogo?.src,
      providerSrc: attribution?.logo,
    },
    ...attributionLine(t, attribution),
    position:
      total !== null || variant.earnings !== undefined
        ? {
            heading: t("complete.position.heading"),
            value:
              total === null
                ? undefined
                : `${formatTokenAmount(total.amount, locale, "down")} ${total.token.symbol}`,
            caption: total?.amountUsd?.isGreaterThan(0)
              ? formatUsd(total.amountUsd, locale)
              : undefined,
            earnings: variant.earnings,
          }
        : undefined,
    rows: variant.rows,
    note: batchNote ?? variant.note ?? undefined,
    transactions: getYieldTransactionCompletionUrls(transactions).map(
      (transaction, index) => {
        const type = capitalize(
          toLowerCase(
            formatTransactionTypeLabel(transaction.type, t, {
              context: typeContext,
            })
          )
        );
        return {
          id: `${index}-${transaction.url}`,
          label: type,
          href: transaction.url,
          viewLabel: t("complete.view_transaction", { type }),
          hash:
            transaction.hash === null
              ? undefined
              : formatTransactionHash(transaction.hash),
        };
      }
    ),
  };
};
