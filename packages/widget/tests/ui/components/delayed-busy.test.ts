import { describe, expect, it } from "vitest";

import {
  busyHeldLongEnough,
  busyOutlivedDelay,
  type DelayedBusy,
  delayedBusyShows,
  delayedBusyTimer,
  settleDelayedBusy,
} from "../../../src/ui/components/delayed-busy.ts";

const wait = (key: string, busy = true) => ({ busy, key });

/** The claim once `wait`'s delay ran out. */
const shown = (key: string) => busyOutlivedDelay(null, wait(key));

describe("Delayed busy chrome", () => {
  it("stays hidden until the wait outlives the delay", () => {
    expect(delayedBusyShows(null, wait("90d"))).toBe(false);
    expect(delayedBusyTimer(null, wait("90d"))).toBe("show-after");

    expect(delayedBusyShows(shown("90d"), wait("90d"))).toBe(true);
  });

  it("shows nothing when the wait ends before the delay", () => {
    expect(delayedBusyTimer(null, wait("90d", false))).toBe(null);
    // A delay that ran out for a wait that ended claims nothing.
    expect(busyOutlivedDelay(null, wait("90d", false))).toBe(null);
  });

  it("keeps chrome for the minimum visible time once shown", () => {
    const settled = settleDelayedBusy(shown("90d"), wait("90d", false));
    expect(delayedBusyShows(settled, wait("90d", false))).toBe(true);
    expect(delayedBusyTimer(settled, wait("90d", false))).toBe("min-visible");

    const released = busyHeldLongEnough(settled, wait("90d", false));
    expect(delayedBusyShows(released, wait("90d", false))).toBe(false);
  });

  it("keeps chrome past its minimum while the wait goes on", () => {
    const released = busyHeldLongEnough(shown("90d"), wait("90d"));
    expect(delayedBusyShows(released, wait("90d"))).toBe(true);
    expect(delayedBusyTimer(released, wait("90d"))).toBe(null);
  });

  it("hides at once and waits again when the wait key changes", () => {
    const replaced = settleDelayedBusy(shown("90d"), wait("1y"));
    expect(delayedBusyShows(replaced, wait("1y"))).toBe(false);
    expect(delayedBusyTimer(replaced, wait("1y"))).toBe("show-after");
  });

  it("waits again when an earlier wait key is selected back", () => {
    const replaced = settleDelayedBusy(shown("90d"), wait("1y"));
    const back = settleDelayedBusy(replaced, wait("90d"));
    expect(delayedBusyShows(back, wait("90d"))).toBe(false);
    expect(delayedBusyTimer(back, wait("90d"))).toBe("show-after");
  });

  it("waits again when the same wait key runs a second time", () => {
    const ended = busyHeldLongEnough(
      settleDelayedBusy(shown("90d"), wait("90d", false)),
      wait("90d", false)
    );
    const again = settleDelayedBusy(ended, wait("90d"));
    expect(delayedBusyShows(again, wait("90d"))).toBe(false);
    expect(delayedBusyTimer(again, wait("90d"))).toBe("show-after");
  });

  it("ignores a delay that ran out for an earlier wait key", () => {
    const state: DelayedBusy = null;
    // The timer is keyed by the wait, but a stale one can still arrive.
    expect(busyOutlivedDelay(state, wait("1y"), "90d")).toBe(null);
  });

  it("drops a running hold when a new wait key arrives", () => {
    const holding = settleDelayedBusy(shown("90d"), wait("90d", false));
    const replaced = settleDelayedBusy(holding, wait("1y"));
    expect(delayedBusyShows(replaced, wait("1y"))).toBe(false);
    expect(delayedBusyTimer(replaced, wait("1y"))).toBe("show-after");
  });
});
