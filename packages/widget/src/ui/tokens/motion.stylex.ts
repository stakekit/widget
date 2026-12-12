import * as stylex from "@stylexjs/stylex";

const REDUCED_MOTION = "@media (prefers-reduced-motion: reduce)";

/** Durations, the one easing and press feedback; none move under reduced motion. */
export const motion = stylex.defineVars({
  fast: { default: "120ms", [REDUCED_MOTION]: "0ms" },
  base: { default: "200ms", [REDUCED_MOTION]: "0ms" },
  slow: { default: "320ms", [REDUCED_MOTION]: "0ms" },
  // One turn of a loading spinner; 0ms stops it.
  spin: { default: "800ms", [REDUCED_MOTION]: "0ms" },
  // Waits are independent of whether motion is enabled.
  indicatorDelay: "200ms",
  pulseDelay: "600ms",
  // One breath of a loading skeleton; 0ms holds it still.
  pulse: { default: "1600ms", [REDUCED_MOTION]: "0ms" },
  // One breath of a signature's halo, slower than a skeleton's; 0ms holds it still.
  halo: { default: "2400ms", [REDUCED_MOTION]: "0ms" },
  // Starts a second halo half a breath in, so the ripples alternate.
  haloEcho: { default: "-1200ms", [REDUCED_MOTION]: "0ms" },
  // Content entering the Widget: on its first mount it waits for the frame
  // to open and drops in slowly; later it drops in briefly.
  entranceDelay: { default: "800ms", [REDUCED_MOTION]: "0ms" },
  entranceFirst: { default: "1000ms", [REDUCED_MOTION]: "0ms" },
  entranceLater: { default: "300ms", [REDUCED_MOTION]: "0ms" },
  // A completed action's success ring starts once its check has drawn:
  // `base` (the check's delay) plus `slow` (its draw).
  beatDelay: { default: "520ms", [REDUCED_MOTION]: "0ms" },
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  // Constant speed, for motion that loops, such as a spinner.
  linear: "linear",
  press: { default: "scale(0.98)", [REDUCED_MOTION]: "none" },
});

/** A region owns the delay for its shapes. Standalone values wait on their own. */
export const loadingVars = stylex.defineVars({
  skeletonDelay: motion.indicatorDelay,
});
export const loadingTiming = stylex.defineConsts({ immediate: "0ms" });

/**
 * How far content moves as it enters and how a page changes as it leaves:
 * a page rises into place and leaves blurred and shrinking; content that
 * enters the Widget drops in from further up on the first mount; a
 * completed action's mark grows in and its success ring beats out.
 */
export const motionTravel = stylex.defineConsts({
  pageRise: "translateY(-12px)",
  pageShrink: "scale(0.96)",
  pageBlur: "blur(8px)",
  entranceFirstRise: "translateY(-40px)",
  entranceLaterRise: "translateY(-10px)",
  // A completed action's mark grows in from here, and its success ring
  // beats out to there.
  markGrow: "scale(0.6)",
  beatOut: "scale(1.45)",
});
