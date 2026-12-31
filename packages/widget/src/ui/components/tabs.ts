import * as stylex from "@stylexjs/stylex";
import { Effect, Schema, Stream } from "effect";
import { Component, Mount } from "effect/ui";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Tabs as KitTabs } from "effect/ui/kit";

import { PaneTransition } from "../patterns/page-transition.ts";
import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { container } from "../tokens/container.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { forcedColors } from "../tokens/forced-colors.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { pointer } from "../tokens/pointer.stylex.ts";
import { gutter, presentationMarker } from "../tokens/presentation.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { hitArea, pickerTriggerHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { hitAreaStyles } from "./hit-area.ts";
import { toneSoftStyles } from "./tone-styles.ts";

/** One tab: what it stores and what it shows. */
export type TabOption<T extends string = string> = Readonly<{
  value: T;
  label: string;
  disabled?: boolean | undefined;
  /**
   * A number beside the label that needs attention, such as positions with
   * an action to take, in the warning tone; part of the tab's name. Unset or
   * zero, none shows.
   */
  count?: number | undefined;
  /**
   * What the count means, read in its place, such as "4 actions to take":
   * the tab shows the number and is named "Manage 4 actions to take".
   * Unset, the number alone is read.
   */
  countLabel?: string | undefined;
  /** Draws a divider before the tab, so it starts a new group. */
  separated?: boolean | undefined;
  /** Renders as the tab's `data-testid`. */
  testId?: string | undefined;
}>;

/** Which ends of a row scrolled across hide part of it. */
const hiddenEdgesOf = (row: HTMLElement) => {
  const scrolled = Math.abs(row.scrollLeft);
  const start = scrolled > 1;
  const end = scrolled + row.clientWidth < row.scrollWidth - 1;
  if (start && end) return "both";
  if (start) return "start";
  if (end) return "end";
  return "none";
};

/**
 * The tabs' row as it scrolls: places the indicator under the selected tab
 * through the `--active-tab-*` variables, measured from the row's padding
 * box (the kit's own indicator cannot measure inside a shadow root:
 * `tests/ui/kit-shadow-root.browser.test.ts`); keeps
 * the selected tab out of the faded ends, scrolling the row only; and marks
 * the ends that hide tabs in `data-hidden-edges`, as the row scrolls and as
 * it or a tab resizes.
 */
const TabsRail = Mount.make(
  "TabsRail",
  { args: { value: Schema.String } },
  (row: HTMLElement, _args, changes) => {
    const selected = () =>
      row.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    const markEdges = () =>
      row.setAttribute("data-hidden-edges", hiddenEdgesOf(row));
    const place = () => {
      const tab = selected();
      if (tab === null) return;
      row.style.setProperty("--active-tab-left", `${tab.offsetLeft}px`);
      row.style.setProperty("--active-tab-top", `${tab.offsetTop}px`);
      row.style.setProperty("--active-tab-width", `${tab.offsetWidth}px`);
      row.style.setProperty("--active-tab-height", `${tab.offsetHeight}px`);
      markEdges();
    };
    const reveal = () => {
      const tab = selected();
      if (tab === null) return;
      const inset = Number.parseFloat(getComputedStyle(row).scrollPaddingLeft);
      const start = tab.offsetLeft - inset;
      const end = tab.offsetLeft + tab.offsetWidth + inset;
      if (start < row.scrollLeft) row.scrollLeft = start;
      else if (end > row.scrollLeft + row.clientWidth) {
        row.scrollLeft = end - row.clientWidth;
      }
    };
    return Effect.suspend(() => {
      const observer = new ResizeObserver(place);
      observer.observe(row);
      for (const tab of row.children) observer.observe(tab);
      row.addEventListener("scroll", markEdges, { passive: true });
      return Stream.runForEach(changes, () =>
        Effect.sync(() => {
          place();
          reveal();
        })
      ).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            observer.disconnect();
            row.removeEventListener("scroll", markEdges);
          })
        )
      );
    }).pipe(Effect.as(Component.noop));
  }
);

/** A tab's count; with a label, the label is read in place of the number. */
const tabCount = <M>(
  h: Html.H<M>,
  count: number,
  label: string | undefined
): ReadonlyArray<View.Input<M>> => [
  " ",
  h.span
    .attr("aria-hidden", label === undefined ? undefined : "true")
    .pipe(sx([styles.count, toneSoftStyles.warning]))
    .children(String(count)),
  label !== undefined && VisuallyHidden(h).children(label),
];

