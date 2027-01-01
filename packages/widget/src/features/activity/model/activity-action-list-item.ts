import { DateTime } from "effect";

import {
  ActionStatus,
  findYieldToken,
  getActionInputToken,
  TransactionStatus,
  getActionValidatorAddresses,
} from "../../../domain/action/rules.ts";
import {
  awaitsNextStep,
  isContinuableYieldAction,
  isExternallyExecutedYieldAction,
} from "../../../domain/activity/action-capabilities.ts";
import { toBorrowNetworkToken } from "../../../domain/borrow/token.ts";
import type { YieldAction } from "../../../domain/earn/action-models.ts";
import {
  type ConfidentialActionKind,
  type ConfidentialSettlement,
  getConfidentialActionKind,
  getConfidentialSettlement,
} from "../../../domain/earn/confidential.ts";
import { getExitAmountToken } from "../../../domain/earn/denomination.ts";
import type { UnsuccessfulExternalStatus } from "../../../domain/earn/external-request.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  isUnstakeYieldType,
} from "../../../domain/earn/yield.ts";
import { fromBaseUnits } from "../../../domain/finance/base-units.ts";
import type { Token } from "../../../domain/token/token.ts";
import {
  formatDateTime,
  getActivityRelativeTime,
} from "../../../shared/lib/date.ts";
import { sentenceCaseEnumValue } from "../../../shared/lib/formatters.ts";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import type {
  ActivityActionItem,
  BorrowActivityItem,
  YieldActivityItem,
} from "./activity-action.ts";
import { getActivityDayKey } from "./activity-days.ts";
import {
  awaitingExternalStage,
  type ExternalProgressById,
  noExternalProgress,
} from "./external-requests.ts";

export type ActivityDirection = "deposit" | "withdraw" | "rewards" | "neutral";

export type ActivityStatusLabel =
  /** A confidential deposit or private exit waiting for its batch to run. */
  | "awaiting_settlement"
  | "canceled"
  | "completed"
  | "created"
  | "expired"
  | "failed"
  /** Waiting for its next transaction; a yield action continues from Activity. */
  | "in_progress"
  | "processing"
  | "stale"
  /** Its External Request waits for approvals in the host. */
  | "awaiting_approval"
  /** The host approved its External Request but has not broadcast it. */
  | "awaiting_broadcast"
  /** An External Request ran its last step; its next step can continue. */
  | "ready_to_continue"
  /** The host ended its External Request without broadcasting it. */
  | "request_cancelled"
  | "request_expired"
  | "request_failed"
  | "request_rejected";

type BorrowActivityActionType = BorrowActivityItem["actionData"]["action"];

/** An action reads as what it did only once it completed, else as what it does. */
export type ActivityActionTitle =
  | { readonly _tag: "deposited"; readonly tokenSymbol: string | null }
  | { readonly _tag: "deposit"; readonly tokenSymbol: string | null }
  /** Confidential deposits only settle when a later batch runs. */
  | { readonly _tag: "deposit_submitted"; readonly tokenSymbol: string | null }
  /** A confidential deposit its batch cancelled. */
  | { readonly _tag: "deposit_canceled"; readonly tokenSymbol: string | null }
  | { readonly _tag: "withdrew"; readonly tokenSymbol: string | null }
  | { readonly _tag: "withdraw"; readonly tokenSymbol: string | null }
  /** Leaving a staking yield; a later withdrawal takes the tokens out. */
  | { readonly _tag: "unstaked"; readonly tokenSymbol: string | null }
  | { readonly _tag: "unstake"; readonly tokenSymbol: string | null }
  /** A Redelegation (GLOSSARY): the balance only changed validator. */
  | { readonly _tag: "redelegated"; readonly tokenSymbol: string | null }
  | { readonly _tag: "redelegate"; readonly tokenSymbol: string | null }
  /** A confidential private exit only joins the next redemption batch. */
  | {
      readonly _tag: "private_withdrawal_requested";
      readonly tokenSymbol: string | null;
    }
  /** A confidential private exit its batch cancelled. */
  | {
      readonly _tag: "private_withdrawal_canceled";
      readonly tokenSymbol: string | null;
    }
  /** The WITHDRAW that pays out a confidential instant exit. */
  | {
      readonly _tag: "instant_withdrawal_finalized";
      readonly tokenSymbol: string | null;
    }
  | { readonly _tag: "rewards" }
  /** Acting on a balance in a way this widget version has no name for. */
  | { readonly _tag: "other"; readonly tokenSymbol: string | null }
  | {
      readonly _tag: "generic";
      readonly actionLabel: string;
      readonly tokenSymbol: string | null;
    }
  | {
      readonly _tag: "borrow";
      readonly action: BorrowActivityActionType;
      readonly completed: boolean;
      readonly tokenSymbol: string | null;
    };

