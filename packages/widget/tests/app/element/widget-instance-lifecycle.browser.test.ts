/**
 * Widget Instance lifecycle, ported from the old package's
 * `tests/app/composition/widget-instance-lifecycle.dom.test.tsx`: `SKApp`
 * and `renderSKWidget` mounts become `<yield-widget>` elements, and a second
 * instance in one document is refused (ADR 0001).
 */
import { afterEach, describe, expect, it } from "vitest";

import {
  mountYieldWidget,
  settle,
  withoutMountAnimation,
} from "../../support/mount-yield-widget.ts";
import { leaveApiUnanswered } from "../../support/unanswered-api.ts";

leaveApiUnanswered();

const widgetRootOf = (element: Element) =>
  element.shadowRoot?.querySelector("[data-sk-root]") ?? null;

afterEach(() => {
  document.body.replaceChildren();
});

describe("Widget Instance lifecycle", () => {
  it("refuses a concurrent instance in the same document and keeps the first", async () => {
    const first = await mountYieldWidget({ apiKey: "first-api-key" });
    const second = await mountYieldWidget({ apiKey: "second-api-key" });

    expect(
      second.root.querySelector('[data-testid="widget-refused"]')
    ).not.toBeNull();
    expect(second.events.map(({ type }) => type)).toEqual(["yield-error"]);

    await second.unmount();
    expect(first.frame()).not.toBeNull();
    expect(
      first.root.querySelector('[data-testid="widget-refused"]')
    ).toBeNull();
  });

  it("mounts a fresh Widget Instance after a clean sequential remount", async () => {
    const first = await mountYieldWidget({ apiKey: "first-api-key" });
    const firstRoot = widgetRootOf(first.element);
    await first.unmount();

    const second = await mountYieldWidget({ apiKey: "second-api-key" });

    expect(withoutMountAnimation(second.events)).toEqual([]);
    expect(widgetRootOf(second.element)).not.toBeNull();
    expect(widgetRootOf(second.element)).not.toBe(firstRoot);
  });

  it("treats a synchronous move as the same Widget Instance", async () => {
    const widget = await mountYieldWidget({ apiKey: "api-key" });
    const root = widgetRootOf(widget.element);

    const section = document.body.appendChild(
      document.createElement("section")
    );
    section.append(widget.element);
    await settle();

    expect(widgetRootOf(widget.element)).toBe(root);
    expect(withoutMountAnimation(widget.events)).toEqual([]);
  });

  it("mounts one Widget Instance per document", async () => {
    const main = await mountYieldWidget({ apiKey: "main-api-key" });
    const frame = document.body.appendChild(document.createElement("iframe"));
    const other = frame.contentDocument;
    if (other === null) throw new Error("the iframe has no document");

    const secondary = await mountYieldWidget(
      { apiKey: "secondary-api-key" },
      { container: other.body }
    );

    expect(secondary.element.ownerDocument).toBe(other);
    expect(withoutMountAnimation(secondary.events)).toEqual([]);
    expect(main.frame()).not.toBeNull();
    // Created by this document, styled in the other one.
    const frameRadius = (widget: typeof main) => {
      const shown = widget.frame();
      return shown === null
        ? undefined
        : shown.ownerDocument.defaultView?.getComputedStyle(shown)
            .borderTopLeftRadius;
    };
    expect(frameRadius(secondary)).toBe("20px");
    expect(frameRadius(main)).toBe("20px");
  });

  it("refuses a widget moved into a document that has one", async () => {
    const moved = await mountYieldWidget({ apiKey: "moved-api-key" });
    const frame = document.body.appendChild(document.createElement("iframe"));
    const other = frame.contentDocument;
    if (other === null) throw new Error("the iframe has no document");
    const resident = await mountYieldWidget(
      { apiKey: "resident-api-key" },
      { container: other.body }
    );

    other.body.append(moved.element);
    await settle();

    expect(
      moved.root.querySelector('[data-testid="widget-refused"]')
    ).not.toBeNull();
    expect(withoutMountAnimation(moved.events).map(({ type }) => type)).toEqual(
      ["yield-error"]
    );
    expect(resident.frame()).not.toBeNull();
    // The document it left takes a new widget.
    const next = await mountYieldWidget({ apiKey: "next-api-key" });
    expect(withoutMountAnimation(next.events)).toEqual([]);
    expect(next.frame()).not.toBeNull();
  });

  it("starts a fresh Widget Instance in a document without one", async () => {
    const moved = await mountYieldWidget({ apiKey: "moved-api-key" });
    const root = widgetRootOf(moved.element);
    const frame = document.body.appendChild(document.createElement("iframe"));
    const other = frame.contentDocument;
    if (other === null) throw new Error("the iframe has no document");

    other.body.append(moved.element);
    await settle();

    expect(withoutMountAnimation(moved.events)).toEqual([]);
    expect(moved.frame()).not.toBeNull();
    expect(widgetRootOf(moved.element)).not.toBe(root);
    // It holds the new document now: a second widget there is refused.
    const second = await mountYieldWidget(
      { apiKey: "second-api-key" },
      { container: other.body }
    );
    expect(second.events.map(({ type }) => type)).toEqual(["yield-error"]);
  });

  it("applies a later update and the latest write before the first mount", async () => {
    const widget = await mountYieldWidget(
      { apiKey: "api-key", layout: "dashboard" },
      {
        setup: (element) => {
          element.layout = "compact";
          element.layout = "dashboard";
          element.hideNetworkLogo = false;
        },
      }
    );
    expect(widget.frame()?.dataset.layout).toBe("Dashboard");

    await widget.update({ layout: "compact" });

    expect(widget.frame()?.dataset.layout).toBe("Compact");
    expect(widget.element.hideNetworkLogo).toBe(false);
  });

  it("ignores writes to a removed element", async () => {
    const widget = await mountYieldWidget({ apiKey: "api-key" });
    await widget.unmount();

    await widget.update({ apiKey: "late-api-key", layout: "dashboard" });

    expect(widgetRootOf(widget.element)).toBeNull();
    expect(withoutMountAnimation(widget.events)).toEqual([]);
  });

  it("mounts an element connected in the task that removes the first", async () => {
    const first = await mountYieldWidget({ apiKey: "api-key" });

    const replacement = await mountYieldWidget(
      { apiKey: "replacement-api-key" },
      { setup: () => first.element.remove() }
    );

    expect(withoutMountAnimation(replacement.events)).toEqual([]);
    expect(replacement.frame()).not.toBeNull();
    expect(widgetRootOf(first.element)).toBeNull();
  });
});
