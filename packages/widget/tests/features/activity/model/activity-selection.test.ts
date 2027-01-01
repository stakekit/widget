import { Cause, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { describe, expect, it } from "vitest";

import type {
  ActivityActionItem,
  ActivityTarget,
} from "../../../../src/features/activity/model/activity-action.ts";
import {
  type ActivityPageView,
  projectActivityPageView,
} from "../../../../src/features/activity/model/page-view.ts";
import {
  resolveActivityHighlight,
  resolveDefaultSelection,
} from "../../../../src/features/activity/model/selection.ts";
import { yieldApiActionFixture } from "../../../fixtures/index.ts";

type ActivityActionsResult = Parameters<
  typeof projectActivityPageView
>[0]["actionsResult"];

const feedItem = (id: string): ActivityActionItem => ({
  _tag: "yield",
  actionData: yieldApiActionFixture({ id }),
  validatorsData: [],
  walletScope: {} as never,
  yieldData: null,
});

// Only the tag and id take part in selection.
const borrowFeedItem = (id: string) =>
  ({ _tag: "borrow", actionData: { id } }) as unknown as ActivityActionItem;

const yieldTarget = (actionId: string) =>
  ({ _tag: "yield", actionId }) as ActivityTarget;
const borrowTarget = (actionId: string) =>
  ({ _tag: "borrow", actionId }) as ActivityTarget;

const readyView = (
  actions: Array<ActivityActionItem> = [feedItem("newest-action")]
): ActivityPageView => ({
  actions,
  borrowUnavailable: false,
  filterOptions: [],
  pagination: { status: "complete" },
  selectedFilter: "all",
  showingCount: actions.length,
  status: "ready",
  total: actions.length,
});

const feedPage = AsyncResult.success({
  done: false,
  items: [
    {
      actions: [feedItem("newest-action")],
      borrowUnavailable: false,
      hasNextPage: true,
      total: 2,
    },
  ],
}) as ActivityActionsResult;

const projectFeed = (actionsResult: ActivityActionsResult) =>
  projectActivityPageView({
    actionsResult,
    filterOptionsResult: AsyncResult.success([]),
    pendingActions: null,
    selectedFilter: "all",
    walletStatus: "connected",
  });

describe("Activity default selection", () => {
  it("waits while the feed has no rows yet", () => {
    expect(resolveDefaultSelection({ status: "loading" })).toBe("loading");
  });

  it("selects the first feed action", () => {
    expect(resolveDefaultSelection(readyView())).toEqual(
      yieldTarget("newest-action")
    );
  });

  it("selects a Borrow row as the default when it is first", () => {
    expect(
      resolveDefaultSelection(
        readyView([borrowFeedItem("borrow-action"), feedItem("older")])
      )
    ).toEqual(borrowTarget("borrow-action"));
  });

  it.each([
    ["revalidates", AsyncResult.waiting(feedPage)],
    [
      "fails to refresh",
      AsyncResult.failureWithPrevious(Cause.fail(undefined as never), {
        previous: Option.some(feedPage),
      }),
    ],
  ])("keeps the first feed action while the feed %s", (_, result) => {
    expect(resolveDefaultSelection(projectFeed(result))).toEqual(
      yieldTarget("newest-action")
    );
  });

  it("is unavailable when the feed is empty", () => {
    expect(resolveDefaultSelection({ status: "empty" })).toBe(null);
  });

  it("is unavailable when the chosen filter shows no action", () => {
    expect(resolveDefaultSelection(readyView([]))).toBe(null);
  });
});

describe("Activity highlight", () => {
  it("highlights the action a route names without waiting on the feed", () => {
    expect(
      resolveActivityHighlight({
        selected: borrowTarget("borrow-1"),
        selectsNewest: true,
        view: { status: "loading" },
      })
    ).toEqual(borrowTarget("borrow-1"));
  });

  it("hides the highlight while the default selection still loads", () => {
    expect(
      resolveActivityHighlight({
        selected: null,
        selectsNewest: true,
        view: { status: "loading" },
      })
    ).toBe(null);
    expect(
      resolveActivityHighlight({
        selected: null,
        selectsNewest: true,
        view: readyView(),
      })
    ).toEqual(yieldTarget("newest-action"));
  });

  it("highlights nothing where the list selects no action by default", () => {
    expect(
      resolveActivityHighlight({
        selected: null,
        selectsNewest: false,
        view: readyView(),
      })
    ).toBe(null);
  });
});