export type ActivityPresentationTime = {
  readonly now: DateTime.Utc;
  readonly timeZone: DateTime.TimeZone;
};

/**
 * When a row's action happened, under the header of the day it was created:
 * how long ago within a day, its time of day after that, with its date too
 * when that falls on another day.
 */
type ActivityListTime =
  | { readonly unit: "now" }
  | { readonly unit: "minutes" | "hours"; readonly value: number }
  | { readonly unit: "clock"; readonly label: string };

type ActivityActionListItemProjection = {
  readonly amount: string | null;
  /** `−` is the minus sign (U+2212), as negative figures read everywhere. */
  readonly amountSign: "" | "+" | "−";
  readonly direction: ActivityDirection;
  readonly isPositive: boolean;
  readonly statusLabel: ActivityStatusLabel | null;
  /**
   * It ended without taking effect (failed or canceled): its amount never
   * moved, and its time is when it ended.
   */
  readonly voided: boolean;
  /**
   * When the action was created, or when it ended if voided; the receipt
   * gives its full dates and times.
   */
  readonly time: ActivityListTime | null;
  readonly title: ActivityActionTitle;
  /** The token the action names, whose logo leads its row and receipt. */
  readonly token: Token | null;
  /** The symbol of the token the amount is in. */
  readonly amountTokenSymbol: string | null;
  /** The amount in USD, which a row shows when its token is unknown. */
  readonly amountFiat: string | null;
  /** The amount a row shows, signed: see `resolveAmountText`. */
  readonly amountText: string | null;
};

const projectActivityListTime = ({
  at,
  createdAt,
  locale,
  presentationTime,
}: {
  readonly at: DateTime.Utc;
  readonly createdAt: DateTime.Utc;
  readonly locale: string;
  readonly presentationTime: ActivityPresentationTime | null;
}): ActivityListTime | null => {
  if (!presentationTime) return null;
  const { now, timeZone } = presentationTime;
  const relative = getActivityRelativeTime(at, now);
  switch (relative.unit) {
    case "now":
      return relative;
    case "minutes":
    case "hours":
      return { unit: relative.unit, value: relative.value };
    case "days": {
      const onCreationDay =
        getActivityDayKey(at, timeZone) ===
        getActivityDayKey(createdAt, timeZone);
      return {
        unit: "clock",
        label: formatDateTime(at, {
          locale,
          timeZone,
          hour: "numeric",
          minute: "2-digit",
          ...(onCreationDay ? {} : { day: "numeric", month: "short" }),
        }),
      };
    }
  }
};

/**
 * Whether an outcome took no effect, so its amount never moved. An expired
 * action is not: it stopped waiting for its next transaction after earlier
 * ones confirmed.
 */
const VOIDED_STATUS: Record<ActivityStatusLabel, boolean> = {
  awaiting_settlement: false,
  canceled: true,
  completed: false,
  created: false,
  expired: false,
  failed: true,
  in_progress: false,
  processing: false,
  stale: false,
  awaiting_approval: false,
  awaiting_broadcast: false,
  ready_to_continue: false,
  request_cancelled: true,
  request_expired: true,
  request_failed: true,
  request_rejected: true,
};

const REQUEST_OUTCOME_LABEL = {
  CANCELLED: "request_cancelled",
  EXPIRED: "request_expired",
  FAILED: "request_failed",
  REJECTED: "request_rejected",
} as const satisfies Record<UnsuccessfulExternalStatus, ActivityStatusLabel>;

