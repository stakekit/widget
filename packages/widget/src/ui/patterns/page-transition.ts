import * as stylex from "@stylexjs/stylex";
import { Effect, Queue, Schema, SchemaGetter, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { skSelector } from "../sk-attributes.ts";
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
  floor: Schema.Number,
});
type TransitionModel = typeof TransitionModel.Type;

const TransitionMessage = UiSchema.TaggedEnum({
  ChangedPage: {
    pageKey: Schema.String,
    previousPane: Schema.NullOr(PaneContent),
  },
  Left: { pageKey: Schema.String },
  ReservedHeight: { floor: Schema.Number },
});

const TransitionEvents = UiSchema.TaggedEnum({
  /** Every leaving page has left, also under reduced motion. */
  ExitCompleted: {},
});

/**
 * Measure before activation: reduced motion swaps the column in one commit.
 * Reserve only what prevents the browser clamping scrollY (and moving the
 * stationary peer) on shorter pages. Resizing releases the reservation.
 */
const paneReservation = (
  root: HTMLElement,
  options: AddEventListenerOptions,
  reserve: (height: number) => void
) => {
  const view = root.ownerDocument.defaultView;
  if (!view) return;
  let floor = 0;
  const measure = () => {
    floor = 0;
    if (!view.scrollY || !root.closest("[data-sk-split]")) return;
    const spare =
      root.ownerDocument.documentElement.scrollHeight -
      view.innerHeight -
      view.scrollY;
    floor = Math.max(0, root.getBoundingClientRect().height - spare);
  };
  root.addEventListener("pointerdown", measure, options);
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter" || event.key === " ") measure();
    },
    options
  );
  view.addEventListener(
    "resize",
    () => {
      floor = 0;
      reserve(0);
    },
    options
  );
  return () => {
    reserve(floor);
    floor = 0;
  };
};

/**
 * Hand focus to the new page when the swap removes where a keyboard or screen
 * reader user was: the control they activated, or the one that held focus as
 * the page moved on by itself. Never after a pointer press, a data refresh or
 * a press in another pane. A whole page also follows the frame's header, whose
 * Back leaves with the page. The stable wrapper outlives the old page even
 * when reduced motion removes it immediately. During a wait, another focus or
 * pointer action cancels the hand-off before the destination arrives.
 */
const PageFocus = Mount.makeStream(
  "PageFocus",
  {
    args: {
      entered: Schema.NullOr(Schema.String),
      automatic: Schema.Boolean,
      pane: Schema.Boolean,
    },
  },
  (root: HTMLElement, initial, changes) =>
    Stream.callback<number>((queue) => {
      const controller = new AbortController();
      const options = { capture: true, signal: controller.signal };
      const reserve = initial.pane
        ? paneReservation(root, options, (height) =>
            Queue.offerUnsafe(queue, height)
          )
        : undefined;
      let previous = initial;
      let source: Element | null = null;
      const cancel = () => {
        source = null;
      };
      const scope = initial.pane
        ? root
        : (root.closest<HTMLElement>(skSelector("data-sk-frame")) ?? root);
      scope.addEventListener(
        "focusin",
        ({ target }) => {
          source =
            target instanceof Element && target.matches(":focus-visible")
              ? target
              : null;
        },
        options
      );
      // A key or assistive technology clicks without a pointer, the latter
      // often without focusing first. Read on the document: the renderer
      // handles the click before the scope sees it, and can swap at once.
      root.ownerDocument.addEventListener(
        "click",
        (event) => {
          const [target] = event.composedPath();
          if (
            event.detail === 0 &&
            target instanceof Element &&
            scope.contains(target)
          ) {
            source = target;
          }
        },
        options
      );
      scope.addEventListener(
        "focusout",
        (event) => {
          if (event.relatedTarget !== null) cancel();
        },
        options
      );
      root.ownerDocument.addEventListener("pointerdown", cancel, options);
      return Stream.runForEach(changes, (next) =>
        Effect.sync(() => {
          const changed = previous.entered !== next.entered;
          const refresh = previous.automatic && next.automatic;
          if (changed && previous.entered !== null && !refresh) reserve?.();
          previous = next;
          if (!changed || next.entered === null || source === null) return;
          const from = source;
          if (from.isConnected && !from.closest("[data-leaving]")) return;
          cancel();
          if (
            refresh ||
            (root.ownerDocument.activeElement !== root.ownerDocument.body &&
              !from.matches(":focus"))
          )
            return;
          const page = root.querySelector<HTMLElement>(
            ":scope > [data-page]:not([data-leaving])"
          );
          if (!page) return;
          const heading = page.querySelector<HTMLElement>(
            ':is(h1, h2, h3):not([hidden] *, [inert] *, [aria-hidden="true"] *)'
          );
          const target = heading ?? page;
          // A reading point, not an extra tab stop. Don't override a
          // Layout's scroll restoration or move a host embedding the Widget.
          if (!target.hasAttribute("tabindex")) {
            target.tabIndex = -1;
            target.addEventListener(
              "blur",
              () => target.removeAttribute("tabindex"),
              { once: true }
            );
          }
          target.focus({ preventScroll: true });
        })
      ).pipe(
        Effect.ensuring(Effect.sync(() => controller.abort())),
        Effect.forkScoped,
        Effect.asVoid
      );
    })
);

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
    floor: 0,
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
    ReservedHeight: ($, { floor }) =>
      $.model.floor === floor ? $.model : $.evolve({ floor }),
    ChangedPage: ($, { pageKey, previousPane }) => {
      const { entered, leaving } = $.model;
      // Updating an automatic selection isn't navigation. Entering or
      // leaving it via an explicit selection still transitions normally.
      const refresh = previousPane?.automatic && $.props.pane?.automatic;
      if (refresh || $.reads.display?.reducedMotion === true) {
        return $.set({
          entered: pageKey,
          floor: $.model.floor,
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
        floor: $.model.floor,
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
        floor: $.model.floor,
        leaving: [],
        previousPane: null,
        navigated: true,
      }).emit(TransitionEvents.ExitCompleted());
    },
  },
  parts: (p, { entered, leaving, previousPane, navigated, floor }) => ({
    floor,
    previousPane,
    navigated,
    root: p.part("div", (b) =>
      b.onMount(
        PageFocus({
          entered,
          automatic: p.props.pane?.automatic === true,
          pane: p.props.pane !== undefined,
        }).pipe(
          Mount.map((floor) => TransitionMessage.ReservedHeight({ floor }))
        )
      )
    ),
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
      pageTransition
        .root(h.div)
        .pipe(sx(fill && styles.fill))
        .children(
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
    view: ({ root, pages, page, previousPane, navigated, floor }) =>
      root(h.div)
        .pipe(sx([styles.fill, floor > 0 && styles.reserve(floor)]))
        .children(
          ...pages.map((shown) =>
            page(h.div.key(shown.pageKey), shown.pageKey, shown.leaving)
              .pipe(
                sx([
                  styles.fill,
                  navigated &&
                    (shown.leaving ? leaveStyles.fade : enterStyles.fade),
                ])
              )
              .children(
                pane.owns(previousPane) ? previousPane.content : content
              )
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
  reserve: (floor: number) => ({ minHeight: `${floor}px` }),
  fill: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
  },
});
