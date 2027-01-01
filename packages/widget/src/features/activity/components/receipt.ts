import { Predicate } from "effect";
import { capitalize, toLowerCase } from "effect/String";
/**
 * An action's receipt: what happened and its amount, its facts, and the
 * transactions that ran it, under the shell's back button.
 */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { capitalizeFirstLetters } from "../../../shared/lib/formatters.ts";
import { formatTransactionHash } from "../../../shared/lib/general.ts";
import {
  Badge,
  Box,
  Button,
  CopyButton,
  DetailList,
  DetailRow,
  Disclosure,
  Divider,
  Icon,
  IconButton,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { networkLogo } from "../../widget-instance/index.ts";
import { formatTransactionTypeLabel } from "../../yield-transaction-flow/index.ts";
import type { ActivityActionDetailsProjection } from "../model/activity-action-details.ts";
import {
  ActivityAvatar,
  activityStatusLook,
  activityTitle,
  statusCallout,
} from "./action-row.ts";

type Transaction = ActivityActionDetailsProjection["transactions"][number];

const statusLabelKey = {
  cancelled: "steps.state.cancelled",
  confirmed: "activity.review.confirmed",
  failed: "steps.failed",
  in_progress: "activity.review.in_progress",
  not_submitted: "activity.review.not_submitted",
  skipped: "steps.skipped",
} as const satisfies Record<Transaction["status"], string>;

const statusIcon = <M>(h: Html.H<M>, status: Transaction["status"]) => {
  switch (status) {
    case "cancelled":
      return Icon(h, { name: "MinusIcon", size: "sm", tone: "muted" });
    case "confirmed":
      return Icon(h, { name: "CheckCircleIcon", size: "sm", tone: "success" });
    case "failed":
      return Icon(h, { name: "XIcon", size: "sm", tone: "danger" });
    case "skipped":
      return Icon(h, { name: "XIcon", size: "sm", tone: "muted" });
    case "in_progress":
    case "not_submitted":
      return Icon(h, { name: "HistoryIcon", size: "sm", tone: "muted" });
  }
};

const transactionsSummary = <M>(
  h: Html.H<M>,
  t: TFunction,
  summary: ActivityActionDetailsProjection["transactionsSummary"]
) => {
  switch (summary._tag) {
    case "allConfirmed":
      return Text(h, { tone: "muted" }).children(
        t("activity.review.transactions_all_confirmed", {
          count: summary.count,
        })
      );
    case "failed":
      return Text(h, { tone: "danger" }).children(
        t("activity.review.transactions_failed", { count: summary.count })
      );
    case "inProgress":
      return Text(h, { tone: "muted" }).children(
        t("activity.review.transactions_in_progress", { count: summary.count })
      );
    case "total":
      return Text(h, { tone: "muted", numeric: true }).children(
        String(summary.count)
      );
  }
};

/** What a receipt's reader does. */
export type ReceiptActions<M> = Readonly<{
  /** Opens a transaction on its block explorer. */
  onOpen: (url: string) => M;
  /** Shows or hides a transaction's raw error. */
  onErrorDetails: (id: string, open: boolean) => M;
  /** Opens the host's page for an External Request. */
  onOpenRequest: (url: string) => M;
}>;

/** What a transaction's line says of its status. */
const transactionStatusText = (t: TFunction, transaction: Transaction) => {
  const { externalOutcome, externalRequest } = transaction;
  if (externalRequest !== null) {
    return externalRequest.approved
      ? t("activity.external.awaiting_broadcast")
      : t("activity.external.awaiting_approval");
  }
  return externalOutcome === null
    ? t(statusLabelKey[transaction.status])
    : t(`activity.external.outcome.${toLowerCase(externalOutcome)}`);
};

/**
 * What the host shared of an External Request it holds: its approvals and
 * a link to its page.
 */
const externalRequestFacts = <M>(
  h: Html.H<M>,
  {
    actions,
    request,
    t,
  }: Readonly<{
    actions: ReceiptActions<M>;
    request: NonNullable<Transaction["externalRequest"]>;
    t: TFunction;
  }>
) =>
  (request.approvals !== null || request.url !== null) &&
  Stack(h, { direction: "row", align: "center", gap: 8, wrap: true })
    .attr("data-testid", "activity-details-external-request")
    .children(
      request.approvals !== null &&
        Text(h, { variant: "caption", tone: "muted", numeric: true }).children(
          t("activity.external.approvals", request.approvals)
        ),
      request.url !== null &&
        Button(h, {
          size: "sm",
          label: t("activity.external.open_request"),
          iconEnd: "ExternalLinkIcon",
          onPress: actions.onOpenRequest(request.url),
          testId: "activity-details-open-request",
        })
    );

/**
 * One transaction on one line: its status, its type over when it was sent,
 * then its short hash with copy and explorer buttons. Why it failed follows
 * in words on its own line, with the raw error the network or the wallet
 * reported under a disclosure.
 */
const transactionRow = <M>(
  h: Html.H<M>,
  {
    actions,
    errorOpen,
    position,
    t,
    transaction,
    typeContext,
  }: Readonly<{
    actions: ReceiptActions<M>;
    errorOpen: boolean;
    position: number;
    t: TFunction;
    transaction: Transaction;
    typeContext: "ETHENA_USDE" | undefined;
  }>
) => {
  const id = `activity-transaction-${transaction.id}`;
  const statusId = `${id}-status`;
  const detailsId = `${id}-details`;
  const errorId = `${id}-error`;
  const type = capitalize(
    toLowerCase(
      transaction._tag === "borrow"
        ? t(`borrow.execution_page.tx_type.${transaction.type}`)
        : formatTransactionTypeLabel(transaction.type, t, {
            context: typeContext,
          })
    )
  );
  const statusLabel = transactionStatusText(t, transaction);
  const sentAt =
    transaction.status === "confirmed" ? transaction.broadcastedAt : null;
  const { error, errorReason, explorerUrl, hash } = transaction;
  // A sent time leaves the status to the icon; otherwise the line says it.
  const describedBy = [
    sentAt === null ? null : statusId,
    detailsId,
    errorReason === null ? null : errorId,
  ]
    .filter(Predicate.isNotNull)
    .join(" ");

  return Stack(h, { direction: "row", align: "start", gap: 12 })
    .key(transaction.id)
    .attr("data-testid", "activity-details-transaction")
    .children(
      // On the type's line, whose line box is taller than the icon.
      Box(h, { paddingBlock: 2 })
        .attrs({ id: statusId, role: "img", "aria-label": statusLabel })
        .children(statusIcon(h, transaction.status)),
      Stack(h, { gap: 4, grow: true }).children(
        Stack(h, { direction: "row", align: "center", gap: 12 }).children(
          Stack(h, { gap: 2, grow: true }).children(
            Text(h, { truncate: true }).children(`${position}. ${type}`),
            Text(h, {
              variant: "caption",
              tone: transaction.status === "failed" ? "danger" : "muted",
              truncate: true,
            })
              .attr("id", detailsId)
              .children(sentAt ?? statusLabel)
          ),
          hash &&
            Stack(h, { direction: "row", align: "center", gap: 4 }).children(
              Text(h, {
                tone: "muted",
                numeric: true,
                truncate: true,
              }).children(formatTransactionHash(hash)),
              CopyButton(h, {
                key: `copy:${transaction.id}`,
                props: {
                  value: hash,
                  label: t("activity.copy_hash"),
                  copiedLabel: t("activity.copied"),
                },
              })
            ),
          explorerUrl &&
            IconButton(h, {
              icon: "ExternalLinkIcon",
              size: "xs",
              label: t("activity.review.view_transaction", { type }),
              onPress: actions.onOpen(explorerUrl),
            }).attr("aria-describedby", describedBy)
        ),
        transaction.externalRequest !== null &&
          externalRequestFacts(h, {
            actions,
            request: transaction.externalRequest,
            t,
          }),
        errorReason !== null &&
          Stack(h, { gap: 2 }).children(
            Text(h, {
              variant: "caption",
              tone: errorReason === "cancelled_in_wallet" ? "muted" : "danger",
            })
              .attr("id", errorId)
              .children(t(`activity.errors.${errorReason}`)),
            error !== null &&
              Disclosure(h, {
                key: `error:${transaction.id}`,
                title: t("activity.details.error_details"),
                testId: "activity-details-error-details",
                open: errorOpen,
                onOpenChange: (open) =>
                  actions.onErrorDetails(transaction.id, open),
                content: Text(h, {
                  variant: "caption",
                  tone: "muted",
                  breakAnywhere: true,
                }).children(error),
              })
          )
      )
    );
};

const borrowRows = <M>(
  h: Html.H<M>,
  t: TFunction,
  borrow: NonNullable<ActivityActionDetailsProjection["borrow"]>
) =>
  [
    { label: t("activity.details.market"), value: borrow.market },
    {
      label: t("activity.details.origination_fee"),
      value: borrow.originationFee,
    },
    {
      label: t("activity.details.collateral_fee"),
      value: borrow.collateralFee,
    },
    { label: t("activity.details.ltv"), value: borrow.ltv },
    { label: t("activity.details.health_factor"), value: borrow.healthFactor },
  ].flatMap(({ label, value }) =>
    value ? [DetailRow(h, { label, value }).key(label)] : []
  );

/**
 * An action's receipt: what happened and its amount, its facts, and the
 * transactions that ran it, then `children`, such as the continuation's
 * call to continue.
 */
export const Receipt = <M, R = never>(
  h: Html.H<M>,
  {
    actions,
    children,
    configuration,
    openErrors,
    placement = "page",
    t,
    typeContext,
    view,
  }: Readonly<{
    actions: ReceiptActions<M>;
    children?: View.Input<M, R>;
    configuration: WidgetConfig;
    /** The transactions whose raw error shows. */
    openErrors: ReadonlyArray<string>;
    /** A pane supplies its own card around the receipt and its actions. */
    placement?: "page" | "pane";
    t: TFunction;
    typeContext: "ETHENA_USDE" | undefined;
    view: ActivityActionDetailsProjection;
  }>
) => {
  const network = capitalizeFirstLetters(view.network.replaceAll("-", " "));
  const networkSrc = networkLogo(configuration, view.network);
  const [firstValidator, ...otherValidators] = view.validators;
  const status = statusCallout(t, view.statusLabel);
  const [onlyTransaction, ...otherTransactions] = view.transactions;
  const explorerUrl =
    otherTransactions.length === 0 ? onlyTransaction?.explorerUrl : null;
  // The USD value stands under a token amount; with no token it is the amount.
  const showsTokenAmount = Boolean(view.amount && view.amountTokenSymbol);

  const body = Stack(h, { gap: 20 }).children(
    Stack(h, { gap: 16 }).children(
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        ActivityAvatar(h, {
          key: "receipt",
          configuration,
          direction: view.direction,
          size: "lg",
          token: view.titleToken,
        }),
        Stack(h, { gap: 4, align: "start", grow: true }).children(
          Text(h, { variant: "title", as: "h2" }).children(
            activityTitle(t, view.title)
          ),
          status &&
            Badge(h, {
              label: status.text,
              tone: status.tone,
              icon: status.icon,
            })
        )
      ),
      view.amountText &&
        Stack(h, { gap: 4 }).children(
          Text(h, {
            variant: "display",
            as: "p",
            breakAnywhere: true,
          }).children(view.amountText),
          showsTokenAmount &&
            view.amountFiat &&
            Text(h, { tone: "muted", numeric: true }).children(view.amountFiat)
        )
    ),
    Divider(h),
    DetailList(h).children(
      view.statusLabel !== null &&
        DetailRow(h, {
          label: t("activity.details.status"),
          value: t(`activity.status.${view.statusLabel}`),
          tone: activityStatusLook[view.statusLabel].factTone,
        }),
      DetailRow(h, {
        label: t("activity.details.network"),
        value: network,
        logo: networkSrc ? { name: network, src: networkSrc } : undefined,
      }),
      view.provider &&
        DetailRow(h, {
          label: t("activity.details.provider"),
          value: view.provider.name,
          logo: {
            name: view.provider.name,
            src: view.provider.logo ?? undefined,
          },
        }),
      firstValidator &&
        DetailRow(h, {
          label: t("activity.details.validators", {
            count: view.validators.length,
          }),
          value: view.validators.map((validator) => validator.name).join(", "),
          // One logo stands for one validator; a list stays names only.
          logo:
            otherValidators.length === 0
              ? {
                  name: firstValidator.name,
                  shape: "square",
                  src: firstValidator.logo ?? undefined,
                }
              : undefined,
        }),
      // In full: the user checks where the action pays.
      view.receiver !== null &&
        DetailRow(h, {
          label: t("activity.details.receiver"),
          value: view.receiver,
          wrap: true,
          testId: "activity-details-receiver",
        }),
      DetailRow(h, {
        label: t("activity.details.created"),
        value: view.createdAt,
      }),
      view.completedAt &&
        DetailRow(h, {
          label: t("activity.details.completed"),
          value: view.completedAt,
        }),
      view.canceledAt &&
        DetailRow(h, {
          label: t("activity.details.canceled"),
          value: view.canceledAt,
        }),
      ...(view.borrow ? borrowRows(h, t, view.borrow) : [])
    ),
    view.transactions.length > 0 && Divider(h),
    view.transactions.length > 0 &&
      Stack(h, { gap: 12 }).children(
        Stack(h, {
          direction: "row",
          justify: "between",
          align: "center",
          gap: 16,
        }).children(
          Text(h, { weight: "medium" }).children(
            t("activity.review.transactions")
          ),
          transactionsSummary(h, t, view.transactionsSummary)
        ),
        ...view.transactions.map((transaction, index) =>
          transactionRow(h, {
            actions,
            errorOpen: openErrors.includes(transaction.id),
            position: index + 1,
            t,
            transaction,
            typeContext,
          })
        ),
        explorerUrl &&
          Button(h, {
            label: t("activity.details.view_on_explorer"),
            iconEnd: "ExternalLinkIcon",
            onPress: actions.onOpen(explorerUrl),
            testId: "activity-details-explorer",
          })
      ),
    children
  );
  return placement === "pane"
    ? body
    : Stack(h).attr("data-testid", "activity-details-receipt").children(body);
};