/**
 * When a voided Yield action ended: its batch's cancellation, its completion,
 * else when its last transaction was sent, else its creation. Transactions
 * are created with the action, so only a send dates its end.
 */
const resolveYieldEndedAt = (
  action: YieldActivityItem["actionData"],
  settlement: ConfidentialSettlement | null
): DateTime.Utc => {
  if (settlement?._tag === "Cancelled") return settlement.at;
  if (action.completedAt) return action.completedAt;
  return action.transactions.reduce(
    (latest, { broadcastedAt }) =>
      broadcastedAt ? DateTime.max(latest, broadcastedAt) : latest,
    action.createdAt
  );
};

/** All that is known of what an action of an unknown type does. */
const INTENT_DIRECTION = {
  enter: "deposit",
  exit: "withdraw",
  manage: "neutral",
} as const satisfies Record<YieldAction["intent"], ActivityDirection>;

const getActivityDirection = ({
  intent,
  type,
}: Pick<YieldAction, "intent" | "type">): ActivityDirection => {
  switch (type) {
    case "STAKE":
    case "STAKE_LOCKED":
    case "REBOND":
      return "deposit";
    case "UNSTAKE":
    case "WITHDRAW_REQUEST":
    case "INSTANT_WITHDRAW":
    case "WITHDRAW":
    case "WITHDRAW_ALL":
    case "CLAIM_UNSTAKED":
    case "UNLOCK_LOCKED":
      return "withdraw";
    case "CLAIM_REWARDS":
    case "RESTAKE_REWARDS":
    case "AUTO_SWEEP_UNSTAKE_REWARDS":
    case "AUTO_SWEEP_WITHDRAW_REWARDS":
      return "rewards";
    case "VOTE":
    case "REVOKE":
    case "VOTE_LOCKED":
    case "REVOTE":
    case "MIGRATE":
    case "MERGE":
    case "VERIFY_WITHDRAW_CREDENTIALS":
    case "DELEGATE":
    case "CANCEL_PENDING":
    // Moves a balance already staked.
    case "RESTAKE":
    // Hands back an expired request's tokens.
    case "REFUND_REQUEST":
    // Swap a staked token for its wrapped form and back.
    case "WRAP":
    case "UNWRAP":
      return "neutral";
    case "unknown":
      return INTENT_DIRECTION[intent];
  }
};

const BORROW_ACTIVITY_DIRECTION: Record<
  BorrowActivityActionType,
  ActivityDirection
> = {
  borrow: "neutral",
  disableCollateral: "neutral",
  enableCollateral: "neutral",
  repay: "neutral",
  supply: "deposit",
  supplyAndBorrow: "deposit",
  withdraw: "withdraw",
};

// Borrow rows cannot be continued from Activity; waiting still reads as under way.
const BORROW_ACTIVITY_STATUS_LABEL: Record<
  BorrowActivityItem["actionData"]["status"],
  ActivityStatusLabel
> = {
  CANCELED: "canceled",
  CREATED: "created",
  FAILED: "failed",
  PROCESSING: "processing",
  STALE: "stale",
  SUCCESS: "completed",
  WAITING_FOR_NEXT: "in_progress",
};

/** How a confidential deposit's or private exit's batch resolved, if it is one. */
export const getActivitySettlement = ({
  actionData,
  yieldData,
}: YieldActivityItem): ConfidentialSettlement | null =>
  yieldData ? getConfidentialSettlement(yieldData, actionData) : null;

const SETTLEMENT_STATUS_LABEL: Record<
  ConfidentialSettlement["_tag"],
  ActivityStatusLabel
> = {
  Awaiting: "awaiting_settlement",
  Cancelled: "canceled",
  Settled: "completed",
};

/**
 * A waiting action is in progress until its continuation window closes, and
 * ready to continue only when it pays its owner. An
 * External Request's unsuccessful outcome reads as the host reported it,
 * apart from a failure on chain; one still in the host reads as where it
 * stands there.
 */
