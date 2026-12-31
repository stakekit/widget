import { describe, expect, it, onTestFinished, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { guardScroll } from "../../../src/app/element/scroll-guard.ts";

/** A box 100px tall over `height` pixels of content, which scrolls down. */
const paneOf = (height: number) => {
  const pane = document.createElement("div");
  pane.style.cssText = "width: 200px; height: 100px; overflow-y: auto";
  const content = document.createElement("div");
  content.style.height = `${height}px`;
  pane.append(content);
  return pane;
};

/**
 * A host element holding `content`, then a slot, in the guarded container of
 * its open shadow root, on a page whose `document` listener cancels every
 * scroll it hears, as `react-remove-scroll` does for a host's Radix dialog.
 */
const setup = (...content: ReadonlyArray<Element>) => {
  const host = document.createElement("div");
  const container = document.createElement("div");
  guardScroll(container);
  container.append(...content, document.createElement("slot"));
  host.attachShadow({ mode: "open" }).append(container);
  document.body.append(host);
  const hostLock = vi.fn((event: Event) => event.preventDefault());
  const listening = new AbortController();
  for (const type of ["wheel", "touchmove"]) {
    document.addEventListener(type, hostLock, {
      passive: false,
      signal: listening.signal,
    });
  }
  onTestFinished(() => {
    listening.abort();
    host.remove();
  });
  return { host, hostLock };
};

const composed = { bubbles: true, cancelable: true, composed: true };

const wheel = (target: Element, move: WheelEventInit) =>
  target.dispatchEvent(new WheelEvent("wheel", { ...composed, ...move }));

/**
 * Touches `target` at 0, 0 and moves to `points`, a finger each. Plain
 * events: a desktop engine has no `TouchEvent` to construct.
 */
const drag = (
  target: Element,
  ...points: ReadonlyArray<readonly [x: number, y: number]>
) => {
  const touch = (type: string, at: typeof points) =>
    target.dispatchEvent(
      Object.assign(new Event(type, composed), {
        touches: at.map(([clientX, clientY]) => ({ clientX, clientY })),
      })
    );
  touch(
    "touchstart",
    points.map(() => [0, 0] as const)
  );
  touch("touchmove", points);
};

describe("the element's scroll guard", () => {
  it("scrolls a pane under the wheel though the host's lock cancels it", async () => {
    const pane = paneOf(400);
    setup(pane);

    await userEvent.wheel(pane, { delta: { y: 60 } });

    await expect.poll(() => pane.scrollTop).toBeGreaterThan(0);
  });

  it("keeps the gestures a pane scrolls by from the page, at its end too", () => {
    const pane = paneOf(400);
    const { hostLock } = setup(pane);

    wheel(pane, { deltaY: 60 });
    drag(pane, [4, -60]);
    pane.scrollTop = 300;
    wheel(pane, { deltaY: 60 });

    expect(hostLock).not.toHaveBeenCalled();
  });

  it("leaves the page a gesture over a pane that fits", () => {
    const pane = paneOf(50);
    const { hostLock } = setup(pane);

    wheel(pane, { deltaY: 60 });
    drag(pane, [4, -60]);

    expect(hostLock).toHaveBeenCalledTimes(2);
  });

  it("leaves the page a gesture across a pane that scrolls down", () => {
    const pane = paneOf(400);
    const { hostLock } = setup(pane);

    wheel(pane, { deltaX: 60, deltaY: 4 });
    drag(pane, [-60, 4]);

    expect(hostLock).toHaveBeenCalledTimes(2);
  });

  it("leaves the page a pinch over a pane", () => {
    const pane = paneOf(400);
    const { hostLock } = setup(pane);

    wheel(pane, { ctrlKey: true, deltaY: 60 });
    drag(pane, [0, -60], [0, 60]);

    expect(hostLock).toHaveBeenCalledTimes(2);
  });

  it("leaves the page a gesture over a pane the host slots in", () => {
    const { host, hostLock } = setup();
    const slotted = paneOf(400);
    host.append(slotted);

    wheel(slotted, { deltaY: 60 });

    expect(hostLock).toHaveBeenCalledOnce();
  });

  it("keeps a gesture over an open popup from the page behind it", () => {
    const popup = document.createElement("div");
    popup.popover = "manual";
    const { hostLock } = setup(popup);
    popup.showPopover();

    wheel(popup, { deltaY: 60 });
    drag(popup, [4, -60]);

    expect(hostLock).not.toHaveBeenCalled();
  });
});
