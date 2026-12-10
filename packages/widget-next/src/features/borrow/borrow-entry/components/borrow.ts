import type { Html } from "effect/ui/html";

import type { BorrowFlowRoute } from "../../../borrow-transaction-flow/views.ts";
import { BorrowEntryPage } from "./borrow-page.ts";

/**
 * The Borrow route's page, which also draws the Borrow flow it starts
 * (`flow`, its route; null on the form's), so moving between the form and
 * the flow keeps one page. The form's owner (`BorrowEntry`) sits in the
 * shell above the routes, so the form survives navigation like Earn's. It
 * tells the Layout when the wallet's markets loaded (`onMarketsReady`).
 */
export const BorrowPage = <M>(
  h: Html.H<M>,
  {
    flow,
    onMarketsReady,
  }: Readonly<{ flow: BorrowFlowRoute | null; onMarketsReady?: M }>
) =>
  BorrowEntryPage(h, {
    key: "borrow-page",
    props: { flow },
    onEmit: { MarketsReady: () => onMarketsReady },
  });
