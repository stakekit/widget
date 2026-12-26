import * as stylex from "@stylexjs/stylex";

import { iconSize } from "../tokens/size.stylex.ts";

/**
 * What every drawn mark shares, icons and artwork alike: a block box at an
 * icon size, named for assistive technology by `label` or, without one,
 * decorative and hidden.
 */
export const markStyles = stylex.create({
  root: { display: "block", flexShrink: 0 },
});

export const markSizeStyles = stylex.create({
  sm: { height: iconSize.sm, width: iconSize.sm },
  md: { height: iconSize.md, width: iconSize.md },
  lg: { height: iconSize.lg, width: iconSize.lg },
  xl: { height: iconSize.xl, width: iconSize.xl },
});

/** A mark's size: 16, 20, 24 or, for one that illustrates, 32px. */
export type MarkSize = keyof typeof markSizeStyles;

/** The attributes that name a mark, or hide a decorative one. */
export const markLabel = (label: string | undefined) =>
  label === undefined
    ? ({ xmlns: "http://www.w3.org/2000/svg", "aria-hidden": "true" } as const)
    : ({
        xmlns: "http://www.w3.org/2000/svg",
        role: "img",
        "aria-label": label,
      } as const);
