import { Schema } from "effect";
import { Component } from "effect/ui";

export {
  completeMountAnimationStep,
  initialMountAnimation,
  isMountAnimationFinished,
} from "./model/mount-animation.ts";
export {
  isMountRevealSettled,
  makeMountRevealGate,
  observeMountRevealFrame,
} from "./model/reveal-gate.ts";

/**
 * What the mount animation's owner shares (spec §4, §7): whether it is done,
 * and whether the frame may start growing open (the reveal gate let it).
 */
export const MountAnimationShare = Schema.Struct({
  finished: Schema.Boolean,
  revealReady: Schema.Boolean,
});
export type MountAnimationShare = typeof MountAnimationShare.Type;

const MountAnimationStepSchema = Schema.Literals(["all", "earnPage", "layout"]);

/**
 * A step of the mount animation is done: the Layout's frame is open
 * (`layout`, or `all` when the first page is not Earn), or the Compact Earn
 * page has dropped in (`earnPage`).
 */
export const CompletedMountAnimationStep = Schema.TaggedStruct(
  "CompletedMountAnimationStep",
  { step: MountAnimationStepSchema }
);

/** The messages the owner receives from the Layout and the Earn page. */
const MountAnimationReceived = Schema.Union([CompletedMountAnimationStep]);

/** The shared key of the mount animation's owner, above the Layout. */
export const MountAnimationKey = Component.sharedKey({
  name: "MountAnimation",
  schema: MountAnimationShare,
  message: MountAnimationReceived,
  receives: ["CompletedMountAnimationStep"],
});

/** `$.send(MountAnimationKey, completedMountAnimationStep("layout"))`. */
export const completedMountAnimationStep = (
  step: typeof MountAnimationStepSchema.Type
) => CompletedMountAnimationStep.make({ step });
