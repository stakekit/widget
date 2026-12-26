import { describe, expect, it } from "vitest";

import type {
  ActivityActionItem,
  YieldActivityItem,
} from "../../../../src/features/activity/model/activity-action.ts";
import {
  getActivityFeedFilter,
  isUncategorizedActivityAction,
  projectActivityFilterOptions,
} from "../../../../src/features/activity/model/filters.ts";
import {
  yieldApiActionFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const yieldItem = (
  yieldData: YieldActivityItem["yieldData"]
): ActivityActionItem => ({
  _tag: "yield",
  actionData: yieldApiActionFixture(),
  validatorsData: [],
  walletScope: {} as never,
  yieldData,
});

describe("Activity filter options", () => {
  it("adds Other with what the categories leave of All, so the counts add up", () => {
    expect(
      projectActivityFilterOptions({
        allCounts: { yield: 71, borrow: 0 },
        categoryCounts: [
          { counts: { yield: 61, borrow: 0 }, filter: "stake" },
          { counts: { yield: 7, borrow: 0 }, filter: "defi" },
          { counts: { yield: 0, borrow: 0 }, filter: "rwa" },
          { counts: { yield: 0, borrow: 0 }, filter: "borrow" },
        ],
      })
    ).toEqual([
      { count: 71, filter: "all" },
      { count: 61, filter: "stake" },
      { count: 7, filter: "defi" },
      { count: 3, filter: "other" },
    ]);
  });

  it("adds no Other when the categories count every action", () => {
    expect(
      projectActivityFilterOptions({
        allCounts: { yield: 3, borrow: 2 },
        categoryCounts: [
          { counts: { yield: 3, borrow: 0 }, filter: "stake" },
          { counts: { yield: 0, borrow: 2 }, filter: "borrow" },
        ],
      })
    ).toEqual([
      { count: 5, filter: "all" },
      { count: 3, filter: "stake" },
      { count: 2, filter: "borrow" },
    ]);
  });

  it("offers no chips with nothing to tell apart", () => {
    expect(
      projectActivityFilterOptions({
        allCounts: { yield: 3, borrow: 0 },
        categoryCounts: [{ counts: { yield: 0, borrow: 0 }, filter: "stake" }],
      })
    ).toEqual([]);
    expect(
      projectActivityFilterOptions({
        allCounts: { yield: 0, borrow: 0 },
        categoryCounts: [{ counts: { yield: 2, borrow: 0 }, filter: "stake" }],
      })
    ).toEqual([]);
  });

  it("keeps the chips whose Borrow count failed, without a number", () => {
    expect(
      projectActivityFilterOptions({
        allCounts: { yield: 4, borrow: null },
        categoryCounts: [
          { counts: { yield: 3, borrow: 0 }, filter: "stake" },
          // Counted while All's own Borrow count failed: Other stays right.
          { counts: { yield: 0, borrow: 2 }, filter: "borrow" },
        ],
      })
    ).toEqual([
      { count: null, filter: "all" },
      { count: 3, filter: "stake" },
      { count: 2, filter: "borrow" },
      { count: 1, filter: "other" },
    ]);
  });

  it("reads Other from the All feed", () => {
    expect(getActivityFeedFilter("other")).toBe("all");
    expect(getActivityFeedFilter("stake")).toBe("stake");
  });

  it("counts a Yield action in Other only when its yield has no category", () => {
    expect(isUncategorizedActivityAction(yieldItem(null))).toBe(true);
    expect(
      isUncategorizedActivityAction(yieldItem(yieldApiYieldFixture()))
    ).toBe(false);
    expect(
      isUncategorizedActivityAction({
        _tag: "borrow",
      } as ActivityActionItem)
    ).toBe(false);
  });
});
