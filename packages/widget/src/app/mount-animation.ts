import { Duration, Effect, Schema, Stream } from "effect";
import { Subscription } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  CompletedMountAnimationStep,
  completeMountAnimationStep,
  initialMountAnimation,
  isMountAnimationFinished,
  isMountRevealSettled,
  makeMountRevealGate,
  MountAnimationKey,
  MountAnimationShare,
  observeMountRevealFrame,
} from "../features/mount-animation/index.ts";

/**
 * The reveal never starts earlier than this after the Widget mounts. The
 * mount's tail (chunk evaluation, wallet connectors) runs asynchronously and
 * is invisible to frame pacing until it runs, so a gate that only watched
 * frames would open in the quiet moment before it and be starved anyway.
 */
const revealFloor = Duration.millis(300);

/**
 * How much longer than the floor the reveal waits for the main thread. Past
 * it the reveal starts regardless, so a busy thread, a hidden tab where
 * frames never arrive, or a page without `requestAnimationFrame` never leaves
 * the Widget closed.
 */
const revealSettleLimit = Duration.millis(300);

/**
 * Resolves once the main thread serves frames at display pace again: fed by
 * `requestAnimationFrame`, the only signal of a frame actually served. The
 * decision itself is the pure gate; the finalizer cancels the pending frame.
 */
const awaitQuietFrames = Effect.callback<void>((resume) => {
  if (typeof requestAnimationFrame !== "function") return;
  const pending = { gate: makeMountRevealGate(), handle: 0 };
  const tick = (frameMillis: number) => {
    pending.gate = observeMountRevealFrame(pending.gate, frameMillis);
    if (isMountRevealSettled(pending.gate)) {
      resume(Effect.void);
      return;
    }
    pending.handle = requestAnimationFrame(tick);
  };
  pending.handle = requestAnimationFrame(tick);
  return Effect.sync(() => cancelAnimationFrame(pending.handle));
});

/**
 * Resolves when the frame may start growing open: after the floor, once the
 * main thread is quiet or the settle limit passed.
 */
export const mountRevealGate: Effect.Effect<void> = Effect.sleep(
  revealFloor
).pipe(
  Effect.andThen(Effect.race(awaitQuietFrames, Effect.sleep(revealSettleLimit)))
);

const RevealReady = Schema.TaggedStruct("RevealReady", {});

const MountAnimationMessage = Schema.Union([
  CompletedMountAnimationStep,
  RevealReady,
]);

const MountAnimationEvents = Schema.Union([
  /** Both steps are done; sent once per Widget Instance. */
  Schema.TaggedStruct("Completed", {}),
]);

const MountAnimationModel = Schema.Struct({
  earnPage: Schema.Boolean,
  layout: Schema.Boolean,
  revealReady: Schema.Boolean,
});

/**
 * The mount animation's owner (spec §4, §7), above the Layout: the Layout
 * and the Compact Earn page send it their finished steps
 * (`MountAnimationKey`), and it tells its parent once both are done, at
 * mount for a host whose variant starts finished. While the frame has to
 * open, it runs the reveal gate and shares when the frame may start.
 */
export const MountAnimation = Html.component({
  name: "MountAnimation",
  props: Schema.Struct({
    disableInitLayoutAnimation: Schema.Boolean,
    mountAnimationStartsFinished: Schema.Boolean,
  }),
  model: MountAnimationModel,
  message: MountAnimationMessage,
  events: MountAnimationEvents,
  shares: {
    key: MountAnimationKey,
    schema: MountAnimationShare,
    value: ({ model }) => ({
      finished: isMountAnimationFinished(model),
      revealReady: model.revealReady,
    }),
    receives: ["CompletedMountAnimationStep"],
  },
}).make({
  init: ($) => {
    const state = initialMountAnimation($.props);
    const started = $.set({ ...state, revealReady: state.layout });
    return isMountAnimationFinished(state)
      ? started.emit(MountAnimationEvents.members[0].make({}))
      : started;
  },
  update: ($, message) => {
    switch (message._tag) {
      case "RevealReady":
        return $.evolve({ revealReady: true });
      case "CompletedMountAnimationStep": {
        if (isMountAnimationFinished($.model)) return $.model;
        const next = completeMountAnimationStep($.model, message.step);
        const step = $.set({ ...$.model, ...next });
        return isMountAnimationFinished(next)
          ? step.emit(MountAnimationEvents.members[0].make({}))
          : step;
      }
    }
  },
  subscriptions: ({ model }) =>
    model.revealReady
      ? []
      : [
          Subscription.make(
            "mount-reveal-gate",
            Stream.fromEffect(mountRevealGate).pipe(
              Stream.map(() => RevealReady.make({}))
            )
          ),
        ],
});
