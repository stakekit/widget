/**
 * When busy chrome (a spinner, dimming) may show over a wait: a wait shorter
 * than `showAfter` never shows it, and chrome that appears stays at least
 * `minVisible`, so a load settling just past the delay cannot blink. A new
 * wait key is a new wait: chrome hides at once and has to wait again.
 *
 * A single headless owner per region runs the timer, never the individual
 * shapes, rows or requests that make up that region.
 */
import { Duration, Effect, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const timing = {
  load: { showAfter: Duration.millis(200), minVisible: Duration.millis(250) },
  refresh: {
    showAfter: Duration.millis(500),
    minVisible: Duration.millis(200),
  },
} as const;

/** The chrome's claim: the wait it shows for, while held for its minimum. */
export const DelayedBusy = Schema.NullOr(
  Schema.Struct({ key: Schema.String, holding: Schema.Boolean })
);
export type DelayedBusy = typeof DelayedBusy.Type;

/** What the owner waits on: whether it is busy, and on what. */
type BusyWait = Readonly<{ busy: boolean; key: string }>;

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

const Msg = UiSchema.TaggedEnum({
  ChangedWait: {},
  OutlivedDelay: { key: Schema.String },
  HeldLongEnough: { key: Schema.String },
});

const Events = UiSchema.TaggedEnum({
  HoldChanged: { key: Schema.String, holding: Schema.Boolean },
});

/** `key` in props identifies the wait, not the component hosting the data. */
export const BusyPresentation = Html.component({
  name: "BusyPresentation",
  props: Schema.Struct({
    key: Schema.String,
    busy: Schema.Boolean,
    mode: Schema.Literals(["load", "refresh"]),
  }),
  model: Schema.Struct({ claim: DelayedBusy, revealed: Schema.Boolean }),
  message: Msg,
  events: Events,
}).make({
  init: () => ({ claim: null, revealed: false }),
  onPropsChange: (props, previous) =>
    props.key !== previous.key || props.busy !== previous.busy
      ? Msg.ChangedWait()
      : undefined,
  update: {
    ChangedWait: ($) => {
      const claim = settleDelayedBusy($.model.claim, $.props);
      return $.evolve({
        claim,
        revealed:
          !$.props.busy &&
          delayedBusyShows($.model.claim, $.props) &&
          claim === null,
      });
    },
    OutlivedDelay: ($, { key }) => {
      const claim = busyOutlivedDelay($.model.claim, $.props, key);
      return claim === $.model.claim
        ? $.model
        : $.evolve({ claim }).emit(Events.HoldChanged({ key, holding: true }));
    },
    HeldLongEnough: ($, { key }) =>
      key === $.props.key
        ? $.evolve({
            claim: busyHeldLongEnough($.model.claim, $.props),
            revealed: !$.props.busy,
          }).emit(Events.HoldChanged({ key, holding: false }))
        : $.model,
  },
  subscriptions: ({ model, props }) => {
    const timer = delayedBusyTimer(model.claim, props);
    if (timer === null) return [];
    const { showAfter, minVisible } = timing[props.mode];
    return [
      Subscription.make(timer, props.key, (key) =>
        Stream.fromEffect(
          Effect.sleep(timer === "show-after" ? showAfter : minVisible).pipe(
            Effect.as(
              timer === "show-after"
                ? Msg.OutlivedDelay({ key })
                : Msg.HeldLongEnough({ key })
            )
          )
        )
      ),
    ];
  },
  parts: ({ props }, model) => ({
    shown: delayedBusyShows(model.claim, props),
    revealed: model.revealed,
  }),
});
