import { page } from "vitest/browser";

import { mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

describe("Dashboard first frame", () => {
  it("paints split from the first frame and reports the mount animation once", async () => {
    await page.viewport(1280, 1000);
    // Whether the frame splits in every frame painted since it first drew:
    // an animation frame callback runs before that frame's paint.
    const painted: Array<boolean> = [];
    const sampling = { on: true };
    let completions = 0;
    const app = await mountWidget(
      { layout: "dashboard" },
      {
        listeners: {
          "yield-mount-animation-complete": () => {
            completions += 1;
          },
        },
        onInserted: (frame) => {
          const sample = () => {
            if (!sampling.on) return;
            const drawn = frame();
            if (drawn) painted.push(drawn.hasAttribute("data-sk-split"));
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        },
      }
    );

    await expect
      .element(app.getByRole("button", { name: "Connect wallet" }))
      .toBeEnabled();
    sampling.on = false;

    expect(painted.length).toBeGreaterThan(0);
    // Never one stacked (Compact-looking) frame before the split.
    expect(painted.filter((split) => !split)).toEqual([]);
    expect(completions).toBe(1);
  });
});
