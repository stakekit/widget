import type { Html } from "effect/ui/html";

import { BorrowEntryPage } from "./borrow-page.ts";

/**
 * The Borrow route's page. The form's owner (`BorrowEntry`) sits in the
 * shell above the routes, so the form survives navigation like Earn's.
 */
export const BorrowPage = <M>(h: Html.H<M>) =>
  BorrowEntryPage(h, { key: "borrow-page" });
