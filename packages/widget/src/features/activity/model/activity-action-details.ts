import type BigNumber from "bignumber.js";
import type { DateTime } from "effect";

import {
  compareYieldSteps,
  isContinuableYieldAction,
  nextYieldStep,
  otherReceiver,
} from "../../../domain/activity/action-capabilities.ts";
import { getBorrowMarketPairLabel } from "../../../domain/borrow/market.ts";
import type { BorrowActivityAction } from "../../../domain/borrow/responses.ts";
import type { BorrowToken } from "../../../domain/borrow/token.ts";
import type { ActionTransaction } from "../../../domain/earn/action-models.ts";
import type { ConfidentialSettlement } from "../../../domain/earn/confidential.ts";
import type { UnsuccessfulExternalStatus } from "../../../domain/earn/external-request.ts";
import type { Token } from "../../../domain/token/token.ts";
import { formatDateTime } from "../../../shared/lib/date.ts";
import { formatAddress } from "../../../shared/lib/general.ts";
import {
  formatCompactNumber,
  formatFigureChange,
  formatTokenAmount,
} from "../../../shared/lib/number-format.ts";
import {
  formatBorrowProviderName,
  formatHealthFactor,
  formatLtv,
} from "../../borrow-presentation/index.ts";
import {
  type ActivityActionTitle,
  type ActivityDirection,
  type ActivityPresentationTime,
  type ActivityStatusLabel,
  getActivitySettlement,
  projectActivityActionListItem,
  resolveBorrowActivityAmount,
} from "./activity-action-list-item.ts";
import type {
  ActivityActionItem,
  BorrowActivityItem,
  YieldActivityItem,
} from "./activity-action.ts";
import { findBorrowMarketToken } from "./activity-enrichment.ts";
import {
  type ExternalProgressById,
  noExternalProgress,
} from "./external-requests.ts";
import {
  type ActivityTransactionErrorReason,
  getTransactionErrorReason,
} from "./transaction-error.ts";

type BorrowActivityTransaction = BorrowActivityAction["transactions"][number];

/** A request the user declined in the wallet is cancelled, never failed. */
type ActivityDetailsTransactionStatus =
  | "cancelled"
  | "confirmed"
  | "failed"
  | "in_progress"
  | "not_submitted"
  | "skipped";

type ActivityDetailsTransactionFields = Readonly<{
  readonly broadcastedAt: string | null;
  /** The raw error the network or the wallet reported. */
  readonly error: string | null;
  /** Why it failed, in words: for a failed transaction or one with an error. */
  readonly errorReason: ActivityTransactionErrorReason | null;
  readonly explorerUrl: string | null;
  /**
   * How the host ended the transaction's External Request without a
   * broadcast, apart from any failure on chain.
   */
  readonly externalOutcome: UnsuccessfulExternalStatus | null;
  /** The External Request the host still holds for the transaction. */
  readonly externalRequest: ActivityDetailsExternalRequest | null;
  readonly hash: string | null;
  readonly status: ActivityDetailsTransactionStatus;
}>;

/**
 * An External Request in the host: whether the host approved it, and the
 * approvals and link the host shared, which only an authorized user gets.
 */
type ActivityDetailsExternalRequest = Readonly<{
  readonly approved: boolean;
  /** The approvals received and required, formatted. */
  readonly approvals: Readonly<{ received: string; required: string }> | null;
  /** The host's page for the request, an http(s) URL checked as the host gave it. */
  readonly url: string | null;
}>;

/** Yield and Borrow name transactions from different vocabularies. */
type ActivityDetailsTransaction =
  | (ActivityDetailsTransactionFields & {
      readonly _tag: "yield";
      readonly id: ActionTransaction["id"];
      readonly type: ActionTransaction["type"];
    })
  | (ActivityDetailsTransactionFields & {
      readonly _tag: "borrow";
      readonly id: BorrowActivityTransaction["id"];
      readonly type: BorrowActivityTransaction["type"];
    });

type ActivityDetailsTransactionsSummary =
  | { readonly _tag: "allConfirmed"; readonly count: number }
  | { readonly _tag: "failed"; readonly count: number }
  | { readonly _tag: "inProgress"; readonly count: number }
  | { readonly _tag: "total"; readonly count: number };

