import type { Html } from "effect/ui/html";

import type { TransactionHash } from "../../../domain/identity/identifiers.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatTransactionHash } from "../../../shared/lib/general.ts";
import { FlowSteps } from "../../../ui/index.ts";

type FlowStepsOptions<M> = Parameters<typeof FlowSteps<M>>[1];
type FlowStep = FlowStepsOptions<never>["steps"][number];

/** One transaction of a flow, with where it is found once it was sent. */
export type TransactionStep = Omit<FlowStep, "explorerUrl" | "hash"> &
  Readonly<{
    explorerUrl: string | null;
    hash: TransactionHash | null;
    /** What the transaction does, such as "Approval": named in the wallet prompt. */
    type: string;
  }>;

/** The wallet asked for signatures: its name and logo, once known. */
export type TransactionStepsWallet = Readonly<{
  name: string;
  logo?: string | undefined;
}>;

/** One row of the details under the steps, such as the amount. */
export type TransactionStepsDetail<M> = NonNullable<
  FlowStepsOptions<M>["details"]
>[number];

/** The card asking to approve a `type` transaction in the wallet. */
const signaturePrompt = (
  { t }: Translator,
  type: string,
  wallet: TransactionStepsWallet | null
) => {
  const title = t("steps.check_wallet.title");
  return wallet === null
    ? {
        title,
        description: t("steps.check_wallet.description_unknown_wallet", {
          type,
        }),
      }
    : {
        title,
        description: t("steps.check_wallet.description", {
          type,
          wallet: wallet.name,
        }),
        wallet,
      };
};

const stateLabels = ({ t }: Translator) => ({
  active: t("steps.state.active"),
  broadcasting: t("steps.state.broadcasting"),
  cancelled: t("steps.state.cancelled"),
  done: t("steps.state.done"),
  failed: t("steps.state.failed"),
  pending: t("steps.state.pending"),
  signing: t("steps.state.signing"),
});

/**
 * What the steps say in one line, for assistive technology to hear as it
 * changes: the step under way, or the last one done, with its state and the
 * wallet's prompt or its message. Empty before the first step starts.
 */
export const transactionStepsStatus = (
  translator: Translator,
  steps: ReadonlyArray<TransactionStep>,
  wallet: TransactionStepsWallet | null
) => {
  const step =
    steps.find(({ state }) => state !== "done" && state !== "pending") ??
    steps.findLast(({ state }) => state === "done");
  if (step === undefined) return "";
  const prompt =
    step.state === "signing"
      ? signaturePrompt(translator, step.type, wallet)
      : undefined;
  return [
    step.label,
    stateLabels(translator)[step.state],
    prompt?.title,
    prompt?.description,
    step.message,
  ]
    .filter((part) => part !== undefined)
    .join(". ");
};

/**
 * A flow's transactions as its Steps page shows them: how many are
 * confirmed, each state by name, and the short hash of each transaction
 * sent to the network with a link to its block explorer, from the moment it
 * is broadcast. While a step waits for its signature, a card asks to approve
 * it in the wallet, named and shown once known.
 */
export const TransactionSteps = <M>(
  h: Html.H<M>,
  {
    translator,
    steps,
    wallet,
    summary,
    details,
  }: Readonly<{
    translator: Translator;
    steps: ReadonlyArray<TransactionStep>;
    wallet: TransactionStepsWallet | null;
    summary?: FlowStepsOptions<M>["summary"];
    details: ReadonlyArray<TransactionStepsDetail<M>>;
  }>
) => {
  const { t } = translator;
  const signing = steps.find((step) => step.state === "signing");
  return FlowSteps(h, {
    summary,
    details,
    signaturePrompt:
      signing === undefined
        ? undefined
        : signaturePrompt(translator, signing.type, wallet),
    label: t("steps.progress_label"),
    progressLabel: ({ confirmed, total }) =>
      t("steps.progress_count", { confirmed, total }),
    stateLabels: stateLabels(translator),
    explorerLink: {
      label: t("steps.view_transaction"),
      newTabLabel: t("shared.opens_in_new_tab"),
    },
    steps: steps.map(({ explorerUrl, hash, type: _type, ...step }) => ({
      ...step,
      explorerUrl: explorerUrl ?? undefined,
      hash: hash === null ? undefined : formatTransactionHash(hash),
    })),
  });
};
