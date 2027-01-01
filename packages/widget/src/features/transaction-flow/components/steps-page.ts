import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { TransactionHash } from "../../../domain/identity/identifiers.ts";
import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import type { TransactionPhaseProgress } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  Button,
  ExternalLink,
  Notice,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { LeaveConfirmationDialog } from "../../leave-confirmation/views.ts";
import {
  describeTransactionFailure,
  getTransactionStepState,
} from "../../transaction-steps/index.ts";
import {
  type TransactionStep,
  TransactionSteps,
  type TransactionStepsDetail,
  transactionStepsStatus,
  type TransactionStepsWallet,
} from "../../transaction-steps/views.ts";
import { PageContainer, PageCtaButton } from "../../widget-shell/views.ts";

/** One transaction of the Execution, as the flow's workflow reports it. */
export type TransactionFlowStepsRow = Readonly<{
  done: boolean;
  explorerUrl: string | null;
  /** The External Request the host holds for it, until it broadcasts. */
  external?: TransactionExecution["transactions"][number]["external"];
  hash: TransactionHash | null;
  id: string;
  phases: TransactionPhaseProgress;
  /** What the transaction does, such as "Approval", already translated. */
  type: string;
  /**
   * Where a step the flow runs itself stands, such as a preparation in the
   * browser; unset, its phases place it.
   */
  placed?: Pick<TransactionStep, "message" | "state"> | undefined;
}>;

/** The Leave Confirmation a Steps page asks with. */
type LeaveQuestion<M> = Readonly<{
  open: boolean;
  /** Leaving lets the Execution be continued from Activity. */
  resumable: boolean;
  /** The Confidential Token the action's tokens are already wrapped into. */
  wrappedToken?: string | null | undefined;
  onLeave: M;
  onStay: M;
}>;

/** A page of a flow, and what the flow's status region says while it shows. */
export type FlowPageView<M, R = never> = Readonly<{
  content: View.Content<M, R>;
  status: string;
}>;

/**
 * A flow's Steps page, worded the same in every flow: the transactions with
 * what failed on its step only, or under them when no step owns it, such as
 * preparing the ones to follow, a retry, and Cancel, or Leave once anything
 * was sent or the wallet was asked to. Leaving while the Execution is
 * leave-guarded asks first: the flow blocks the navigation and opens `leave`.
 * Its status is where the transactions stand.
 */
