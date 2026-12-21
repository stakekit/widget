/**
 * An action's details (spec §4, §5): its receipt, read from the feed when
 * the feed holds it, else on its own. A Yield action that waits for its
 * next transaction continues from here: the Yield flow, bound to the page
 * under one key across the action's details, Steps and Complete, takes the
 * action as its intake and adds its call to continue under the receipt.
 * Bound, it keeps its Session when it takes over the page. In a pane the
 * receipt fills its Review slot so the whole stage can leave together.
 */
import { DateTime, Effect, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import {
  Command,
  Component,
  type Query,
  Route,
  Router,
  Subscription,
  UiSchema,
} from "effect/ui";
import { Html } from "effect/ui/html";

import {
  isContinuableYieldAction,
  isExternallyExecutedYieldAction,
  isExternalRequestPending,
} from "../../../domain/activity/action-capabilities.ts";
import { isEthenaUsdeStaking } from "../../../domain/earn/yield.ts";
import {
  type WalletScopeKey,
  WalletScopeKeySchema,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  ActivityAction,
  BorrowActivityAction,
} from "../../../queries/activity-history/activity-history.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import { ExternalNavigation } from "../../../services/navigation/external-navigation.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingRegion,
  Notice,
  Skeleton,
  Stack,
} from "../../../ui/index.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import { TransactionFlowTrail } from "../../transaction-flow/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageContainer } from "../../widget-shell/views.ts";
import type { ContinuationIntake } from "../../yield-transaction-flow/index.ts";
import { ReceiptPane, YieldFlow } from "../../yield-transaction-flow/views.ts";
import { projectActivityActionDetails } from "../model/activity-action-details.ts";
import {
  type ActivityActionItem,
  type ActivityHistoryEntry,
  ActivityTarget,
} from "../model/activity-action.ts";
import { noExternalProgress } from "../model/external-requests.ts";
import type { ActivityFilter } from "../model/filters.ts";
import { resolveActivityPageFilter } from "../model/page-view.ts";
import { ActivityFilterKey } from "./activity-filter-key.ts";
import { ReloadActivity } from "./activity-page.ts";
import {
  type EnrichmentResults,
  enrichedEntry,
  enrichmentQueries,
  type FeedQueryResults,
  type FeedResult,
  feedEntries,
  feedQueries,
  feedQuery,
  filterOptionsOf,
  type SourceReads,
} from "./activity-source.ts";
import {
  pendingExternalOf,
  pendingExternalQuery,
  type PendingExternalResult,
} from "./external-requests-source.ts";
import { Receipt } from "./receipt.ts";

/** Where an action with nothing to show leaves for. */
const ActivityListRoute = Route.union({ Activity: yieldRoutes.Activity });

/** Where a fresh Review of an action starts. */
const EarnRoute = Route.union({ Earn: yieldRoutes.Earn });

/** A Yield action's routes, which its continuation runs through. */
export const ContinuationRoute = Route.union({
  ActivityAction: yieldRoutes.ActivityAction,
  ActivityActionSteps: yieldRoutes.ActivityActionSteps,
  ActivityActionComplete: yieldRoutes.ActivityActionComplete,
});
export type ContinuationRoute = typeof ContinuationRoute.Type;

/** Opens a transaction on its block explorer, in a tab of its own. */
export class OpenExplorer extends Command.Service<OpenExplorer>()(
  "@stakekit/widget/features/activity/OpenExplorer",
  { args: { url: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ExternalNavigation,
      (navigation) =>
        ({ url }) =>
          navigation.openTab(url)
    )
  );
}

export const ActionPageMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  ToggledErrorDetails: { id: Schema.String, open: Schema.Boolean },
  PressedExplorer: { url: Schema.String },
  PressedRequestLink: { url: Schema.String },
  PressedStartAgain: {},
  PressedRetry: {},
  LostAction: {},
  Continued: {},
  ContinuesFromDefault: {},
});
const Msg = ActionPageMessage;