/**
 * Tabs, on kit `Tabs`. Arrow keys move between tabs and Enter or Space
 * selects one. The indicator is an underline, a pill or a tint, as the tabs
 * indicator Presentation Setting asks, and slides to the selected tab; an
 * underline's rule runs the full width of the row. Tabs that do not fit
 * scroll across, the cut-off ends fading out, and the selected tab scrolls
 * into view. The row is as tall as a pill `Tabs` list, and taller under a
 * coarse pointer, so each tab is an easy target.
 */
export const Tabs = <M, const T extends string, R = never>(
  h: Html.H<M>,
  {
    key = "tabs",
    tabs,
    value,
    onChange,
    onIntent,
    label,
    content,
    transitionContent = false,
    trailing,
  }: Readonly<{
    /** Tells sibling tab lists apart under one parent. */
    key?: string;
    tabs: ReadonlyArray<TabOption<T>>;
    value: NoInfer<T>;
    onChange: (value: T) => M;
    /** A pointer or keyboard focus reached an available, unselected tab. */
    onIntent?: (value: T) => M | undefined;
    /** Names the tab list. */
    label: string;
    /** The selected tab's content, in a panel the selected tab controls. */
    content?: View.Input<M, R>;
    /** Fade between action forms without moving or replacing the tab list. */
    transitionContent?: boolean;
    /**
     * Controls at the end of the tabs' row, such as a wallet's network and
     * account. From the `md` container size they keep the row and the tabs
     * scroll; narrower, the controls wrap under the tabs. Under the
     * `outlined` surface style with an underline, the rule runs under the
     * whole row and the selected tab's underline sits on it. Set at all,
     * even to nothing (`null` or `false`) while controls have yet to show,
     * the tabs keep the width they take beside controls, so a pill track
     * hugs its tabs from the first render rather than spanning the row
     * until the controls come; nothing takes no room and leaves no row.
     * Unset, the tabs stand alone and a pill track spans the row.
     */
    trailing?: View.Input<M, R>;
  }>
) =>
  KitTabs(h, {
    key,
    props: {
      value,
      tabs: tabs.map((tab) => ({ value: tab.value, disabled: tab.disabled })),
    },
    onEmit: {
      Selected: ({ value: next }) => {
        const tab = tabs.find((option) => option.value === next);
        return tab === undefined ? undefined : onChange(tab.value);
      },
    },
    view: (parts) => {
      const list = h.div
        .pipe(sx([styles.rail, trailing !== undefined && styles.railInBar]))
        .children(
          parts
            .list(h.div)
            .attr("aria-label", label)
            .pipe(
              sx([
                styles.list,
                trailing !== undefined && styles.listInBar,
                fadeStyles.edges,
              ])
            )
            .onMount(TabsRail({ value }))
            .children(
              // First, so the tabs paint over the pill.
              h.span.attr("aria-hidden", "true").pipe(sx(styles.indicator)),
              ...tabs.flatMap((tab) => [
                tab.separated === true &&
                  h.span.attr("aria-hidden", "true").pipe(sx(styles.separator)),
                // The ring draws inside: the scrolling row would clip it.
                parts
                  .tab({ element: h.button, value: tab.value })
                  .attr("data-testid", tab.testId)
                  .pipe(
                    (button) => {
                      if (
                        onIntent === undefined ||
                        tab.disabled ||
                        tab.value === value
                      )
                        return button;
                      // The kit uses focus for roving tab stops; leave it intact.
                      const intent = () => onIntent(tab.value);
                      return button
                        .on("pointerenter", intent)
                        .on("focusin", intent);
                    },
                    sx([
                      styles.tab,
                      hitAreaStyles.coarse,
                      focusRingStyles.visible,
                      focusRingStyles.inset,
                      tab.value === value && styles.selected,
                    ])
                  )
                  .children(
                    // One inline run, so the space before the count stays.
                    h.span.children(
                      tab.label,
                      ...(tab.count !== undefined && tab.count > 0
                        ? tabCount(h, tab.count, tab.countLabel)
                        : [])
                    )
                  ),
              ])
            )
        );
      return parts
        .root(h.div)
        .pipe(sx([styles.root, transitionContent && styles.grow]))
        .children(
          trailing === undefined
            ? list
            : h.div
                .pipe(sx(styles.bar))
                .children(
                  list,
                  h.div.pipe(sx(styles.trailing)).children(trailing)
                ),
          content !== undefined &&
            parts
              .panel({ element: h.div, value })
              ?.key(transitionContent ? "panel" : value)
              .pipe(
                sx([
                  styles.panel,
                  transitionContent && styles.fill,
                  focusRingStyles.visible,
                ])
              )
              .children(
                transitionContent
                  ? PaneTransition(h, {
                      key: `panel:${key}`,
                      pageKey: value,
                      content,
                    })
                  : content
              )
        );
    },
  });