/** Borrow-only receipt rows; each is absent when its fact is unknown. */
type ActivityBorrowDetailsProjection = Readonly<{
  readonly collateralFee: string | null;
  readonly healthFactor: string | null;
  readonly ltv: string | null;
  readonly market: string | null;
  readonly originationFee: string | null;
}>;

export type ActivityActionDetailsProjection = Readonly<{
  readonly amount: string | null;
  /** The amount's USD value when the action was made. */
  readonly amountFiat: string | null;
  readonly borrow: ActivityBorrowDetailsProjection | null;
  readonly canContinue: boolean;
  /** When a confidential batch cancelled the request. */
  readonly canceledAt: string | null;
  readonly completedAt: string | null;
  /**
   * The action waits for its next step, whose payload expired: only a fresh
   * Review continues it.
   */
  readonly continuationExpired: boolean;
  /** The action waits for its next step but pays another address. */
  readonly continuationPaysOther: boolean;
  readonly continuationUnavailable: boolean;
  readonly createdAt: string;
  /** What the action did, which badges the token heading the receipt. */
  readonly direction: ActivityDirection;
  readonly network: Token["network"];
  /** Who runs the yield or market. */
  readonly provider: ActivityDetailsEntity | null;
  /** The address the action pays, in full, when it isn't its owner's. */
  readonly receiver: string | null;
  readonly statusLabel: ActivityStatusLabel | null;
  readonly title: ActivityActionTitle;
  /** The token beside the title, whose logo heads the receipt. */
  readonly titleToken: Token | null;
  readonly amountTokenSymbol: string | null;
  /** The amount the receipt heads with, signed: see the list item's. */
  readonly amountText: string | null;
  readonly transactions: ReadonlyArray<ActivityDetailsTransaction>;
  readonly transactionsSummary: ActivityDetailsTransactionsSummary;
  /** The validators the action staked with, by name or short address. */
  readonly validators: ReadonlyArray<ActivityDetailsEntity>;
}>;

/** A name the receipt lists, with its logo where the API gives one. */
type ActivityDetailsEntity = Readonly<{
  readonly logo: string | null;
  readonly name: string;
}>;

