export { ActivityFilter } from "./components/activity-filter.ts";
export { ExternalRequestsBanner } from "./components/external-requests-banner.ts";

export const loadActivityActionPage = () =>
  import("./components/action-page.ts").then(
    (module) => module.ActivityActionPage
  );
export const loadActivityPage = () =>
  import("./components/activity-page.ts").then((module) => module.ActivityPage);
export const loadDashboardActivityPage = () =>
  import("./components/dashboard/activity-page.ts").then(
    (module) => module.DashboardActivityPage
  );
