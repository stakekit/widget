export { PositionDraftOwner } from "./components/position-draft-owner.ts";

export const loadCompactPositionDetailsPage = () =>
  import("./components/compact/position-details-page.ts").then(
    (module) => module.CompactPositionDetailsPage
  );
export const loadDashboardPositionDetailsPage = () =>
  import("./components/dashboard/position-details-page.ts").then(
    (module) => module.DashboardPositionDetailsPage
  );