/** What Review an action's details are reported as, by its intent. */
const reviewPageByIntent = {
  enter: "Stake review",
  exit: "Unstake review",
  manage: "Pending action review",
} as const;

/** How often the presentation clock ticks: a wait to continue runs out. */
const clockInterval = "1 minute";

type ResultOf<Q> = AsyncResult.AsyncResult<Query.Success<Q>, Query.Error<Q>>;

type ActionQueries = FeedQueryResults &
  Readonly<{
    external: PendingExternalResult;
    yieldAction: ResultOf<typeof ActivityAction>;
    borrowAction: ResultOf<typeof BorrowActivityAction>;
  }>;

type ActionInput = SourceReads &
  Readonly<{
    props: Readonly<{ target: ActivityTarget; owner: WalletScopeKey | null }>;
    reads: Readonly<{ filter: ActivityFilter }>;
  }>;

type ListedQueries = Readonly<{
  feed: FeedResult;
  external: PendingExternalResult;
}>;

/**
 * Discovery follows the open receipt even while its feed refreshes. A ready
 * Solana step needs the detail read: only it checks the recent blockhash.
 */
const listedEntryOf = (
  target: ActivityTarget,
  queries: ListedQueries
): ActivityHistoryEntry | null => {
  const row =
    feedEntries(queries.feed).find(
      (entry) =>
        entry._tag === target._tag && entry.action.id === target.actionId
    ) ?? null;
  if (target._tag === "borrow" || row?._tag === "borrow") return row;
  const cached = row?.action;
  if (
    cached?.status === "SUCCESS" ||
    cached?.status === "FAILED" ||
    cached?.status === "CANCELED"
  )
    return row;
  const discovered = pendingExternalOf(queries.external)?.actions.find(
    ({ id }) => id === target.actionId
  );
  // A list response can also arrive after discovery. The request ID is
  // permanent, so a snapshot missing an already registered step is older.
  if (
    discovered &&
    cached?.transactions.some(
      (step) =>
        isExternalRequestPending(step) &&
        !discovered.transactions.some(
          (tx) => tx.id === step.id && tx.externalId === step.externalId
        )
    )
  )
    return row;
  const action = discovered ?? cached;
  if (!action) return null;
  if (
    action.status === "WAITING_FOR_NEXT" &&
    action.transactions.some((tx) => tx.network === "solana") &&
    isExternallyExecutedYieldAction(action) &&
    !action.transactions.some(isExternalRequestPending)
  )
    return null;
  return discovered === undefined ? row : { _tag: "yield", action: discovered };
};

/**
 * The listed action or its own detail. Null while it loads, or when the
 * wallet has no such action.
 */
const entryOf = (
  target: ActivityTarget,
  queries: ActionQueries
): ActivityHistoryEntry | null => {
  const row = listedEntryOf(target, queries);
  if (row !== null) return row;
  if (target._tag === "yield") {
    const action = Option.getOrNull(AsyncResult.value(queries.yieldAction));
    return action === null ? null : { _tag: "yield", action };
  }
  return Option.getOrNull(AsyncResult.value(queries.borrowAction));
};

/** The action as the page shows it, once the facts it needs settled. */
const itemOf = (
  target: ActivityTarget,
  owner: WalletScopeKey | null,
  queries: ActionQueries & EnrichmentResults
): ActivityActionItem | null => {
  const entry = entryOf(target, queries);
  return entry === null || owner === null
    ? null
    : enrichedEntry(entry, owner, queries);
};

/**
 * The action to continue: a Yield action of a listed yield that waits for
 * its next transaction, until its wait runs out; null for any other.
 */
const continuationOf = (
  item: ActivityActionItem | null,
  now: DateTime.Utc | null
): ContinuationIntake | null =>
  item?._tag === "yield" &&
  item.yieldData !== null &&
  now !== null &&
  isContinuableYieldAction(item.actionData, now)
    ? {
        action: item.actionData,
        yieldDto: item.yieldData,
        validators: item.validatorsData,
        owner: item.walletScope,
      }
    : null;

