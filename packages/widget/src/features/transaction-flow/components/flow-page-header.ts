import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { PageHeader } from "../../../ui/index.ts";

/** The tab a flow's breadcrumb starts from, by its tab's copy. */
export const TransactionFlowTrail = Schema.Literals([
  "tabs.activity",
  "tabs.borrow",
  "tabs.earn",
  "tabs.manage",
  "tabs.stake",
  "tabs.defi",
  "tabs.rwa",
]);
export type TransactionFlowTrail = typeof TransactionFlowTrail.Type;

const pageTitleKeys = {
  Review: "transaction_steps.page_title.review",
  Steps: "transaction_steps.page_title.steps",
  Complete: "transaction_steps.page_title.complete",
} as const;

/**
 * A flow page's back button and breadcrumb, where the page around the flow
 * gives it a trail: the tab it started from, then the page.
 */
export const TransactionFlowPageHeader = <M>(
  h: Html.H<M>,
  {
    trail,
    page,
    back,
    translator: { t },
  }: Readonly<{
    trail: TransactionFlowTrail;
    page: keyof typeof pageTitleKeys;
    back: M;
    translator: Translator;
  }>
) =>
  PageHeader(h, {
    parent: t(trail),
    title: t(pageTitleKeys[page]),
    back: {
      label: t("shared.back"),
      onPress: back,
      testId: "transaction-flow-back",
    },
  });