// A rule along the foot of a box, painted under what it holds: the
// underline's rule, which the selected tab's underline covers.
const footRule = `linear-gradient(to top, ${color.border} ${borderWidth.thin}, transparent ${borderWidth.thin})`;

// Each pill value sits under the ancestor condition inline: StyleX compiles
// `stylex.when` only where a style map uses it.
const styles = stylex.create({
  root: {
    gap: space[16],
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  // Holds the scrolling list and, under the underline, draws its rule the
  // full width of the row, unmoved as the tabs scroll and unfaded.
  rail: {
    alignSelf: "stretch",
    backgroundImage: {
      default: footRule,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: "none",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: "none",
    },
    display: "flex",
    minWidth: 0,
  },
  // Beside controls, the rail takes the row's free space, so the rule runs
  // up to them; under `outlined` with an underline the row draws the rule.
  railInBar: {
    backgroundImage: {
      default: footRule,
      [stylex.when.ancestor(
        '[data-sk-surface-style="outlined"][data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: "none",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: "none",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: "none",
    },
    flexBasis: "auto",
    flexGrow: 1,
    flexShrink: 1,
  },
  // The row that scrolls the tabs across, its scrollbar hidden. A pill list
  // is the track; standalone, it spans the row.
  list: {
    padding: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: space[4],
    },
    borderRadius: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: radius.pillControl,
    },
    gap: {
      default: space[16],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: space[4],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: space[4],
    },
    // The selected tab scrolls clear of a faded end.
    scrollPaddingInline: space[24],
    alignItems: "stretch",
    backgroundColor: {
      default: "transparent",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: color.surface,
    },
    boxSizing: "border-box",
    display: "flex",
    flexBasis: "auto",
    flexGrow: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: 1,
    },
    flexShrink: 1,
    position: "relative",
    scrollbarWidth: "none",
    minHeight: {
      default: pickerTriggerHeight.tabs,
      [pointer.coarse]: hitArea.coarse,
    },
    minWidth: 0,
    overflowX: "auto",
    overflowY: "hidden",
    "::-webkit-scrollbar": { display: "none" },
  },
  // Beside controls, a pill track hugs its tabs; pills and tints sit level
  // with the controls, and an underline's tabs reach down to the rule.
  listInBar: {
    alignSelf: {
      default: "stretch",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: "center",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: "center",
    },
    flexGrow: 0,
  },
  // The tabs' row with controls at its end. From `md` both keep one row and
  // the tabs scroll across behind their fade; narrower, the controls wrap
  // under the tabs. With the underline under the `outlined` surface style,
  // the row draws the rule across its full width, under the controls too.
  // With the tint, the rule runs edge to edge of the frame, under the row.
  bar: {
    gap: space[16],
    marginInline: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: `calc(-1 * ${gutter.size})`,
    },
    paddingInline: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: gutter.size,
    },
    alignItems: "stretch",
    backgroundImage: {
      default: "none",
      [stylex.when.ancestor(
        '[data-sk-surface-style="outlined"][data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: footRule,
    },
    display: "flex",
    flexWrap: { default: "wrap", [container.md]: "nowrap" },
    justifyContent: "space-between",
    borderBottomColor: color.border,
    borderBottomStyle: "solid",
    borderBottomWidth: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: borderWidth.thin,
    },
    // As tight as the host's own header: 12px above the tabs, 8px to the rule,
    // pulling up into the frame's gutter above.
    marginTop: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: `calc(${space[12]} - ${gutter.size})`,
    },
    minWidth: 0,
    paddingBottom: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: space[8],
    },
  },
  // Takes no room, and leaves no gap, while its controls render nothing.
  trailing: {
    alignSelf: "center",
    display: { default: "flex", ":empty": "none" },
    flexShrink: { default: 1, [container.md]: 0 },
    minWidth: 0,
  },
  // An accent underline under the selected tab, drawn over the rule so their
  // bottom edges meet; a raised pill behind the selected tab, in a track;
  // or, with the tint, a flat `surface` fill behind it, no track.
  indicator: {
    borderRadius: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: radius.pillControl,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: radius.pillControl,
    },
    backgroundColor: {
      default: color.accent,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: color.surfaceRaised,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: color.surface,
    },
    boxShadow: {
      default: "none",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: elevation.raised,
    },
    position: "absolute",
    transitionDuration: motion.base,
    transitionProperty: "left, top, width, height",
    transitionTimingFunction: motion.easing,
    bottom: {
      default: 0,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: "auto",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: "auto",
    },
    height: {
      default: borderWidth.thick,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: "var(--active-tab-height)",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: "var(--active-tab-height)",
    },
    left: "var(--active-tab-left)",
    top: {
      default: "auto",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: "var(--active-tab-top)",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: "var(--active-tab-top)",
    },
    width: "var(--active-tab-width)",
  },
  // Fills the row's height, its label centred in it.
  tab: {
    margin: 0,
    borderRadius: {
      default: radius.badge,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: radius.pillControl,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: radius.pillControl,
    },
    borderStyle: "none",
    paddingBlock: {
      default: space[8],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: space[6],
    },
    paddingInline: {
      default: space[4],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="pill"]',
        presentationMarker
      )]: space[12],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: space[16],
    },
    alignItems: "center",
    backgroundColor: "transparent",
    boxSizing: "border-box",
    color: {
      default: color.textMuted,
      ":hover:not([data-disabled])": color.text,
    },
    cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
    display: "inline-flex",
    flexShrink: 0,
    fontFamily: font.sans,
    fontSize: {
      default: fontSize.label,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: fontSize.body,
    },
    fontWeight: {
      default: fontWeight.medium,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: fontWeight.semibold,
    },
    lineHeight: {
      default: lineHeight.label,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="tint"]',
        presentationMarker
      )]: lineHeight.body,
    },
    opacity: { default: 1, ":is([data-disabled])": opacity.disabled },
    transitionDuration: motion.fast,
    transitionProperty: "color, opacity",
    transitionTimingFunction: motion.easing,
    whiteSpace: "nowrap",
  },
  // Forced colors hide the indicator's own colors, so there the selected tab
  // fills itself, whatever the indicator.
  selected: {
    backgroundColor: {
      default: "transparent",
      [forcedColors.active]: forcedColors.highlight,
    },
    color: {
      default: color.text,
      [forcedColors.active]: forcedColors.onHighlight,
    },
    forcedColorAdjust: { default: null, [forcedColors.active]: "none" },
    outlineColor: {
      default: color.focusRing,
      [forcedColors.active]: forcedColors.onHighlight,
    },
  },
  grow: { flexGrow: 1 },
  fill: { display: "flex", flexDirection: "column", flexGrow: 1 },
  panel: { borderRadius: radius.badge, minWidth: 0 },
  // A thin rule between two groups of tabs.
  separator: {
    alignSelf: "center",
    backgroundColor: color.border,
    flexShrink: 0,
    height: "1em",
    width: borderWidth.thin,
  },
  count: {
    borderRadius: radius.pill,
    paddingInline: space[6],
    display: "inline-block",
    fontSize: fontSize.caption,
    fontWeight: fontWeight.semibold,
    // Its own fill parts it from a selected tab's.
    forcedColorAdjust: "auto",
    lineHeight: lineHeight.caption,
  },
});

// Fades the ends of the tabs' row that hide tabs, as far as the scroll
// padding that keeps the selected tab clear of them. `TabsRail` marks the
// ends in `data-hidden-edges` as the row scrolls and resizes.
const fadeStyles = stylex.create({
  edges: {
    maskImage: {
      default: null,
      ':is([data-hidden-edges="both"])': `linear-gradient(to right, transparent, currentColor ${space[24]}, currentColor calc(100% - ${space[24]}), transparent)`,
      ':is([data-hidden-edges="end"])': `linear-gradient(to left, transparent, currentColor ${space[24]})`,
      ':is([data-hidden-edges="start"])': `linear-gradient(to right, transparent, currentColor ${space[24]})`,
    },
  },
});