const projectActivityStatusLabel = (
  { actionData: action, walletScope }: YieldActivityItem,
  settlement: ConfidentialSettlement | null,
  presentationTime: ActivityPresentationTime | null,
  externalProgress: ExternalProgressById
): ActivityStatusLabel | null => {
  if (settlement) return SETTLEMENT_STATUS_LABEL[settlement._tag];
  if (action.status !== ActionStatus.SUCCESS) {
    for (const { external, status } of action.transactions) {
      // The action went on without a skipped step, whatever became of its request.
      if (external?._tag === "Ended" && status !== TransactionStatus.SKIPPED)
        return REQUEST_OUTCOME_LABEL[external.outcome];
    }
  }
  const awaiting =
    presentationTime === null
      ? null
      : awaitingExternalStage(action, externalProgress, presentationTime.now);
  if (awaiting !== null) return awaiting;
  switch (action.status) {
    case ActionStatus.SUCCESS:
      return "completed";
    case ActionStatus.FAILED:
      return "failed";
    case ActionStatus.WAITING_FOR_NEXT:
      if (presentationTime === null) return "in_progress";
      if (!awaitsNextStep(action, presentationTime.now)) return "expired";
      return isExternallyExecutedYieldAction(action) &&
        isContinuableYieldAction(action, walletScope, presentationTime.now)
        ? "ready_to_continue"
        : "in_progress";
    case ActionStatus.CANCELED:
      return "canceled";
    case ActionStatus.CREATED:
      return "created";
    case ActionStatus.PROCESSING:
      return "processing";
    case ActionStatus.STALE:
      return "stale";
  }
};

const ADDRESS_LIKE_TOKEN = /^0x[0-9a-fA-F]{40}$/i;

const getReadableRawTokenSymbol = (
  value: string | null | undefined
): string | null => {
  const normalizedValue = value?.trim();

  if (
    !normalizedValue ||
    normalizedValue.toLowerCase() === "0x" ||
    ADDRESS_LIKE_TOKEN.test(normalizedValue)
  ) {
    return null;
  }

  return normalizedValue;
};

/**
 * The tokens an action shows: its amount in the token of the field it came
 * from, its title in what it put in or paid out. An enter is in its input
 * token; an exit's amount is in the input token it names, else in the Exit
 * Unit, and its title names the Exit Receive Token; any other action pays the
 * Value Token.
 */
const resolveActivityActionTokens = (
  yieldData: EarnYieldWithProvider,
  action: YieldActivityItem["actionData"]
): Readonly<{ readonly amountToken: Token; readonly titleToken: Token }> => {
  switch (action.intent) {
    case "enter": {
      const token =
        getActionInputToken({ actionDto: action, yieldDto: yieldData }) ??
        yieldData.token;
      return { amountToken: token, titleToken: token };
    }
    case "exit": {
      const { inputToken, outputToken } = action.rawArguments ?? {};
      const amountToken =
        (inputToken ? findYieldToken(yieldData, inputToken) : undefined) ??
        getExitAmountToken(yieldData);
      return {
        amountToken,
        titleToken:
          (outputToken ? findYieldToken(yieldData, outputToken) : undefined) ??
          amountToken,
      };
    }
    case "manage":
      return { amountToken: yieldData.token, titleToken: yieldData.token };
  }
};

/**
 * The symbols a row shows and the token its logo shows. A yield the API no
 * longer lists leaves only the raw token its arguments name: a symbol, with
 * no logo.
 */
const resolveListTokens = ({
  action,
  direction,
}: {
  readonly action: YieldActivityItem;
  readonly direction: ActivityDirection;
}): Readonly<{
  readonly amountTokenSymbol: string | null;
  readonly titleToken: Token | null;
  readonly titleTokenSymbol: string | null;
}> => {
  const yieldData = action.yieldData;

  if (!yieldData) {
    const { inputToken, outputToken } = action.actionData.rawArguments ?? {};
    const preferredToken =
      direction === "withdraw" || direction === "neutral"
        ? (outputToken ?? inputToken)
        : (inputToken ?? outputToken);
    const symbol = getReadableRawTokenSymbol(preferredToken);

    return {
      amountTokenSymbol: symbol,
      titleToken: null,
      titleTokenSymbol: symbol,
    };
  }

  const yieldTokenSymbol = getReadableRawTokenSymbol(yieldData.token.symbol);
  const { amountToken, titleToken } = resolveActivityActionTokens(
    yieldData,
    action.actionData
  );

  return {
    amountTokenSymbol:
      getReadableRawTokenSymbol(amountToken.symbol) ?? yieldTokenSymbol,
    titleToken,
    titleTokenSymbol:
      getReadableRawTokenSymbol(titleToken.symbol) ?? yieldTokenSymbol,
  };
};

