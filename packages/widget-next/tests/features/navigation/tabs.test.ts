import { assert, describe, it } from "@effect/vitest";

import { detailsTabOf } from "../../../src/features/navigation/index.ts";

describe("detailsTabOf", () => {
  it("names the tab of each tab page and none elsewhere", () => {
    assert.strictEqual(detailsTabOf("Earn"), "earn");
    assert.strictEqual(detailsTabOf("Positions"), "positions");
    assert.strictEqual(detailsTabOf("Activity"), "activity");
    assert.isNull(detailsTabOf("EarnReview"));
    assert.isNull(detailsTabOf("ActivityAction"));
  });
});
