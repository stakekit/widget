export { BorrowPositionEntry } from "./components/position-entry.ts";

export const loadBorrowPositionPage = () =>
  import("./components/position-page.ts").then(
    (module) => module.BorrowPositionPage
  );