const resolveAmountSign = ({
  shown,
  direction,
}: {
  /** The amount shown, in its token or in USD. */
  readonly shown: string | null;
  readonly direction: ActivityDirection;
}): "" | "+" | "−" => {
  if (!shown) return "";
  if (direction === "withdraw") return "−";
  if (direction === "deposit" || direction === "rewards") return "+";
  return "";
};

/**
 * The amount a row shows, signed: in its token, or in USD when the token is
 * unknown. With neither, none: a number without its unit is no amount.
 */
const resolveAmountText = ({
  amount,
  amountFiat,
  amountSign,
  amountTokenSymbol,
}: {
  readonly amount: string | null;
  readonly amountFiat: string | null;
  readonly amountSign: "" | "+" | "−";
  readonly amountTokenSymbol: string | null;
}) => {
  if (amount && amountTokenSymbol) {
    return `${amountSign}${amount} ${amountTokenSymbol}`;
  }
  return amountFiat ? `${amountSign}${amountFiat}` : null;
};

const resolveTitle = ({
  action: { actionData, yieldData },
  completed,
  confidentialKind,
  direction,
  settlement,
  tokenSymbol,
}: {
  readonly action: YieldActivityItem;
  readonly completed: boolean;
  readonly confidentialKind: ConfidentialActionKind | null;
  readonly direction: ActivityDirection;
  readonly settlement: ConfidentialSettlement | null;
  readonly tokenSymbol: string | null;
}): ActivityActionTitle => {
  switch (direction) {
    case "deposit":
      if (settlement?._tag === "Cancelled")
        return { _tag: "deposit_canceled", tokenSymbol };
      if (settlement?._tag === "Awaiting")
        return { _tag: "deposit_submitted", tokenSymbol };
      return { _tag: completed ? "deposited" : "deposit", tokenSymbol };
    case "withdraw":
      if (settlement?._tag === "Cancelled")
        return { _tag: "private_withdrawal_canceled", tokenSymbol };
      if (settlement?._tag === "Awaiting")
        return { _tag: "private_withdrawal_requested", tokenSymbol };
      if (completed && confidentialKind === "instantExitPayout")
        return { _tag: "instant_withdrawal_finalized", tokenSymbol };
      // A Confidential Vault's exits are withdrawals throughout.
      if (
        confidentialKind === null &&
        actionData.type === "UNSTAKE" &&
        yieldData !== null &&
        isUnstakeYieldType(getExtendedYieldType(yieldData))
      )
        return { _tag: completed ? "unstaked" : "unstake", tokenSymbol };
      return { _tag: completed ? "withdrew" : "withdraw", tokenSymbol };
    case "rewards":
      return { _tag: "rewards" };
    default:
      // A RESTAKE that names no validator recovers shares instead.
      if (
        actionData.type === "RESTAKE" &&
        (getActionValidatorAddresses(actionData) ?? []).length > 0
      )
        return { _tag: completed ? "redelegated" : "redelegate", tokenSymbol };
      if (actionData.type === "unknown") return { _tag: "other", tokenSymbol };
      return {
        _tag: "generic",
        actionLabel: sentenceCaseEnumValue(actionData.type),
        tokenSymbol,
      };
  }
};

// Borrow actions carry either a decimal amount or base units in the token's decimals.
export const resolveBorrowActivityAmount = ({
  actionData,
  token,
}: BorrowActivityItem) => {
  const { amount, amountRaw } = actionData.rawArguments ?? {};
  if (amount) return amount;
  if (amountRaw === undefined || !token) return null;

  return fromBaseUnits(amountRaw, token.decimals);
};

