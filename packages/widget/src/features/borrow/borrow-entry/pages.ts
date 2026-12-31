export { BorrowEntry } from "./components/borrow-entry.ts";

export const loadBorrowPage = () =>
  import("./components/borrow-page.ts").then(
    (module) => module.BorrowEntryPage
  );
