import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { network } from "../../mocks/network.ts";
import { mountYieldWidget } from "../../support/mount-yield-widget.ts";

// The API answers, so the Widget Instance shows its Layout, whose frame
// holds the `chain-picker` slot and reports the mount animation.
beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("the Layout's frame", () => {
  it("projects the chain-picker slot inside the frame and the footer below it", async () => {
    const picker = document.createElement("select");
    const footer = document.createElement("button");
    footer.textContent = "Get in touch";
    const widget = await mountYieldWidget(
      { apiKey: "key" },
      { slots: { "chain-picker": picker, footer } }
    );

    await expect
      .poll(() => widget.root.querySelector('slot[name="chain-picker"]'))
      .not.toBeNull();
    const frame = widget.frame();
    const chainSlot = widget.root.querySelector<HTMLSlotElement>(
      'slot[name="chain-picker"]'
    );
    const footerSlot = widget.root.querySelector<HTMLSlotElement>(
      'slot[name="footer"]'
    );
    expect(chainSlot?.assignedElements()).toEqual([picker]);
    expect(frame?.contains(chainSlot ?? null)).toBe(true);
    expect(footerSlot?.assignedElements()).toEqual([footer]);
    expect(frame?.contains(footerSlot ?? null)).toBe(false);
    expect(footer.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      frame?.getBoundingClientRect().bottom ?? Infinity
    );
  });

  it("reports the mount animation once, when the frame is open", async () => {
    const widget = await mountYieldWidget({ apiKey: "key" });

    await expect
      .poll(
        () =>
          widget.events.filter(
            (event) => event.type === "yield-mount-animation-complete"
          ).length
      )
      .toBe(1);
    expect(widget.frame()).not.toBeNull();
  });
});
