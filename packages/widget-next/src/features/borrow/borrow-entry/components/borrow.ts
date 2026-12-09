import type { Html } from "effect/ui/html";

import { BorrowEntry } from "./borrow-entry.ts";
import { BorrowEntryPage } from "./borrow-page.ts";

/**
 * The Borrow route's page: the entry page under the owner of its form, so
 * the form lasts as long as the page.
 */
export const BorrowPage = <M>(h: Html.H<M>) =>
  BorrowEntry(h, {
    key: "borrow-entry",
    view: () => BorrowEntryPage(h, { key: "borrow-page" }),
  });
