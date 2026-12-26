export { PendingActionsCount } from "./components/pending-actions-count.ts";

// The tab count belongs to the shell; reading it must not load the list.
export const loadCompactPositionsPage = () =>
  import("./components/compact/positions-page.ts").then(
    (module) => module.CompactPositionsPage
  );
export const loadDashboardManagePage = () =>
  import("./components/dashboard/manage-page.ts").then(
    (module) => module.DashboardManagePage
  );
