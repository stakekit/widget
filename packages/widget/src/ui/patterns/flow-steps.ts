import type { Html } from "effect/ui/html";

import { IconAvatar, TokenAvatar } from "../components/avatar.ts";
import { Card } from "../components/card.ts";
import { type DetailItem, DetailRows } from "../components/detail-list.ts";
import { Steps } from "../components/steps.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import type { TokenLogo } from "./token.ts";

/**
 * Where a transaction of a flow stands: waiting its turn, the current one,
 * waiting for the wallet's signature, being sent to the network, done,
 * failed, or cancelled by the user in the wallet.
 */
type FlowStepState =
  | "pending"
  | "active"
  | "signing"
  | "broadcasting"
  | "done"
  | "failed"
  | "cancelled";

/** One transaction of a flow. */
type FlowStep = Readonly<{
  /** Unique within the flow. */
  id: string;
  /** What the transaction does, such as "Approve" or "Stake". */
  label: string;
  state: FlowStepState;
  /** Shown under the state, such as how long it takes or what went wrong. */
  message?: string | undefined;
  /** The transaction on a block explorer, once it has one. */
  explorerUrl?: string | undefined;
  /**
   * The transaction's hash as the step shows it, such as shortened: shown
   * before the explorer link once the transaction is sent.
   */
  hash?: string | undefined;
}>;

const stepStatus = {
  pending: "idle",
  active: "active",
  signing: "signing",
  broadcasting: "active",
  done: "done",
  failed: "failed",
  cancelled: "cancelled",
} as const satisfies Record<FlowStepState, string>;

// Being sent fills a third of the way to the next step; confirming, two.
const stepStage: Partial<Record<FlowStepState, "submitting" | "confirming">> = {
  broadcasting: "submitting",
  active: "confirming",
};

/**
 * A flow's transactions as a `Steps` timeline under a summary of the action
 * they run: how many are done, each transaction's state under its label, and
 * its hash and explorer link once it is sent. The summary's avatar sits in
 * the timeline's marker column. Under the steps, a card asks to check the
 * wallet while it is given, and another lists the flow's details.
 */
export const FlowSteps = <M>(
  h: Html.H<M>,
  {
    steps,
    label,
    stateLabels,
    summary,
    progressLabel,
    explorerLink,
    signaturePrompt,
    details = [],
  }: Readonly<{
    steps: ReadonlyArray<FlowStep>;
    /** Names the list, such as "Transaction progress". */
    label: string;
    /** What each state is called, on the line under a step's label. */
    stateLabels: Readonly<Record<FlowStepState, string>>;
    /** The action the flow runs, above its steps. */
    summary?:
      | Readonly<{
          /** Such as "Stake 0.01 ETH". */
          title: string;
          /** Under the title, such as "via Lido". */
          detail?: string | undefined;
          token?: TokenLogo | undefined;
          /**
           * Who runs the action, such as the chosen validator (`square`):
           * its logo leads the detail line.
           */
          provider?: TokenLogo | undefined;
        }>
      | undefined;
    /**
     * How far the flow got, such as "1 of 2 confirmed": shown once the flow
     * runs more than one step.
     */
    progressLabel?:
      | ((progress: Readonly<{ confirmed: number; total: number }>) => string)
      | undefined;
    /** Names the explorer link and its new-tab icon. */
    explorerLink?: Readonly<{ label: string; newTabLabel: string }> | undefined;
    /**
     * Asks the user to check their wallet, in a card under the steps: given
     * while a step waits for its signature.
     */
    signaturePrompt?:
      | Readonly<{
          /** Such as "Check your wallet". */
          title: string;
          /** Such as "Approve the Stake transaction in MetaMask". */
          description: string;
          /** The wallet asked; unset or without a logo, a wallet icon shows. */
          wallet?:
            | Readonly<{ name: string; logo?: string | undefined }>
            | undefined;
        }>
      | undefined;
    /**
     * What the flow runs, as its Review showed it, in a card under the
     * steps: such as the amount, where it goes, and the estimated gas.
     */
    details?: ReadonlyArray<DetailItem<M>>;
  }>
) => {
  const confirmed = steps.filter((step) => step.state === "done").length;
  const walletLogo = signaturePrompt?.wallet?.logo;

  return Stack(h, { gap: 16 }).children(
    summary !== undefined &&
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        summary.token !== undefined &&
          TokenAvatar(h, {
            ...summary.token,
            key: "steps-token",
            size: "md",
            decorative: true,
          }),
        Stack(h, { gap: 2, grow: true }).children(
          Text(h, { weight: "semibold", breakAnywhere: true }).children(
            summary.title
          ),
          summary.detail !== undefined &&
            Stack(h, { direction: "row", align: "center", gap: 4 }).children(
              summary.provider !== undefined &&
                TokenAvatar(h, {
                  ...summary.provider,
                  key: "steps-provider",
                  size: "xs",
                  decorative: true,
                }),
              Text(h, { variant: "caption", tone: "muted" }).children(
                summary.detail
              )
            )
        )
      ),
    progressLabel !== undefined &&
      steps.length > 1 &&
      Text(h, { variant: "caption", tone: "muted", numeric: true }).children(
        progressLabel({ confirmed, total: steps.length })
      ),
    steps.length > 0 &&
      Steps(h, {
        label,
        statusLabels: {
          idle: stateLabels.pending,
          active: stateLabels.active,
          signing: stateLabels.signing,
          done: stateLabels.done,
          failed: stateLabels.failed,
          cancelled: stateLabels.cancelled,
        },
        steps: steps.map((step) => ({
          id: step.id,
          label: step.label,
          status: stepStatus[step.state],
          state: stateLabels[step.state],
          stage: stepStage[step.state],
          description: step.message,
          reference: step.hash,
          link:
            step.explorerUrl === undefined || explorerLink === undefined
              ? undefined
              : { href: step.explorerUrl, ...explorerLink },
        })),
      }),
    signaturePrompt !== undefined &&
      Card(h, { testId: "flow-steps-signature-prompt" }).children(
        Stack(h, { direction: "row", align: "center", gap: 12 }).children(
          walletLogo === undefined
            ? IconAvatar(h, { icon: "WalletIcon", size: "card" })
            : TokenAvatar(h, {
                key: "steps-wallet",
                src: walletLogo,
                name: signaturePrompt.wallet?.name ?? "",
                shape: "square",
                size: "card",
                decorative: true,
              }),
          Stack(h, { gap: 2, grow: true }).children(
            Text(h, { weight: "semibold" }).children(signaturePrompt.title),
            Text(h, {
              variant: "caption",
              tone: "muted",
              breakAnywhere: true,
            }).children(signaturePrompt.description)
          )
        )
      ),
    details.length > 0 &&
      Card(h, { testId: "flow-steps-details" }).children(
        DetailRows(h, { rows: details })
      )
  );
};
