/**
 * The motion tokens (`motion.stylex.ts`) for motion driven from script, in
 * milliseconds and as an easing function. A browser test holds the easing to
 * the `motion.easing` token. Parts that animate from script read reduced
 * motion from `DisplayPreferences` and then skip the animation.
 */

/** The `motion.easing` token's cubic-bezier control points. */
export const motionEasingPoints = [0.2, 0, 0, 1] as const;

/** How long an animated number takes to reach a new value, in ms. */
export const countDuration = 800;

/**
 * The CSS `cubic-bezier(x1, y1, x2, y2)` timing function: the eased progress
 * at a linear progress from 0 to 1. Solves the curve's x for its parameter
 * by Newton's method, falling back to bisection where the slope is flat.
 */
export const cubicBezier = (x1: number, y1: number, x2: number, y2: number) => {
  // Each coordinate of the curve is a cubic in its parameter t, from
  // (0, 0) to (1, 1): 3(1-t)²t·p1 + 3(1-t)t²·p2 + t³.
  const at = (p1: number, p2: number, t: number) =>
    ((1 - 3 * p2 + 3 * p1) * t + (3 * p2 - 6 * p1)) * t * t + 3 * p1 * t;
  const slope = (p1: number, p2: number, t: number) =>
    3 * (1 - 3 * p2 + 3 * p1) * t * t + 2 * (3 * p2 - 6 * p1) * t + 3 * p1;
  const parameterOf = (x: number) => {
    let t = x;
    for (let step = 0; step < 8; step++) {
      const error = at(x1, x2, t) - x;
      if (Math.abs(error) < 1e-7) return t;
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t -= error / d;
    }
    let low = 0;
    let high = 1;
    t = x;
    while (high - low > 1e-7) {
      if (at(x1, x2, t) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return t;
  };
  return (progress: number) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    return at(y1, y2, parameterOf(progress));
  };
};

/** The `motion.easing` token's curve. */
export const motionEasing = cubicBezier(...motionEasingPoints);

/** The `motion.easing` token as a CSS timing function, for `element.animate`. */
export const motionEasingCss = `cubic-bezier(${motionEasingPoints.join(", ")})`;

/**
 * The Widget frame's height motion, in ms: `reveal`, how long the frame takes
 * to grow open on mount; `page`, how long it eases to a new page's height
 * (the `motion.slow` token); `pageSettle`, how long the frame's content must
 * hold its height after a page change before the frame stops easing to it,
 * which covers the old page's exit and the new page's first layout;
 * `pageShrinkDelay`, how long a smaller height must hold during a page change
 * before the frame shrinks to it, so a moment between pages does not dip it.
 */
export const frameMotion = {
  reveal: 600,
  page: 320,
  pageSettle: 600,
  pageShrinkDelay: 200,
} as const;
