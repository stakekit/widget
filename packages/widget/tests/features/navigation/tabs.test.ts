import { assert, describe, it } from "@effect/vitest";

import {
  widgetSectionOf,
  detailsTabOf,
} from "../../../src/features/navigation/index.ts";

describe("detailsTabOf", () => {
  it("names the tab of each tab page and none elsewhere", () => {
    assert.strictEqual(detailsTabOf("Earn"), "earn");
    assert.strictEqual(detailsTabOf("Positions"), "positions");
    assert.strictEqual(detailsTabOf("Activity"), "activity");
    assert.isNull(detailsTabOf("EarnReview"));
    assert.isNull(detailsTabOf("ActivityAction"));
  });
});

describe("widgetSectionOf", () => {
  it.each([
    ["Earn", "earn"],
    ["EarnSteps", "earn"],
    ["BorrowReview", "borrow"],
    ["Positions", "manage"],
    ["PositionExitSteps", "manage"],
    ["BorrowPositionAction", "manage"],
    ["ActivityActionComplete", "activity"],
    ["ActivityBorrowAction", "activity"],
  ] as const)("puts %s under %s", (tag, tab) => {
    assert.strictEqual(widgetSectionOf(tag), tab);
  });
});
