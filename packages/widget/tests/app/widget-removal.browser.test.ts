/**
 * A removed `<yield-widget>` leaves nothing of itself behind (issue 34): its
 * element, shadow root and widget root are collectable once the host drops
 * them, however often it mounts and removes one. Chromium only: forced
 * garbage collection goes through the DevTools Protocol.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { cdp } from "vitest/browser";

import { network } from "../mocks/network.ts";
import { mountYieldWidget } from "../support/mount-yield-widget.ts";

const cycles = 5;

// The API answers, so each Widget Instance starts its wallets and queries.
beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * Earn shows its token and an enabled "Connect wallet": the wallets have
 * started, as a host's widget has before anyone removes it.
 */
const earnReady = (root: ShadowRoot) =>
  (root.querySelector('[data-testid="select-token"]')?.textContent ?? "") !==
    "" &&
  [...root.querySelectorAll("button")].some(
    (button) =>
      button.textContent.trim() === "Connect wallet" &&
      !button.disabled &&
      button.getAttribute("aria-disabled") !== "true"
  );

// Wait for the DOM that the wallet and initial queries produce, not a one-second
// startup budget. Disconnect before collecting: even an assertion's saved
// callback would keep the Widget Instance under test alive.
const waitForEarn = async (root: ShadowRoot, signal: AbortSignal) => {
  if (earnReady(root)) return;
  const ready = Promise.withResolvers<void>();
  const observer = new MutationObserver(() => {
    if (earnReady(root)) ready.resolve();
  });
  const abort = () => ready.reject(signal.reason);
  signal.throwIfAborted();
  signal.addEventListener("abort", abort);
  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: ["disabled", "aria-disabled", "data-testid"],
  });
  try {
    await ready.promise;
  } finally {
    signal.removeEventListener("abort", abort);
    observer.disconnect();
  }
};

/** Mounts and removes one widget, keeping only weak references to it. */
const mountAndRemove = async (signal: AbortSignal) => {
  const widget = await mountYieldWidget({ apiKey: "api-key" });
  await waitForEarn(widget.root, signal);
  const root = widget.root.querySelector("[data-sk-root]");
  if (root === null) throw new Error("the widget rendered no root");
  const references = [
    new WeakRef(widget.element),
    new WeakRef(widget.root),
    new WeakRef(root),
  ];
  await widget.unmount();
  return references;
};

/**
 * Collects twice, each in its own task: a `WeakRef` keeps its target alive
 * until the task that created or read it ends.
 */
const collectGarbage = async () => {
  for (let pass = 0; pass < 2; pass += 1) {
    const { promise, resolve } = Promise.withResolvers<void>();
    // A macrotask, so the task that read the `WeakRef` has ended.
    setTimeout(resolve, 0);
    await promise;
    await cdp().send("HeapProfiler.collectGarbage");
  }
};

describe("widget removal", () => {
  it(`leaves no removed widget reachable after ${String(cycles)} mount/remove cycles`, async ({
    signal,
  }) => {
    const references: Array<WeakRef<object>> = [];
    for (let cycle = 0; cycle < cycles; cycle += 1) {
      references.push(...(await mountAndRemove(signal)));
    }

    await collectGarbage();

    expect(
      references.filter((reference) => reference.deref() !== undefined)
    ).toEqual([]);
  });
});
