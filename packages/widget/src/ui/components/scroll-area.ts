import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ScrollArea as KitScrollArea } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { scrollAreaVars, scrollFadeVars } from "./scroll-area.stylex.ts";
import {
  scrollPaneMaxHeightStyles,
  scrollPaneStyles,
} from "./scroll-pane-styles.ts";

export type ScrollAreaOptions<M, R = never> = Readonly<{
  /** Tells two scroll areas under one parent apart. */
  key?: string;
  /** Names the scrolling region, which keyboard users focus to scroll. */
  label: string;
  /** Caps the height; unset, the area fills its parent's height. */
  maxHeight?: keyof typeof scrollPaneMaxHeightStyles;
  content: View.Input<M, R>;
}>;

/**
 * A region that scrolls its content vertically with a thin overlay
 * scrollbar, and keeps the scroll from chaining to the page behind it. The
 * content always keeps clear of the scrollbar's gutter, so it never sits
 * under it, nor shifts when content growing past the edge brings the
 * scrollbar in. An edge that cuts content off fades it out, deeper the more
 * lies past it, so a pane reads as scrolling. Once it overflows, Tab reaches
 * it and arrow keys scroll it.
 */
export const ScrollArea = <M, R = never>(
  h: Html.H<M>,
  { key, label, maxHeight, content }: ScrollAreaOptions<M, R>
) =>
  KitScrollArea(h, {
    ...(key === undefined ? {} : { key }),
    props: {},
    view: (area) =>
      area
        .root(
          h.div.pipe(
            sx([styles.root, maxHeight && scrollPaneMaxHeightStyles[maxHeight]])
          )
        )
        .children(
          area
            .viewport(
              h.div
                .attrs({ role: "region", "aria-label": label })
                .pipe(
                  sx([
                    scrollPaneStyles.pane,
                    fadeStyles.overflow,
                    styles.viewport,
                    focusRingStyles.visible,
                    focusRingStyles.inset,
                  ])
                )
            )
            .children(
              area.content(h.div.pipe(sx(styles.content))).children(content)
            ),
          area.scrollbar({
            element: h.div.pipe(sx(styles.scrollbar)),
            thumb: h.div.pipe(sx(styles.thumb)),
          })
        ),
  });

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    position: "relative",
    height: "100%",
    minHeight: 0,
  },
  // The kit gives the content `min-width: fit-content`; sized as if empty
  // across, the content takes the viewport's width and no more, so a long
  // line, such as truncated text, truncates rather than scrolling the area
  // sideways. While it overflows, the end runs as far past the last line as
  // the deepest fade (`scrollPaneStyles`), so scrolled to the end the last
  // line, and the ring of a control there, sits clear of any fade. It resets
  // the resting gutter for any area inside it.
  content: {
    [scrollAreaVars.restingGutter]: space[8],
    contain: "inline-size",
    paddingBlockEnd: {
      default: 0,
      ":is([data-has-overflow-y])": space[24],
    },
  },
  // The fades and scroll padding are every scrolling pane's
  // (`scrollPaneStyles`), by the kit's overflow distances. The end keeps the
  // scrollbar's gutter, so nothing sits under it, whether or not the content
  // overflows, as `scrollStyles.stableGutter` keeps a browser scrollbar's:
  // content that grows past the edge never narrows and shifts. Only a parent
  // where the area never scrolls drops it.
  viewport: {
    borderRadius: radius.badge,
    flexGrow: 1,
    paddingInlineEnd: {
      default: scrollAreaVars.restingGutter,
      ":is([data-has-overflow-y])": space[8],
    },
    minHeight: 0,
  },
  scrollbar: {
    padding: space[2],
    boxSizing: "border-box",
    display: "flex",
    insetInlineEnd: 0,
    opacity: {
      default: 0,
      ":is([data-hovering], [data-scrolling])": 1,
    },
    position: "absolute",
    transitionDuration: motion.fast,
    transitionProperty: "opacity",
    transitionTimingFunction: motion.easing,
    bottom: 0,
    top: 0,
    width: space[8],
  },
  thumb: {
    borderRadius: radius.pill,
    backgroundColor: color.textSubtle,
    height: "var(--scroll-area-thumb-height)",
    width: "100%",
  },
});

// The kit measures how far the content runs past each edge.
const fadeStyles = stylex.create({
  overflow: {
    [scrollFadeVars.start]: `var(--scroll-area-overflow-y-start, ${space[0]})`,
    [scrollFadeVars.end]: `var(--scroll-area-overflow-y-end, ${space[0]})`,
  },
});
