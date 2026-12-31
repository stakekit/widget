/**
 * Definition order. Its own file, so the page starts with `<yield-widget>`
 * undefined.
 */
import { describe, expect, it, vi } from "vitest";

import { defineYieldWidget } from "../../../src/app/element/define.ts";
import { YieldWidgetElement } from "../../../src/app/element/yield-widget-element.ts";
import { settle } from "../../support/mount-yield-widget.ts";

describe("defineYieldWidget", () => {
  it("upgrades an element created and configured before the definition", async () => {
    expect(customElements.get("yield-widget")).toBeUndefined();
    const element = document.createElement("yield-widget");
    const events: Array<string> = [];
    element.addEventListener("yield-config-error", (event) =>
      events.push(event.type)
    );
    element.setAttribute("language", "fr");
    // Own properties of the element before its upgrade.
    element.config = { apiKey: "key", language: "fr", layout: "compact" };
    element.layout = "dashboard";
    document.body.append(element);
    expect(element.shadowRoot).toBeNull();

    defineYieldWidget();
    await settle();

    const root = element.shadowRoot;
    expect(root?.querySelector("[data-sk-root]")?.getAttribute("lang")).toBe(
      "fr"
    );
    expect(
      root?.querySelector<HTMLElement>("[part~=frame]")?.dataset.layout
    ).toBe("Dashboard");
    expect(Object.hasOwn(element, "config")).toBe(false);
    expect(Object.hasOwn(element, "layout")).toBe(false);
    expect(element.layout).toBe("dashboard");
    expect(events).toEqual([]);
  });

  it("keeps its own definition when defined again", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(defineYieldWidget()).toBe(YieldWidgetElement);
    expect(customElements.get("yield-widget")).toBe(YieldWidgetElement);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
