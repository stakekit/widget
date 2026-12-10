/**
 * When busy chrome (a spinner, dimming) may show over a wait: a wait shorter
 * than `showAfter` never shows it, and chrome that appears stays at least
 * `minVisible`, so a load settling just past the delay cannot blink. A new
 * wait key is a new wait: chrome hides at once and has to wait again.
 *
 * The owner keeps the claim in its Model, settles it whenever the wait
 * changes, and runs the timer `delayedBusyTimer` names, keyed by the wait,
 * so a burst of keys never adds up toward chrome.
 */
import { Duration, Schema } from "effect";

export const delayedBusyTiming = {
  showAfter: Duration.millis(500),
  minVisible: Duration.millis(200),
} as const;

/** The chrome's claim: the wait it shows for, while held for its minimum. */
export const DelayedBusy = Schema.NullOr(
  Schema.Struct({ key: Schema.String, holding: Schema.Boolean })
);
export type DelayedBusy = typeof DelayedBusy.Type;

/** What the owner waits on: whether it is busy, and on what. */
export type BusyWait = Readonly<{ busy: boolean; key: string }>;

/**
 * The claim after the wait changed: a replaced wait, or one that ended once
 * its chrome had its minimum, drops it, so a later wait earns it again.
 */
export const settleDelayedBusy = (
  state: DelayedBusy,
  wait: BusyWait
): DelayedBusy =>
  state !== null && (state.key !== wait.key || (!wait.busy && !state.holding))
    ? null
    : state;

/** The delay for the wait on `key` ran out: chrome shows, held, if it still waits. */
export const busyOutlivedDelay = (
  state: DelayedBusy,
  wait: BusyWait,
  key: string = wait.key
): DelayedBusy =>
  wait.busy && key === wait.key ? { key, holding: true } : state;

/** The chrome had its minimum: it goes once the wait ends. */
export const busyHeldLongEnough = (
  state: DelayedBusy,
  wait: BusyWait
): DelayedBusy =>
  settleDelayedBusy(state === null ? null : { ...state, holding: false }, wait);

export const delayedBusyShows = (state: DelayedBusy, wait: BusyWait) =>
  state !== null && state.key === wait.key;

/** The timer to run now, if any: the delay before chrome, or its minimum. */
export const delayedBusyTimer = (
  state: DelayedBusy,
  wait: BusyWait
): "show-after" | "min-visible" | null => {
  if (!delayedBusyShows(state, wait)) return wait.busy ? "show-after" : null;
  return state?.holding === true ? "min-visible" : null;
};