/** Read the action on its own when neither list can supply its receipt. */
const ownReadOwner = ({
  props,
  queries,
}: ActionInput & Readonly<{ queries: ListedQueries }>) =>
  props.owner === null || listedEntryOf(props.target, queries) !== null
    ? null
    : walletScopeOwnerArgs(props.owner);

/** Whether `route` is the continuation's own Steps or Complete. */
const runsContinuation = (route: ContinuationRoute | null) =>
  route?._tag === "ActivityActionSteps" ||
  route?._tag === "ActivityActionComplete";

export const ActivityActionPageNoDeps = Html.component({
  name: "ActivityActionPage",
  props: Schema.Struct({
    target: ActivityTarget,
    /** A Yield action's route; none for a Borrow action's. */
    route: Schema.NullOr(ContinuationRoute),
    /** The connected wallet's scope, whose action the page shows. */
    owner: Schema.NullOr(WalletScopeKeySchema),
    /** Where the continuation's pages lead back to, in a Layout that heads them. */
    trail: Schema.optional(Schema.NullOr(TransactionFlowTrail)),
    /**
     * Where the receipt sits: on the page, or in a pane of its own beside
     * the Activity list.
     */
    placement: Schema.optional(Schema.Literals(["page", "pane"])),
    /**
     * The Activity list selected the action by default, on the list's own
     * route: once it can continue, its details take their own route, where
     * the continuation runs.
     */
    selectedByDefault: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    /** The presentation clock; null until it first ticked. */
    now: Schema.NullOr(Schema.DateTimeUtc),
    /**
     * The action was continued from here: its flow stays bound, as its
     * Steps and Complete come back through these details.
     */
    continued: Schema.Boolean,
    /** The transactions whose raw error shows. */
    openErrors: Schema.Array(Schema.String),
  }),
  message: ActionPageMessage,
  reads: {
    wallet: WalletKey,
    instance: WidgetInstanceKey,
    filter: ActivityFilterKey,
  },
  queries: {
    ...feedQueries,
    external: pendingExternalQuery(({ props }: ActionInput) => props.owner),
    // The feed Activity shows, from the cache when the page opened from it.
    feed: feedQuery(
      (
        input: ActionInput &
          Readonly<{
            queries: Pick<FeedQueryResults, "allCount" | "categoryCounts">;
          }>
      ) =>
        resolveActivityPageFilter({
          filterOptionsResult: filterOptionsOf(input.queries),
          selectedFilter: input.reads.filter,
        })
    ),
    yieldAction: {
      query: ActivityAction,
      dropPrevious: true,
      args: (input: ActionInput & Readonly<{ queries: ListedQueries }>) => {
        const owner = ownReadOwner(input);
        const { target } = input.props;
        return owner === null || target._tag !== "yield"
          ? undefined
          : { owner, actionId: target.actionId };
      },
      // An explicit action the wallet doesn't hold leaves for Activity.
      onChange: (result: ResultOf<typeof ActivityAction>) =>
        AsyncResult.isSuccess(result) && result.value === null
          ? Msg.LostAction()
          : undefined,
    },
    borrowAction: {
      query: BorrowActivityAction,
      dropPrevious: true,
      args: (input: ActionInput & Readonly<{ queries: ListedQueries }>) => {
        const owner = ownReadOwner(input);
        const { target } = input.props;
        return owner === null || target._tag !== "borrow"
          ? undefined
          : { owner, actionId: target.actionId };
      },
      onChange: (result: ResultOf<typeof BorrowActivityAction>) =>
        AsyncResult.isSuccess(result) && result.value === null
          ? Msg.LostAction()
          : undefined,
    },
    ...enrichmentQueries(
      ({
        props,
        queries,
      }: Readonly<{
        props: Readonly<{ target: ActivityTarget }>;
        queries: ActionQueries;
      }>) => {
        const entry = entryOf(props.target, queries);
        return entry === null ? [] : [entry];
      }
    ),
  },
  // The continuation, bound while the action can continue or has: its
  // Session lives across the details, Steps and Complete it is placed on.
  children: ({ model, props, queries }) => {
    const { route } = props;
    const continuation = continuationOf(
      itemOf(props.target, props.owner, queries),
      model.now
    );
    return {
      flow:
        route !== null &&
        (continuation !== null || model.continued || runsContinuation(route)) &&
        Component.child(YieldFlow, {
          key: "continuation",
          props: {
            route,
            owner: props.owner,
            continuation,
            trail: props.trail ?? null,
            placement: props.placement,
          },
        }),
    };
  },
}).make({
  init: ($) => ({
    now: null,
    continued: $.props.route?._tag === "ActivityActionSteps",
    openErrors: [],
  }),
  onPropsChange: (props, previous) =>
    props.route?._tag === "ActivityActionSteps" &&
    previous.route?._tag !== "ActivityActionSteps"
      ? Msg.Continued()
      : undefined,
  update: {
    Ticked: ($, { now }) => $.evolve({ now }),
    ToggledErrorDetails: ($, { id, open }) =>
      $.evolve({
        openErrors: open
          ? [...$.model.openErrors.filter((shown) => shown !== id), id]
          : $.model.openErrors.filter((shown) => shown !== id),
      }),
    PressedExplorer: ($, { url }) =>
      $.run(OpenExplorer.make({ url }).pipe(Command.asNoop)).run(
        trackEvent("View transaction clicked")
      ),
    PressedRequestLink: ($, { url }) =>
      $.run(OpenExplorer.make({ url }).pipe(Command.asNoop)),
    PressedStartAgain: ($) =>
      $.run(Router.push(EarnRoute, EarnRoute.Earn()).pipe(Command.asNoop)),
    PressedRetry: ($) =>
      $.props.owner === null
        ? $.model
        : $.run(
            ReloadActivity.make({
              owner: walletScopeOwnerArgs($.props.owner),
            }).pipe(Command.asNoop)
          ),
    LostAction: ($) =>
      $.run(
        Router.replace(ActivityListRoute, ActivityListRoute.Activity()).pipe(
          Command.asNoop
        )
      ),
    Continued: ($) => $.evolve({ continued: true }),
    ContinuesFromDefault: ($) => {
      const { target } = $.props;
      return target._tag === "yield"
        ? $.run(
            Router.replace(
              ContinuationRoute,
              ContinuationRoute.ActivityAction({
                params: { actionId: target.actionId },
              })
            ).pipe(Command.asNoop)
          )
        : $.model;
    },
  },
  subscriptions: ({ model, props, queries }) => {
    const entry = entryOf(props.target, queries);
    const selectedByDefault = props.selectedByDefault === true;
    return [
      Subscription.make("clock", clockInterval, (interval) =>
        Stream.fromEffectSchedule(DateTime.now, Schedule.spaced(interval)).pipe(
          Stream.map((now) => Msg.Ticked({ now }))
        )
      ),
      // A Yield action's details are its continuation's Review; Borrow
      // receipts are no Review, so they report no page view.
      (props.route?._tag === "ActivityAction" || selectedByDefault) &&
        entry?._tag === "yield" &&
        trackPage(reviewPageByIntent[entry.action.intent]),
      selectedByDefault &&
        continuationOf(
          itemOf(props.target, props.owner, queries),
          model.now
        ) !== null &&
        Subscription.make("continue", props.target.actionId, () =>
          Stream.make(Msg.ContinuesFromDefault())
        ),
    ];
  },
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t, language: locale } = translator;
    const { route, target, owner } = h.props;

    // In a pane the flow draws the entire Review, so the receipt and its
    // call to continue leave together while the Session advances to Steps.
    const pane = h.props.placement === "pane";
    if (!pane && runsContinuation(route)) {
      return h.children.flow() ?? PageContainer(h);
    }

    const entry = entryOf(target, h.queries);
    const item = itemOf(target, owner, h.queries);
    const receipt = () => {
      if (item === null || model.now === null) return null;
      const view = projectActivityActionDetails({
        externalProgress:
          pendingExternalOf(h.queries.external)?.progress ?? noExternalProgress,
        item,
        locale,
        presentationTime: {
          now: model.now,
          timeZone: DateTime.zoneMakeLocal(),
        },
      });
      return Receipt(h, {
        actions: {
          onOpen: (url) => Msg.PressedExplorer({ url }),
          onErrorDetails: (id, open) => Msg.ToggledErrorDetails({ id, open }),
          onOpenRequest: (url) => Msg.PressedRequestLink({ url }),
        },
        configuration,
        openErrors: model.openErrors,
        placement: h.props.placement ?? "page",
        t,
        typeContext:
          item._tag === "yield" && isEthenaUsdeStaking(item.actionData.yieldId)
            ? "ETHENA_USDE"
            : undefined,
        view,
        children:
          (!pane || view.continuationUnavailable || view.continuationExpired) &&
          Stack(h, { gap: 12 }).children(
            view.continuationUnavailable &&
              Notice(h, {
                tone: "neutral",
                body: t("activity.details.continuation_unavailable"),
              }),
            view.continuationExpired &&
              Notice(h, {
                tone: "warning",
                testId: "activity-details-continuation-expired",
                title: t("activity.details.continuation_expired_title"),
                body: t("activity.details.continuation_expired"),
                actions: [
                  Button(h, {
                    size: "sm",
                    label: t("activity.details.start_again"),
                    onPress: Msg.PressedStartAgain(),
                  }),
                ],
              }),
            !pane && route?._tag === "ActivityAction" && h.children.flow()
          ),
      });
    };
    const failed =
      target._tag === "yield"
        ? AsyncResult.isFailure(h.queries.yieldAction)
        : AsyncResult.isFailure(h.queries.borrowAction);
    // One region per wallet and action, kept from its loading to its
    // receipt. Without a wallet, or once the action failed to load, the page
    // says so at once, past the region and its pacing.
    const region =
      owner === null || (entry === null && failed)
        ? null
        : LoadingRegion(h, {
            key: `activity-details:${owner.network}:${owner.address}:${target._tag}:${target.actionId}`,
            loading: item === null || model.now === null,
            placeholder: () =>
              Stack(h, { gap: 12 })
                .attr("aria-busy", "true")
                .children(
                  Skeleton(h, { shape: "rect", height: "lg" }).key("1"),
                  Skeleton(h, { shape: "rect", height: "lg" }).key("2"),
                  Skeleton(h, { shape: "rect", height: "lg" }).key("3")
                ),
            content: receipt,
          });
    const content =
      region ??
      (owner === null
        ? EmptyState(h, {
            fill: true,
            testId: "activity-details-unavailable",
            icon: "InfoIcon",
            title: t("activity.details.unavailable_title"),
            body: t("activity.details.unavailable_description"),
          })
        : ErrorState(h, {
            fill: true,
            title: t("shared.something_went_wrong"),
            body: t("shared.load_failed_description"),
            action: { label: t("shared.retry"), onPress: Msg.PressedRetry() },
          }));
    if (pane) {
      const flow = h.children.flow({ slots: { receipt: content } });
      if (flow !== null) return flow;
      // The pane's card holds the region from its loading on, so the
      // receipt replaces its placeholder in place.
      if (region !== null) return ReceiptPane(h, { receipt: content });
    }
    return PageContainer(h, { testId: "activity-details" }).children(content);
  },
});

/** An action's details, with the Commands they run. */
export const ActivityActionPage = Component.provide(ActivityActionPageNoDeps, [
  OpenExplorer.layer,
  ReloadActivity.layer,
]);
