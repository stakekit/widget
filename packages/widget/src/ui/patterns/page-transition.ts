import * as stylex from "@stylexjs/stylex";
import { Schema, SchemaGetter } from "effect";
import { UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { sx } from "../sx.ts";
import { DisplayPreferences } from "../theme/display-preferences.ts";
import { motion, motionTravel } from "../tokens/motion.stylex.ts";

const Mode = Schema.Literals(["wait", "sync"]);

// A pane's previous render is a runtime handle, not serializable app state.
// Only a leaving pane needs it; a whole page draws from its retained route.
class PaneSnapshot<M, R> {
  constructor(
    readonly scope: string,
    readonly content: View.Input<M, R>,
    readonly automatic: boolean
  ) {}

  // Only the same transition in the same parent can reuse a render: its
  // messages and child requirements still belong to that caller.
  owns(
    previous: PaneSnapshot<unknown, unknown> | null
  ): previous is PaneSnapshot<M, R> {
    return previous?.scope === this.scope;
  }
}

const PaneContent = Schema.declare<PaneSnapshot<unknown, unknown>>(
  (value): value is PaneSnapshot<unknown, unknown> =>
    value instanceof PaneSnapshot,
  {
    toCodecJson: () =>
      Schema.link<PaneSnapshot<unknown, unknown>>()(Schema.Literal("<pane>"), {
        decode: SchemaGetter.forbidden(() => "A pane belongs to its view"),
        encode: SchemaGetter.transform(() => "<pane>" as const),
      }),
  }
);

const TransitionModel = Schema.Struct({
  /** The page in place; `null` while a page leaves before it in `wait`. */
  entered: Schema.NullOr(Schema.String),
  /** The pages still leaving, oldest first. */
  leaving: Schema.Array(Schema.String),
  previousPane: Schema.NullOr(PaneContent),
  navigated: Schema.Boolean,
});
type TransitionModel = typeof TransitionModel.Type;

const TransitionMessage = UiSchema.TaggedEnum({
  ChangedPage: {
    pageKey: Schema.String,
    previousPane: Schema.NullOr(PaneContent),
  },
  Left: { pageKey: Schema.String },
});

const TransitionEvents = UiSchema.TaggedEnum({
  /** Every leaving page has left, also under reduced motion. */
  ExitCompleted: {},
});

/** A page of the transition, kept mounted while it plays its exit. */
const PageRef = Html.ref("PageTransitionPage", "div");

/**
 * The pages a `PageTransition` shows (see there). Headless: `PageTransition`
 * draws it. A component: it owns which pages are still leaving.
 */
const PagePresence = Html.component({
  name: "PageTransition",
  props: Schema.Struct({
    pageKey: Schema.String,
    mode: Mode,
    pane: Schema.optionalKey(PaneContent),
  }),
  model: TransitionModel,
  message: TransitionMessage,
  events: TransitionEvents,
  // Optional, so callers need not sit under the root that hosts it: until
  // it is shared, CSS alone holds motion under reduced motion.
  reads: { display: { provider: DisplayPreferences, optional: true } },
}).make({
  init: ($) => ({
    entered: $.props.pageKey,
    leaving: [],
    previousPane: null,
    navigated: false,
  }),
  onPropsChange: (props, previous) =>
    props.pageKey === previous.pageKey
      ? undefined
      : TransitionMessage.ChangedPage({
          pageKey: props.pageKey,
          previousPane: previous.pane ?? null,
        }),
  update: {
    ChangedPage: ($, { pageKey, previousPane }) => {
      const { entered, leaving } = $.model;
      // Updating an automatic selection isn't navigation. Entering or
      // leaving it via an explicit selection still transitions normally.
      const refresh = previousPane?.automatic && $.props.pane?.automatic;
      if (refresh || $.reads.display?.reducedMotion === true) {
        return $.set({
          entered: pageKey,
          leaving: [],
          previousPane: null,
          navigated: false,
        }).emit(TransitionEvents.ExitCompleted());
      }
      // A page coming back while it leaves stays and enters again.
      const stillLeaving = leaving.filter((key) => key !== pageKey);
      if (entered === null || entered === pageKey) {
        return $.evolve({
          entered:
            $.props.mode === "wait" && stillLeaving.length > 0 ? null : pageKey,
          leaving: stillLeaving,
          previousPane: stillLeaving.length > 0 ? $.model.previousPane : null,
        });
      }
      const next: TransitionModel = {
        entered: $.props.mode === "wait" ? null : pageKey,
        leaving: [...stillLeaving, entered],
        previousPane,
        navigated: true,
      };
      return $.set(next).run(
        HtmlCommand.waitForAnimations(PageRef.at(entered), () =>
          TransitionMessage.Left({ pageKey: entered })
        )
      );
    },
    Left: ($, { pageKey }) => {
      const { entered, leaving } = $.model;
      if (!leaving.includes(pageKey)) return $.model;
      const stillLeaving = leaving.filter((key) => key !== pageKey);
      if (stillLeaving.length > 0) return $.evolve({ leaving: stillLeaving });
      return $.set({
        entered: entered ?? $.props.pageKey,
        leaving: [],
        previousPane: null,
        navigated: true,
      }).emit(TransitionEvents.ExitCompleted());
    },
  },
  parts: (p, { entered, leaving, previousPane, navigated }) => ({
    previousPane,
    navigated,
    /** The pages to draw, in document order: the leaving ones first. */
    pages: [
      ...leaving.map((pageKey) => ({ pageKey, leaving: true })),
      ...(entered === null ? [] : [{ pageKey: entered, leaving: false }]),
    ],
    page: p.part("div", (b, pageKey: string, isLeaving: boolean) =>
      b.ref(PageRef.at(pageKey)).attrs({
        "data-page": pageKey,
        "data-leaving": isLeaving ? "" : undefined,
        inert: isLeaving ? "" : undefined,
        "aria-hidden": isLeaving ? "true" : undefined,
      })
    ),
  }),
});

type Variant = keyof typeof enterStyles;

/**
 * Shows the page named by `pageKey`, so a page enters and leaves with motion
 * when the key changes: `rise` rises into place and leaves blurred and
 * shrinking; `fade` fades in and leaves blurred. In `wait` mode the leaving
 * page finishes leaving before the next one enters; in `sync` (the default)
 * the two run together. A leaving page stays mounted, inert, until its exit
 * animation ends (`HtmlCommand.waitForAnimations`), so draw each page from
 * the key it is given, not from the current route. Under reduced motion the
 * next page appears at once. A component: it owns the leaving pages, and
 * sends `onExitComplete` once every leaving page has left.
 */
export const PageTransition = <M, R = never>(
  h: Html.H<M>,
  {
    key = "pages",
    pageKey,
    variant,
    mode = "sync",
    fill = false,
    onExitComplete,
    page,
  }: Readonly<{
    /** Tells two transitions under one parent apart. */
    key?: string;
    /** Identifies the page; a new key replaces the page with a transition. */
    pageKey: string;
    variant: Variant;
    mode?: typeof Mode.Type;
    /** Fills the parent's height as a column, for a page that scrolls inside. */
    fill?: boolean;
    /** Sent once the leaving pages have left, also under reduced motion. */
    onExitComplete?: NoInfer<M> | undefined;
    /** Draws the page with this key. */
    page: (pageKey: string) => View.Input<M, R>;
  }>
) =>
  PagePresence(h, {
    key,
    props: { pageKey, mode },
    onEmit: { ExitCompleted: () => onExitComplete },
    view: (pageTransition) =>
      h.div.pipe(sx(fill && styles.fill)).children(
        ...pageTransition.pages.map((shown) =>
          pageTransition
            .page(h.div.key(shown.pageKey), shown.pageKey, shown.leaving)
            .pipe(
              sx([
                fill && styles.fill,
                shown.leaving ? leaveStyles[variant] : enterStyles[variant],
              ])
            )
            .children(page(shown.pageKey))
        )
      ),
  });

/**
 * A single column's navigation. Its first render enters with the surrounding
 * page. Only a new destination fades it out; data updates patch it in place.
 * Keep the owner of a multi-step flow above this boundary.
 */
export const PaneTransition = <M, R = never>(
  h: Html.H<M>,
  {
    key = "pane",
    pageKey,
    content,
    automatic = false,
  }: Readonly<{
    key?: string;
    pageKey: string;
    content: View.Input<M, R>;
    /** A data-driven selection, e.g. the newest item in a feed. */
    automatic?: boolean;
  }>
) => {
  const pane = new PaneSnapshot<M, R>(h.id(key), content, automatic);
  return PagePresence(h, {
    key,
    props: { pageKey, mode: "wait", pane },
    view: ({ pages, page, previousPane, navigated }) =>
      h.div.pipe(sx(styles.fill)).children(
        ...pages.map((shown) =>
          page(h.div.key(shown.pageKey), shown.pageKey, shown.leaving)
            .pipe(
              sx([
                styles.fill,
                navigated &&
                  (shown.leaving ? leaveStyles.fade : enterStyles.fade),
              ])
            )
            .children(pane.owns(previousPane) ? previousPane.content : content)
        )
      ),
  });
};

const riseIn = stylex.keyframes({
  from: { opacity: 0, transform: motionTravel.pageRise },
  to: { opacity: 1, transform: "none" },
});

const fadeIn = stylex.keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const shrinkOut = stylex.keyframes({
  from: { filter: "none", opacity: 1, transform: "none" },
  to: {
    filter: motionTravel.pageBlur,
    opacity: 0,
    transform: motionTravel.pageShrink,
  },
});

const blurOut = stylex.keyframes({
  from: { filter: "none", opacity: 1 },
  to: { filter: motionTravel.pageBlur, opacity: 0 },
});

const enterStyles = stylex.create({
  rise: {
    animationDuration: motion.slow,
    animationName: riseIn,
    animationTimingFunction: motion.easing,
  },
  fade: {
    animationDuration: motion.slow,
    animationName: fadeIn,
    animationTimingFunction: motion.easing,
  },
});

// A leaving page holds its last frame until it is removed.
const leaveStyles = stylex.create({
  rise: {
    animationDuration: motion.base,
    animationFillMode: "forwards",
    animationName: shrinkOut,
    animationTimingFunction: motion.easing,
    pointerEvents: "none",
  },
  fade: {
    animationDuration: motion.fast,
    animationFillMode: "forwards",
    animationName: blurOut,
    animationTimingFunction: motion.easing,
    pointerEvents: "none",
  },
});

const styles = stylex.create({
  fill: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
  },
});
