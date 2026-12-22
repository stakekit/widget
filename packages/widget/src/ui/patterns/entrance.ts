import * as stylex from "@stylexjs/stylex";
import { Effect } from "effect";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import { sx } from "../sx.ts";
import { motion, motionTravel } from "../tokens/motion.stylex.ts";

/**
 * Resolves once the element's entrance has played or was cancelled: at once
 * when it has none, such as `still` or under reduced motion. The browser
 * cancels a CSS animation, rejecting `finished`, when the host hides the
 * element or moves it in the document.
 */
const EntranceSettled = Mount.make("EntranceSettled", {}, (node: Element) =>
  Effect.promise(() =>
    Promise.allSettled(
      node.getAnimations().map((animation) => animation.finished)
    )
  ).pipe(Effect.as(null))
);

type EntranceStage = keyof typeof stageStyles;

/**
 * Content that drops into place as it mounts: slowly after the frame opens on
 * the Widget's `first` mount, briefly on `later` ones, and at once when
 * `still` or under reduced motion (its durations are zero). CSS keyframes:
 * the stage is read on mount.
 * Returns the element's builder: the caller adds the content.
 */
export const Entrance = <M>(
  h: Html.H<M>,
  {
    stage,
    onEntered,
  }: Readonly<{
    stage: EntranceStage;
    /** Sent once the content is in place, also when it entered at once. */
    onEntered?: NoInfer<M> | undefined;
  }>
) => {
  const entrance = h.div.pipe(sx([styles.root, stageStyles[stage]]));
  return onEntered === undefined
    ? entrance
    : entrance.onMount(EntranceSettled().pipe(Mount.map(() => onEntered)));
};

const dropInFar = stylex.keyframes({
  from: { opacity: 0, transform: motionTravel.entranceFirstRise },
  to: { opacity: 1, transform: "none" },
});

const dropInNear = stylex.keyframes({
  from: { opacity: 0, transform: motionTravel.entranceLaterRise },
  to: { opacity: 1, transform: "none" },
});

const styles = stylex.create({
  root: { animationFillMode: "both", animationTimingFunction: motion.easing },
});

const stageStyles = stylex.create({
  // The Widget's first mount: waits for the frame to open, then drops in.
  first: {
    animationDelay: motion.entranceDelay,
    animationDuration: motion.entranceFirst,
    animationName: dropInFar,
  },
  // Every later mount, such as returning to the page.
  later: {
    animationDuration: motion.entranceLater,
    animationName: dropInNear,
  },
  still: { animationName: "none" },
});
