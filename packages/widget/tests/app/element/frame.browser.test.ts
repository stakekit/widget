import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { network } from "../../mocks/network.ts";
import { mountYieldWidget } from "../../support/mount-yield-widget.ts";

// The API answers, so the Widget Instance shows its Layout, whose frame
// reports the mount animation. The `chain-picker` slot belongs to the pages
// that place it (journey `zerion-chain-picker`).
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
  it("projects the footer slot below the frame", async () => {
    const footer = document.createElement("button");
    footer.textContent = "Get in touch";
    const widget = await mountYieldWidget(
      { apiKey: "key" },
      { slots: { footer } }
    );

    await expect.poll(() => widget.frame()).not.toBeNull();
    const frame = widget.frame();
    const footerSlot = widget.root.querySelector<HTMLSlotElement>(
      'slot[name="footer"]'
    );
    expect(footerSlot?.assignedElements()).toEqual([footer]);
    expect(frame?.contains(footerSlot ?? null)).toBe(false);
    expect(footer.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      frame?.getBoundingClientRect().bottom ?? Infinity
    );
  });

  it.each([
    { parent: "flex row", css: "display: flex; justify-content: center" },
    {
      parent: "flex column",
      css: "align-items: center; display: flex; flex-direction: column",
    },
    { parent: "grid", css: "display: grid; place-items: center" },
    { parent: "box sized to its content", css: "float: left" },
  ])(
    "takes its width in a centering or shrinking $parent, as far as it fits",
    async ({ css }) => {
      const container = document.createElement("div");
      container.style.cssText = `${css}; max-width: 700px`;
      document.body.append(container);
      const widget = await mountYieldWidget({ apiKey: "key" }, { container });
      const width = () => widget.frame()?.getBoundingClientRect().width;

      await expect.poll(width).toBe(400);
      container.style.maxWidth = "320px";
      await expect.poll(width).toBe(320);
    }
  );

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