const projectBorrowActivityListItem = ({
  action,
  locale,
  presentationTime,
}: {
  readonly action: BorrowActivityItem;
  readonly locale: string;
  readonly presentationTime: ActivityPresentationTime | null;
}): ActivityActionListItemProjection => {
  const borrowAction = action.actionData;
  const direction = BORROW_ACTIVITY_DIRECTION[borrowAction.action];
  const tokenSymbol = getReadableRawTokenSymbol(action.token?.symbol);
  const exactAmount = resolveBorrowActivityAmount(action);
  const amount = exactAmount
    ? formatTokenAmount(exactAmount, locale, "down")
    : null;

  const amountSign = resolveAmountSign({ shown: amount, direction });
  // Borrow actions carry no USD value.
  const amountFiat = null;

  const statusLabel = BORROW_ACTIVITY_STATUS_LABEL[borrowAction.status];
  const voided = VOIDED_STATUS[statusLabel];

  return {
    amount,
    amountSign,
    direction,
    isPositive: direction === "deposit",
    statusLabel,
    voided,
    // A Borrow action records only when it was created.
    time: projectActivityListTime({
      at: borrowAction.createdAt,
      createdAt: borrowAction.createdAt,
      locale,
      presentationTime,
    }),
    title: {
      _tag: "borrow",
      action: borrowAction.action,
      completed: statusLabel === "completed",
      tokenSymbol,
    },
    token: action.token
      ? toBorrowNetworkToken({ network: action.network, token: action.token })
      : null,
    amountTokenSymbol: tokenSymbol,
    amountFiat,
    amountText: resolveAmountText({
      amount,
      amountFiat,
      amountSign,
      amountTokenSymbol: tokenSymbol,
    }),
  };
};

export const projectActivityActionListItem = ({
  action,
  externalProgress = noExternalProgress,
  locale,
  presentationTime,
}: {
  readonly action: ActivityActionItem;
  /** The host's progress on the wallet's External Requests. */
  readonly externalProgress?: ExternalProgressById;
  readonly locale: string;
  readonly presentationTime: ActivityPresentationTime | null;
}): ActivityActionListItemProjection => {
  if (action._tag === "borrow") {
    return projectBorrowActivityListItem({ action, locale, presentationTime });
  }

  const direction = getActivityDirection(action.actionData);
  const confidentialKind = action.yieldData
    ? getConfidentialActionKind(action.yieldData, action.actionData)
    : null;
  const settlement = getActivitySettlement(action);
  const { amountTokenSymbol, titleToken, titleTokenSymbol } = resolveListTokens(
    {
      action,
      direction,
    }
  );
  const amount =
    action.actionData.amount == null
      ? null
      : formatTokenAmount(action.actionData.amount, locale, "down");
  const amountFiat = action.actionData.amountUsd?.isGreaterThan(0)
    ? formatUsd(action.actionData.amountUsd, locale)
    : null;
  const amountSign = resolveAmountSign({
    shown: amount ?? amountFiat,
    direction,
  });

  const statusLabel = projectActivityStatusLabel(
    action,
    settlement,
    presentationTime,
    externalProgress
  );
  const voided = statusLabel !== null && VOIDED_STATUS[statusLabel];
  const { createdAt } = action.actionData;

  return {
    amount,
    amountSign,
    direction,
    isPositive: direction === "deposit" || direction === "rewards",
    statusLabel,
    voided,
    time: projectActivityListTime({
      at: voided
        ? resolveYieldEndedAt(action.actionData, settlement)
        : createdAt,
      createdAt,
      locale,
      presentationTime,
    }),
    title: resolveTitle({
      action,
      completed: statusLabel === "completed",
      confidentialKind,
      direction,
      settlement,
      tokenSymbol: titleTokenSymbol,
    }),
    token: titleToken,
    amountTokenSymbol,
    amountFiat,
    amountText: resolveAmountText({
      amount,
      amountFiat,
      amountSign,
      amountTokenSymbol,
    }),
  };
};
