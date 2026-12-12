import { Effect, Schema, Stream } from "effect";
import { Command, Component, Subscription, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import type { WalletScopeKey } from "../domain/wallet/wallet-scope.ts";
import {
  loadBorrowPage,
  loadBorrowPositionPage,
} from "../features/borrow/pages.ts";
import {
  loadCompactPositionsPage,
  loadDashboardManagePage,
} from "../features/portfolio/pages.ts";
import type { TransactionFlowTrail } from "../features/transaction-flow/views.ts";
import {
  ApproachedPage,
  PageIntent,
  PageIntentKey,
} from "../features/widget-shell/index.ts";
import type { Translator } from "../services/translation/widget-translation.ts";
import { ErrorState, Spinner, Stack } from "../ui/index.ts";
import {
  isYieldFlow,
  routeIdentities,
  yieldFlowKey,
} from "./route-identity.ts";
import type { DashboardRoute } from "./routes.ts";

// Only the module is shared. A page still mounts in its own place in the
// transition, under its original key, with the latest props and slots.
export const CompactPositionsPage = Component.lazy(
  "PositionsPage",
  loadCompactPositionsPage
);
export const DashboardManagePage = Component.lazy(
  "PositionsPage",
  loadDashboardManagePage
);
export const BorrowPage = Component.lazy("BorrowEntryPage", loadBorrowPage);
export const BorrowPositionPage = Component.lazy(
  "BorrowPositionPage",
  loadBorrowPositionPage
);
export const ActivityPage = Component.lazy("ActivityPage", () =>
  import("../features/activity/pages.ts").then((module) => module.ActivityPage)
);
export const ActivityActionPage = Component.lazy("ActivityActionPage", () =>
  import("../features/activity/pages.ts").then(
    (module) => module.ActivityActionPage
  )
);
export const DashboardActivityPage = Component.lazy(
  "DashboardActivityPage",
  () =>
    import("../features/activity/pages.ts").then(
      (module) => module.DashboardActivityPage
    )
);
export const CompactPositionDetailsPage = Component.lazy(
  "PositionDetailsPage",
  () =>
    import("../features/position-details/pages.ts").then(
      (module) => module.CompactPositionDetailsPage
    )
);
export const DashboardPositionDetailsPage = Component.lazy(
  "PositionDetailsPage",
  () =>
    import("../features/position-details/pages.ts").then(
      (module) => module.DashboardPositionDetailsPage
    )
);
export const YieldFlow = Component.lazy("YieldFlow", () =>
  import("../features/yield-transaction-flow/pages.ts").then(
    (module) => module.YieldFlow
  )
);

/** A Layout chooses placement, never the identity of a Flow Session. */
export const yieldFlowPage = <M>(
  h: Html.H<M>,
  pageOptions: LazyPageOptions<M>,
  route: DashboardRoute,
  owner: WalletScopeKey | null,
  pane?: { readonly trail: TransactionFlowTrail | null }
) => {
  if (!isYieldFlow(route)) return null;
  return YieldFlow(h, {
    ...pageOptions(
      yieldFlowKey(route),
      "transaction_steps.page_title.steps",
      "flow"
    ),
    props: {
      route,
      owner,
      trail: pane?.trail ?? null,
      placement: pane === undefined ? "page" : "pane",
    },
  });
};

export const TabIntent = {
  tab: Schema.Literals(["Positions", "Activity", "Borrow"]),
};

// Component.lazy coalesces concurrent calls. preload settles even on a failed
// import; the destination handles that failure, never the current page.
const preload = (page: Component.Lazy.Any) => Effect.promise(page.preload);

/** Preload the surface and its flow independently of transition keys. */
const preloadRoute = (
  layout: "Compact" | "Dashboard",
  tag: Exclude<DashboardRoute["_tag"], "Earn">
) => {
  const compact = layout === "Compact";
  const { surface, flow } = routeIdentities[tag];
  switch (surface) {
    case "earn":
      return preload(YieldFlow);
    case "positions":
      return preload(compact ? CompactPositionsPage : DashboardManagePage);
    case "activity":
      if (!compact) return preload(DashboardActivityPage);
      return preload(tag === "Activity" ? ActivityPage : ActivityActionPage);
    case "borrow":
      return preload(BorrowPage);
    case "market":
      return preload(BorrowPositionPage);
    case "position":
      if (flow === null) {
        return preload(
          compact ? CompactPositionDetailsPage : DashboardPositionDetailsPage
        );
      }
      if (compact) return preload(YieldFlow);
      // A direct link can need both the position and its flow.
      return Effect.all(
        [preload(DashboardPositionDetailsPage), preload(YieldFlow)],
        {
          concurrency: "unbounded",
          discard: true,
        }
      );
  }
};

const Layout = Schema.Literals(["Compact", "Dashboard"]);

export const PreloadPage = Command.make(
  "PreloadPage",
  {
    args: {
      page: Schema.Union([TabIntent.tab, PageIntent.page]),
      layout: Layout,
    },
  },
  ({ layout, page }) =>
    page === "YieldFlow" ? preload(YieldFlow) : preloadRoute(layout, page)
);

/** Links and actions inside a page reach the same loader as the Layout's tabs. */
export const PageIntents = Html.component({
  name: "PageIntents",
  props: Schema.Struct({ layout: Layout }),
  model: Schema.Null,
  message: ApproachedPage,
  shares: {
    key: PageIntentKey,
    schema: Schema.Null,
    value: () => null,
    receives: ["ApproachedPage"],
  },
}).make({
  init: () => null,
  update: ($, { page }) =>
    $.run(
      PreloadPage.make({ page, layout: $.props.layout }).pipe(Command.asNoop)
    ),
});

/** Import an accepted route while the previous page plays its exit. */
export const routeLoading = (
  layout: "Compact" | "Dashboard",
  tag: DashboardRoute["_tag"]
) =>
  tag !== "Earn" &&
  Subscription.make("route-page", tag, (target) =>
    Stream.fromEffect(preloadRoute(layout, target)).pipe(Stream.drain)
  );

// Retrying a flow in a position's slot must not remount the position itself.
export const PageSlot = Schema.Literals(["page", "flow"]);
export const PageRetries = Schema.Record(PageSlot, Schema.Boolean);

export const retryPage = (
  retries: typeof PageRetries.Type,
  slot: typeof PageSlot.Type
): typeof PageRetries.Type => ({ ...retries, [slot]: !retries[slot] });

export type LazyPageOptions<M> = (
  key: string,
  label:
    | "positions.loading"
    | "activity.loading"
    | "tabs.borrow"
    | "split_view.details"
    | "transaction_steps.page_title.steps",
  slot?: typeof PageSlot.Type
) => Readonly<{
  key: string;
  fallback: (result: Component.Lazy.Result) => View.Content<M>;
}>;

export const lazyPageOptions =
  <M>(
    h: Html.H<M>,
    { t }: Translator,
    retries: typeof PageRetries.Type,
    onRetry: (slot: typeof PageSlot.Type) => M
  ): LazyPageOptions<M> =>
  (key, label, slot = "page") => ({
    // A new child retries a failed import or a failed child. Never change the
    // key on a successful load or between Review, Steps and Complete.
    key: retries[slot] ? `${key}:retry` : key,
    fallback: (result: Component.Lazy.Result) =>
      result._tag === "Initial"
        ? Stack(h, { grow: true, align: "center", justify: "center" })
            .attr("aria-busy", "true")
            .children(Spinner(h, { label: t(label), tone: "muted" }))
        : ErrorState(h, {
            fill: true,
            title: t("shared.something_went_wrong"),
            body: t("shared.load_failed_description"),
            action: { label: t("shared.retry"), onPress: onRetry(slot) },
          }),
  });