export const transactionFlowStepsPage = <M, R = never>(
  h: Html.H<M>,
  {
    translator,
    testId = "yield-steps",
    retryTestId,
    header,
    title,
    caption,
    notice,
    status,
    rows,
    numbered,
    execution: { failure: problem, retryable, sent, walletRequest },
    slowStepId,
    onRetry,
    onExit,
    summary,
    details,
    wallet,
    leave,
  }: Readonly<{
    translator: Translator;
    /** The page's `data-testid`. */
    testId?: string | undefined;
    /** The Retry button's `data-testid`. */
    retryTestId?: string | undefined;
    /** Above the heading, such as the flow's breadcrumb with its back button. */
    header?: View.Input<M, R>;
    /** The flow's heading. */
    title: string;
    /** Under the heading, such as where the action runs. */
    caption?: string | undefined;
    /** What the flow adds over the steps, such as a notice its host asks for. */
    notice?: View.Input<M, R>;
    /** Under the steps, such as what the flow prepares between them. */
    status?: View.Input<M, R>;
    rows: ReadonlyArray<TransactionFlowStepsRow>;
    /** Unnumbered steps show no index. */
    numbered: boolean;
    execution: Pick<
      TransactionExecution,
      "failure" | "retryable" | "sent" | "walletRequest"
    >;
    /** The step sent to the network for longer than usual; null for none. */
    slowStepId: string | null;
    /** Retries the failed step when the workflow allows it. */
    onRetry: M;
    /** Cancel, or Leave once anything was or may be sent. */
    onExit: M;
    summary?: Parameters<typeof TransactionSteps<M>>[1]["summary"];
    details: ReadonlyArray<TransactionStepsDetail<M>>;
    wallet: TransactionStepsWallet | null;
    leave: LeaveQuestion<M>;
  }>
): FlowPageView<M, R> => {
  const { t, language: locale } = translator;
  // One surface for what failed: its step, with the wallet's or API's own
  // words after the plain message.
  const failure = describeTransactionFailure(t, problem);
  const failureDetail =
    failure?.detail === null || failure === null
      ? ""
      : ` ${t("steps.failure.detail", { detail: failure.detail })}`;
  const stepFailure =
    failure === null
      ? null
      : {
          cancelled: failure.cancelled,
          message: `${failure.message}${failureDetail}`,
        };
  const steps = rows.map((row, index): TransactionStep => ({
    explorerUrl: row.explorerUrl,
    hash: row.hash,
    id: row.id,
    label: t("steps.tx_of", {
      count: numbered ? rows.length : 1,
      current: numbered ? index + 1 : undefined,
      type: row.type,
    }),
    type: row.type,
    ...(row.placed ??
      getTransactionStepState(t, {
        done: row.done,
        external: row.external ?? null,
        failure: stepFailure,
        locale,
        phases: row.phases,
        proposed: walletRequest === "proposed",
        slow: row.id === slowStepId,
      })),
  }));

  const onStep = steps.some(
    ({ state }) => state === "failed" || state === "cancelled"
  );
  const flowFailure = onStep ? undefined : stepFailure?.message;

  // A request the host holds: where to follow it, and whether leaving is safe.
  const external = rows.find((row) => row.external)?.external ?? null;
  const requestUrl = external?.progress?.url;
  const sentNote = (() => {
    if (external !== null) {
      return t(
        external.registered
          ? "steps.external.leave_note"
          : "steps.external.recording_note"
      );
    }
    return t(
      walletRequest === null ? "steps.sent_note" : "steps.open_request_note"
    );
  })();

  const content = PageContainer(h, { testId }).children(
    Stack(h, { gap: 16 }).children(
      header,
      caption === undefined
        ? Text(h, { variant: "title", as: "h1" }).children(title)
        : Stack(h, { gap: 4 }).children(
            Text(h, { variant: "title", as: "h1" }).children(title),
            Text(h, { as: "p", tone: "muted" }).children(caption)
          ),
      notice,
      steps.length > 0 &&
        TransactionSteps(h, {
          translator,
          steps,
          wallet,
          summary,
          details,
        }),
      // The flow's status region announces it.
      flowFailure !== undefined &&
        Notice(h, {
          tone: "danger",
          body: flowFailure,
          testId: "steps-failure",
        }),
      requestUrl &&
        Text(h, { as: "p", variant: "caption" }).children(
          ExternalLink(h, {
            href: requestUrl,
            label: t("steps.external.view_request"),
            newTabLabel: t("shared.opens_in_new_tab"),
          })
        ),
      status
    ),
    Stack(h, { gap: 12 }).children(
      retryable &&
        Button(h, {
          label: t("shared.retry"),
          variant: "primary",
          size: "cta",
          onPress: onRetry,
          testId: retryTestId,
        }),
      PageCtaButton(h, {
        cta:
          steps.length > 0
            ? {
                disabled: false,
                loading: false,
                label: sent ? t("steps.leave") : t("shared.cancel"),
                onPress: onExit,
                variant: "secondary",
              }
            : null,
        // Why there is no Cancel once a transaction is or may be sent.
        notice: sent
          ? Text(h, {
              as: "p",
              variant: "caption",
              tone: "muted",
              align: "center",
            }).children(sentNote)
          : undefined,
      })
    ),
    LeaveConfirmationDialog(h, {
      translator,
      ...leave,
      requestOpen: walletRequest !== null,
    })
  );
  return {
    content,
    status: flowFailure ?? transactionStepsStatus(translator, steps, wallet),
  };
};