const formatDate = (
  value: DateTime.Utc,
  locale: string,
  timeZone: DateTime.TimeZone
) =>
  formatDateTime(value, {
    locale,
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

// Yield and Borrow transactions share the same ten statuses, so one type
// covers both.
const projectTransactionStatus = (
  status: ActionTransaction["status"]
): ActivityDetailsTransactionStatus => {
  switch (status) {
    case "CONFIRMED":
      return "confirmed";
    case "FAILED":
    case "BLOCKED":
      return "failed";
    case "SKIPPED":
      return "skipped";
    case "SIGNED":
    case "BROADCASTED":
    case "PENDING":
      return "in_progress";
    case "NOT_FOUND":
    case "CREATED":
    case "WAITING_FOR_SIGNATURE":
      return "not_submitted";
  }
};

const summarizeTransactions = (
  transactions: ReadonlyArray<ActivityDetailsTransaction>
): ActivityDetailsTransactionsSummary => {
  const failed = transactions.filter(
    (transaction) => transaction.status === "failed"
  ).length;
  if (failed > 0) return { _tag: "failed", count: failed };

  const inProgress = transactions.filter(
    (transaction) => transaction.status === "in_progress"
  ).length;
  if (inProgress > 0) return { _tag: "inProgress", count: inProgress };

  return transactions.every((transaction) => transaction.status === "confirmed")
    ? { _tag: "allConfirmed", count: transactions.length }
    : { _tag: "total", count: transactions.length };
};

const projectCompletedAt = ({
  action,
  locale,
  settlement,
  timeZone,
}: {
  readonly action: YieldActivityItem["actionData"];
  readonly locale: string;
  readonly settlement: ConfidentialSettlement | null;
  readonly timeZone: DateTime.TimeZone;
}) => {
  if (settlement?._tag === "Settled") {
    return formatDate(settlement.at, locale, timeZone);
  }
  return action.completedAt && settlement === null
    ? formatDate(action.completedAt, locale, timeZone)
    : null;
};

const projectYieldActivityDetails = ({
  externalProgress,
  item,
  locale,
  presentationTime,
}: {
  readonly externalProgress: ExternalProgressById;
  readonly item: YieldActivityItem;
  readonly locale: string;
  readonly presentationTime: ActivityPresentationTime;
}): ActivityActionDetailsProjection => {
  const action = item.actionData;
  const listItem = projectActivityActionListItem({
    action: item,
    externalProgress,
    locale,
    presentationTime,
  });
  const receiver = otherReceiver(action, item.walletScope);
  const continuable = isContinuableYieldAction(
    action,
    item.walletScope,
    presentationTime.now
  );
  const statusLabel = listItem.statusLabel;
  const settlement = getActivitySettlement(item);
  const amount = action.amount
    ? `${listItem.amountSign}${formatTokenAmount(action.amount, locale, "down")}`
    : null;
  const transactions = action.transactions
    .toSorted(compareYieldSteps)
    .map((transaction): ActivityDetailsTransaction => {
      const apiStatus = projectTransactionStatus(transaction.status);
      const { external } = transaction;
      const externalOutcome =
        external?._tag === "Ended" && apiStatus !== "skipped"
          ? external.outcome
          : null;
      // The API leaves the request of a step it skipped as it was.
      const requestPending =
        external?._tag === "Pending" && apiStatus !== "skipped";
      const progress = requestPending
        ? (externalProgress.get(transaction.id) ?? null)
        : null;
      const approvals = progress?.approvals;
      const error = transaction.error ?? null;
      // The host's outcome says why; a chain reason would misstate it.
      const errorReason =
        externalOutcome === null && (error !== null || apiStatus === "failed")
          ? getTransactionErrorReason(error)
          : null;
      const status = (() => {
        if (externalOutcome !== null) {
          return externalOutcome === "CANCELLED" ? "cancelled" : "failed";
        }
        return apiStatus === "failed" && errorReason === "cancelled_in_wallet"
          ? "cancelled"
          : apiStatus;
      })();
      return {
        _tag: "yield",
        broadcastedAt: transaction.broadcastedAt
          ? formatDate(
              transaction.broadcastedAt,
              locale,
              presentationTime.timeZone
            )
          : null,
        error,
        errorReason,
        explorerUrl: transaction.explorerUrl ?? null,
        externalOutcome,
        externalRequest: requestPending
          ? {
              approved: progress?.approved ?? false,
              approvals: approvals
                ? {
                    received: formatCompactNumber(approvals.received, locale),
                    required: formatCompactNumber(approvals.required, locale),
                  }
                : null,
              url: progress?.url ?? null,
            }
          : null,
        hash: transaction.hash,
        id: transaction.id,
        status,
        type: transaction.type,
      };
    });

  return {
    amount,
    amountFiat: listItem.amountFiat,
    borrow: null,
    canContinue: item.yieldData !== null && continuable,
    canceledAt:
      settlement?._tag === "Cancelled"
        ? formatDate(settlement.at, locale, presentationTime.timeZone)
        : null,
    // The API completes a batch request when its transactions confirm; it is
    // done when its batch settles.
    completedAt: projectCompletedAt({
      action,
      locale,
      settlement,
      timeZone: presentationTime.timeZone,
    }),
    continuationExpired:
      receiver === null &&
      action.status === "WAITING_FOR_NEXT" &&
      nextYieldStep(action, presentationTime.now)._tag === "Expired",
    continuationPaysOther:
      receiver !== null && action.status === "WAITING_FOR_NEXT",
    continuationUnavailable: item.yieldData === null && continuable,
    createdAt: formatDate(action.createdAt, locale, presentationTime.timeZone),
    direction: listItem.direction,
    network: item.yieldData?.token.network ?? item.walletScope.network,
    provider: item.yieldData?.provider
      ? {
          logo: item.yieldData.provider.logoURI ?? null,
          name: item.yieldData.provider.name,
        }
      : null,
    receiver,
    statusLabel,
    title: listItem.title,
    titleToken: listItem.token,
    amountTokenSymbol: listItem.amountTokenSymbol,
    amountText: listItem.amountText,
    transactions,
    transactionsSummary: summarizeTransactions(transactions),
    validators: item.validatorsData.map((validator) => ({
      logo: validator.logoURI ?? null,
      name: validator.name ?? formatAddress(validator.address),
    })),
  };
};

/** Fee text in the fee's token; zero or unknown fees are not shown. */
const formatBorrowFee = (
  amount: BigNumber | undefined,
  token: BorrowToken | null,
  locale: string
) => {
  if (!amount || amount.isZero()) return null;
  const formatted = formatTokenAmount(amount, locale, "up");
  return token ? `${formatted} ${token.symbol}` : formatted;
};

// Collateral fees are charged in the supplied collateral token.
const resolveCollateralFeeToken = ({
  actionData,
  market,
  token,
}: BorrowActivityItem): BorrowToken | null => {
  const collateralAddress = actionData.rawArguments?.collateralTokenAddress;
  if (market && collateralAddress) {
    return findBorrowMarketToken(market, collateralAddress);
  }
  return actionData.action === "supply" ? token : null;
};

const projectBorrowActivityDetails = ({
  item,
  locale,
  presentationTime,
}: {
  readonly item: BorrowActivityItem;
  readonly locale: string;
  readonly presentationTime: ActivityPresentationTime;
}): ActivityActionDetailsProjection => {
  const action = item.actionData;
  const metadata = action.metadata ?? null;
  const listItem = projectActivityActionListItem({
    action: item,
    locale,
    presentationTime,
  });
  const exactAmount = resolveBorrowActivityAmount(item);
  // The API returns the current step's transactions in order, without hashes.
  const transactions = action.transactions.map(
    (transaction): ActivityDetailsTransaction => {
      const status = projectTransactionStatus(transaction.status);
      return {
        _tag: "borrow",
        broadcastedAt: null,
        // The Borrow API reports no transaction errors.
        error: null,
        errorReason:
          status === "failed" ? getTransactionErrorReason(null) : null,
        explorerUrl: null,
        externalOutcome: null,
        externalRequest: null,
        hash: null,
        id: transaction.id,
        status,
        type: transaction.type,
      };
    }
  );

  return {
    amount: exactAmount
      ? `${listItem.amountSign}${formatTokenAmount(exactAmount, locale, "down")}`
      : null,
    // Borrow actions carry no USD value.
    amountFiat: null,
    borrow: {
      collateralFee: formatBorrowFee(
        metadata?.feeAmount,
        resolveCollateralFeeToken(item),
        locale
      ),
      healthFactor: formatFigureChange(
        formatHealthFactor,
        metadata?.predictedHealthFactor
          ? {
              after: metadata.predictedHealthFactor,
              before: metadata.currentHealthFactor,
            }
          : null,
        locale
      ),
      ltv: formatFigureChange(
        formatLtv,
        metadata
          ? { after: metadata.predictedLtv, before: metadata.currentLtv }
          : null,
        locale
      ),
      market: item.market ? getBorrowMarketPairLabel(item.market) : null,
      originationFee: formatBorrowFee(
        metadata?.originationFeeAmount,
        item.market?.loanToken ?? null,
        locale
      ),
    },
    canContinue: false,
    canceledAt: null,
    completedAt: null,
    continuationExpired: false,
    continuationPaysOther: false,
    continuationUnavailable: false,
    createdAt: formatDate(action.createdAt, locale, presentationTime.timeZone),
    direction: listItem.direction,
    network: item.network,
    provider: item.integration
      ? {
          logo: item.integration.metadata.logoURI ?? null,
          name: formatBorrowProviderName(item.integration.name),
        }
      : null,
    receiver: null,
    statusLabel: listItem.statusLabel,
    title: listItem.title,
    titleToken: listItem.token,
    amountTokenSymbol: listItem.amountTokenSymbol,
    amountText: listItem.amountText,
    transactions,
    transactionsSummary: summarizeTransactions(transactions),
    validators: [],
  };
};

export const projectActivityActionDetails = ({
  externalProgress = noExternalProgress,
  item,
  locale,
  presentationTime,
}: {
  /** The host's progress on the wallet's External Requests. */
  readonly externalProgress?: ExternalProgressById;
  readonly item: ActivityActionItem;
  readonly locale: string;
  readonly presentationTime: ActivityPresentationTime;
}): ActivityActionDetailsProjection =>
  item._tag === "yield"
    ? projectYieldActivityDetails({
        externalProgress,
        item,
        locale,
        presentationTime,
      })
    : projectBorrowActivityDetails({ item, locale, presentationTime });
