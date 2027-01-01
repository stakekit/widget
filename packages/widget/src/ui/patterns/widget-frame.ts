import * as stylex from "@stylexjs/stylex";
import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Logo } from "../artwork/logo.ts";
import { Stack } from "../primitives/stack.ts";
import { Text, TextStrong } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { frameVars, splitMarker } from "../tokens/container.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { frameMotion, motionEasingCss } from "../tokens/motion-timing.ts";
import { gutter } from "../tokens/presentation.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import {
  containerWidth,
  frameMaxWidth,
  frameMinHeight,
} from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { font } from "../tokens/typography.stylex.ts";
import { watchAmountViewport } from "./amount-viewport.ts";

/**
 * Whether and when the frame grows open on mount: `none` shows it at its
 * height at once; `waiting` holds it closed; `ready` grows it open.
 */
const Reveal = Schema.Literals(["none", "waiting", "ready"]);
type Reveal = typeof Reveal.Type;

const WindowPosition = Schema.NullOr(
  Schema.Struct({ left: Schema.Number, top: Schema.Number })
);

const MotionArgs = {
  pageKey: Schema.NullOr(Schema.String),
  restoreScroll: WindowPosition,
  reveal: Reveal,
  revealed: Schema.Boolean,
};
type MotionArgs = Schema.Struct<typeof MotionArgs>["Type"];

/** The `split` container size in pixels. */
const splitWidth = Number.parseFloat(containerWidth.split);

/** Whether the frame can animate its height: it names pages or reveals. */
const animates = (args: Pick<MotionArgs, "pageKey" | "reveal">) =>
  args.pageKey !== null || args.reveal !== "none";

/**
 * The frame's height and marks, kept on the element: it grows open from no
 * height once the reveal is ready, and reports `opened` once open (at once
 * without a reveal or motion); on a page change it eases to the new page's
 * height until the content holds still for the settle time, growing at once
 * and shrinking only once a smaller height has held for the shrink delay, so
 * the moment between pages never dips it. Otherwise the frame fits its
 * content as laid out. It also keeps `data-sk-split` while the frame is at
 * least the `split` container size wide, marked in the next animation frame
 * after a resize (marking within the observation would resize the frame
 * again in the same delivery, which ends the loop with an error on the
 * host's window), and `data-fills-viewport` while it is as wide as the
 * viewport. Under reduced motion (read from the media query, live) nothing
 * moves: the frame opens at once and fits its content.
 *
 * It needs no services, so it starts in the commit that inserts the frame
 * (`beforeCommit`), never once a Layer above it has built: the frame is
 * painted from that commit, and a wide frame painted before its first mark
 * shows its split view stacked.
 */
const FrameHeight = Mount.makeStream(
  "FrameHeight",
  { args: MotionArgs, beforeCommit: true },
  (frame: HTMLElement, initial, changes) =>
    Stream.callback<"opened" | number | null>((queue) => {
      const content = frame.firstElementChild;
      const view = frame.ownerDocument.defaultView;
      if (!(content instanceof HTMLElement) || view === null) {
        return Effect.void;
      }
      const motionQuery = view.matchMedia("(prefers-reduced-motion: reduce)");
      let current = initial;
      let reported = false;
      let contentHeight: number | undefined;
      let animation: Animation | undefined;
      let opening = false;
      let change: { shown: number } | null = null;
      let settleTimer = 0;
      let shrinkTimer = 0;
      let splitFrame = 0;

      // While the frame grows, the document may still be too short for
      // the requested offset. Finish on resize, but never follow a user
      // who has since scrolled away or moved to another page.
      let clamped: typeof WindowPosition.Type = null;
      const restore = () => {
        const target = current.restoreScroll;
        if (
          !target ||
          (clamped &&
            (view.scrollX !== clamped.left || view.scrollY !== clamped.top))
        ) {
          clamped = null;
          return;
        }
        view.scrollTo({ ...target, behavior: "instant" });
        clamped =
          view.scrollY < target.top - 1
            ? { left: view.scrollX, top: view.scrollY }
            : null;
      };
      /** Open without growing: no reveal, or ready without motion. */
      const opensAtOnce = (args: MotionArgs) =>
        args.reveal === "none" ||
        (args.reveal === "ready" && motionQuery.matches);
      const report = () => {
        if (reported || current.revealed) return;
        reported = true;
        Queue.offerUnsafe(queue, "opened");
      };
      /** Eases the frame from its drawn height to `to` px over `duration`. */
      const ease = (to: number, duration: number) => {
        const from = frame.getBoundingClientRect().height;
        animation?.cancel();
        frame.style.height = `${to}px`;
        const next = frame.animate(
          [{ height: `${from}px` }, { height: `${to}px` }],
          { duration, easing: motionEasingCss }
        );
        animation = next;
        return next;
      };
      const release = () => {
        animation?.cancel();
        animation = undefined;
        frame.style.height = "";
      };
      const grow = () => {
        const to = content.getBoundingClientRect().height;
        opening = true;
        ease(to, frameMotion.reveal).finished.then(
          () => {
            if (animation?.playState === "finished" && opening) report();
          },
          () => undefined
        );
      };
      const endChange = () => {
        window.clearTimeout(settleTimer);
        window.clearTimeout(shrinkTimer);
        change = null;
        release();
      };
      const settle = () => {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(endChange, frameMotion.pageSettle);
      };
      const startChange = () => {
        const from = change?.shown ?? contentHeight;
        if (from === undefined) return;
        change = { shown: from };
        animation?.cancel();
        frame.style.height = `${from}px`;
        settle();
      };
      const show = (height: number) => {
        if (change === null) return;
        change.shown = height;
        ease(height, frameMotion.page);
      };
      const onContentResize = (height: number) => {
        contentHeight = height;
        if (opening) {
          grow();
          return;
        }
        if (change === null) return;
        settle();
        window.clearTimeout(shrinkTimer);
        if (height >= change.shown) show(height);
        else {
          shrinkTimer = window.setTimeout(
            () => show(height),
            frameMotion.pageShrinkDelay
          );
        }
      };
      const markSplit = (width: number) =>
        frame.toggleAttribute("data-sk-split", width >= splitWidth);
      const markFills = () =>
        frame.toggleAttribute(
          "data-fills-viewport",
          frame.getBoundingClientRect().width >=
            frame.ownerDocument.documentElement.clientWidth - 0.5
        );
      // Reduced motion turning on ends what moves and opens a frame that is
      // ready.
      const onMotionChange = () => {
        if (!motionQuery.matches) return;
        endChange();
        opening = false;
        if (opensAtOnce(current)) report();
      };
      const onChange = (next: MotionArgs) => {
        const previous = current;
        current = next;
        if (next.pageKey !== previous.pageKey || next.restoreScroll === null) {
          clamped = null;
        }
        // Without motion a page replaces another in one commit, so its
        // position can follow the last page's with no `null` between them.
        if (
          next.restoreScroll !== null &&
          (previous.restoreScroll === null || next.pageKey !== previous.pageKey)
        ) {
          restore();
        }
        if (next.revealed) {
          if (opening) {
            opening = false;
            release();
          }
        } else if (opensAtOnce(next)) report();
        else if (
          next.reveal === "ready" &&
          previous.reveal !== "ready" &&
          !opening
        ) {
          grow();
        }
        if (!animates(next) || motionQuery.matches) endChange();
        else if (next.pageKey !== previous.pageKey && next.revealed) {
          startChange();
        }
      };

      return Effect.acquireRelease(
        Effect.sync(() => {
          markSplit(Number.parseFloat(getComputedStyle(frame).width));
          markFills();
          const frameObserver = new ResizeObserver(([entry]) => {
            if (clamped !== null) restore();
            const width = entry?.contentBoxSize[0]?.inlineSize;
            markFills();
            if (width === undefined) return;
            view.cancelAnimationFrame(splitFrame);
            splitFrame = view.requestAnimationFrame(() => markSplit(width));
          });
          frameObserver.observe(frame);
          const contentObserver = new ResizeObserver(([entry]) => {
            const height = entry?.borderBoxSize[0]?.blockSize;
            if (height !== undefined) onContentResize(height);
          });
          contentObserver.observe(content);
          view.addEventListener("resize", markFills);
          motionQuery.addEventListener("change", onMotionChange);
          if (opensAtOnce(current)) report();
          else if (current.reveal === "ready" && !current.revealed) grow();
          return {
            frameObserver,
            contentObserver,
            stopKeyboard: watchAmountViewport(frame, view, (inset) =>
              Queue.offerUnsafe(queue, inset)
            ),
          };
        }).pipe(
          Effect.tap(() =>
            Effect.forkScoped(
              Stream.runForEach(changes, (next) =>
                Effect.sync(() => onChange(next))
              )
            )
          )
        ),
        ({ frameObserver, contentObserver, stopKeyboard }) =>
          Effect.sync(() => {
            stopKeyboard();
            frameObserver.disconnect();
            contentObserver.disconnect();
            view.removeEventListener("resize", markFills);
            motionQuery.removeEventListener("change", onMotionChange);
            view.cancelAnimationFrame(splitFrame);
            window.clearTimeout(settleTimer);
            window.clearTimeout(shrinkTimer);
            animation?.cancel();
          })
      );
    })
);

const FrameMessage = UiSchema.TaggedEnum({
  Opened: {},
  ChangedInset: { inset: Schema.NullOr(Schema.Number) },
});

const FrameEvents = UiSchema.TaggedEnum({
  /** The frame is open: its reveal ended, or it opened without one. */
  Revealed: {},
});

/**
 * The frame's height motion (see `FrameHeight`). Headless: `WidgetFrame`
 * draws it. A component: it owns whether the frame has opened.
 */
const FrameMotion = Html.component({
  name: "WidgetFrame",
  props: Schema.Struct({
    pageKey: Schema.NullOr(Schema.String),
    restoreScroll: WindowPosition,
    reveal: Reveal,
  }),
  model: Schema.Struct({
    revealed: Schema.Boolean,
    inset: Schema.NullOr(Schema.Number),
  }),
  message: FrameMessage,
  events: FrameEvents,
}).make({
  init: () => ({ revealed: false, inset: null }),
  update: {
    ChangedInset: ($, { inset }) => $.evolve({ inset }),
    Opened: ($) =>
      $.model.revealed
        ? $.model
        : $.evolve({ revealed: true }).emit(FrameEvents.Revealed()),
  },
  parts: (p, model) => {
    const { pageKey, reveal } = p.props;
    const args: MotionArgs = {
      pageKey,
      restoreScroll: p.props.restoreScroll,
      reveal,
      revealed: model.revealed,
    };
    return {
      /** Held at no height until it has grown open (`FrameHeight`). */
      closed: !model.revealed && reveal !== "none",
      /** The content keeps its own height, which the frame eases to. */
      measured: animates(args),
      inset: model.inset,
      frame: p.part("div", (b) =>
        b.onMount(
          FrameHeight(args).pipe(
            Mount.map((value) =>
              value === "opened"
                ? FrameMessage.Opened()
                : FrameMessage.ChangedInset({ inset: value })
            )
          )
        )
      ),
    };
  },
});

type FrameWidth = keyof typeof widthStyles;

/**
 * The Widget's shell: a rounded canvas that holds the header and the page at
 * the gutter inset, and the "Powered by" footer; the host's only styling hook
 * (`::part(frame)`, spec §2). As wide as the viewport, such as on a phone, it
 * drops its corners and edge and meets the screen's. It is a size container,
 * so what it holds lays out by the frame's width, not the page's, and from
 * the `split` container size up it carries `data-sk-split` (`splitMarker`).
 * It can ease its height between pages and grow open on mount; neither moves
 * under reduced motion. A component: it owns whether it has opened, and
 * sends `onRevealed` once open.
 */
export const WidgetFrame = <
  M,
  const H extends View.Input<M, unknown> = undefined,
  RP = never,
>(
  h: Html.H<M>,
  {
    width = "narrow",
    pageKey,
    restoreScroll = null,
    reveal = "none",
    onRevealed,
    layout,
    header,
    poweredByLabel,
    brandName,
    finalFocusOf,
    page,
  }: Readonly<{
    /**
     * `narrow` caps the frame at the `sm` container size and centers it;
     * `wide` fills the width it is given up to a split-view frame's width and
     * centers it, and below the `split` container size holds its header and
     * page in one centred column no wider than the `md` container size, the
     * stacked split view's; `full` fills the width it is given. `narrow` and
     * `wide` keep a least height, so short pages and states don't shrink the
     * Widget, and ask for their width, as far as there is room, in a parent
     * that sizes them to their content, such as a centering flex or grid.
     */
    width?: FrameWidth;
    /**
     * Names the page shown. When it changes, the frame's height eases to the
     * new page's for as long as the page is settling in, rather than
     * jumping. Unset, the frame never eases between pages.
     */
    pageKey?: string | undefined;
    /** A returning page's window offset, once the old page has left. */
    restoreScroll?: typeof WindowPosition.Type;
    /**
     * On mount the frame grows open from no height once `ready`, such as
     * when the first page can show; `waiting` holds it closed. `none` (the
     * default) shows the frame at its height at once.
     */
    reveal?: Reveal;
    /**
     * Sent once the frame is open: when the opening ends, once `ready`
     * without motion, or on mount without a reveal.
     */
    onRevealed?: NoInfer<M> | undefined;
    /** Rendered as `data-layout`. */
    layout?: string | undefined;
    /** Above the page, such as the wallet controls and tabs. */
    header?: H;
    /** The footer's text before the brand name, such as "Powered by". */
    poweredByLabel: string;
    /** The brand the footer names after the label, such as "StakeKit". */
    brandName: string;
    /**
     * The `id` of a `Modal` whose close puts focus on the page rather than on
     * its opener, such as when what it did replaces the opener.
     */
    finalFocusOf?: string | undefined;
    /** The page. */
    page: View.Input<M, RP>;
  }>
) =>
  FrameMotion(h, {
    props: { pageKey: pageKey ?? null, restoreScroll, reveal },
    onEmit: { Revealed: () => onRevealed },
    view: (widgetFrame) =>
      h.div.pipe(sx(askedWidthStyles[width])).children(
        widgetFrame
          .frame(h.div)
          .attrs({
            part: "frame",
            "data-sk-frame": "",
            "data-layout": layout,
            "data-sk-keyboard": widgetFrame.inset === null ? undefined : "",
          })
          .pipe(
            sx([
              styles.root,
              widthStyles[width],
              widgetFrame.closed && styles.closed,
              widgetFrame.inset !== null && styles.keyboard(widgetFrame.inset),
              splitMarker,
            ])
          )
          .children(
            h.div
              .pipe(
                sx([
                  styles.content,
                  minHeightStyles[width],
                  widgetFrame.measured && styles.measured,
                ])
              )
              .children(
                header !== undefined &&
                  h.div
                    .pipe(sx([styles.header, columnStyles[width]]))
                    .children(header),
                h.div
                  .attrs({
                    "data-final-focus": finalFocusOf,
                    tabindex: finalFocusOf === undefined ? undefined : "-1",
                  })
                  .pipe(sx([styles.page, columnStyles[width]]))
                  .children(page),
                // Not a `footer`: the host page owns its contentinfo landmark.
                h.div.pipe(sx(styles.footer)).children(
                  Stack(h, {
                    direction: "row",
                    align: "center",
                    justify: "center",
                    gap: 4,
                  }).children(
                    Text(h, { variant: "caption", tone: "muted" }).children(
                      `${poweredByLabel} `,
                      TextStrong(h).children(brandName)
                    ),
                    Logo(h, { size: "sm" })
                  )
                )
              )
          )
      ),
  });

const styles = stylex.create({
  root: {
    borderRadius: {
      default: radius.shell,
      ":is([data-fills-viewport])": 0,
    },
    marginInline: "auto",
    overflow: "hidden",
    backgroundColor: color.background,
    // As wide as the viewport, the frame meets the screen's edges: no
    // corners, no shadow or edge around it.
    boxShadow: {
      default: elevation.shell,
      ":is([data-fills-viewport])": "none",
    },
    boxSizing: "border-box",
    color: color.text,
    containerType: "inline-size",
    display: "flex",
    flexDirection: "column",
    fontFamily: font.sans,
    // A leaving page must not anchor the host to content being removed.
    overflowAnchor: "none",
    position: "relative",
  },
  // Clip the corners without becoming the sticky action's scroll container.
  keyboard: (inset: number) => ({
    [frameVars.keyboardInset]: `${inset}px`,
    overflow: "clip",
  }),
  // Closed until it has grown open; under reduced motion it never closes.
  closed: {
    height: { default: 0, "@media (prefers-reduced-motion: reduce)": "auto" },
  },
  content: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
  },
  // Measured, the content keeps its own height, which the frame eases to.
  measured: { flexGrow: 0, flexShrink: 0 },
  header: {
    paddingInline: gutter.size,
    flexShrink: 0,
    paddingTop: gutter.size,
  },
  page: {
    gap: gutter.size,
    paddingInline: gutter.size,
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    // Focused only to read on from, so it draws no ring around the page.
    outlineStyle: "none",
    minHeight: 0,
    paddingTop: gutter.size,
  },
  footer: {
    paddingBlock: space[12],
    flexShrink: 0,
  },
});

const widthStyles = stylex.create({
  narrow: { maxWidth: containerWidth.sm, width: "100%" },
  wide: { maxWidth: frameMaxWidth.wide, width: "100%" },
  full: { width: "100%" },
});

// Around the frame, not on it: a size container's content says nothing of the
// width it needs, so a parent that sizes the Widget to its content would give
// it none. A track from nothing to the frame's width asks for that width and
// gives way to a narrower parent, which a set width would overflow.
const askedWidthStyles = stylex.create({
  narrow: {
    "::before": {
      content: '""',
      display: "grid",
      gridTemplateColumns: `minmax(0, ${containerWidth.sm})`,
    },
  },
  wide: {
    "::before": {
      content: '""',
      display: "grid",
      gridTemplateColumns: `minmax(0, ${frameMaxWidth.wide})`,
    },
  },
  full: {},
});

// The header and the page share one column: until the frame splits a `wide`
// frame centres it at the stacked split view's width, so the tabs and wallet
// controls line up with the page under them.
const columnStyles = stylex.create({
  narrow: {},
  wide: {
    marginInline: "auto",
    boxSizing: "border-box",
    maxWidth: {
      default: `calc(${containerWidth.md} + 2 * ${gutter.size})`,
      [stylex.when.ancestor("[data-sk-split]", splitMarker)]: "none",
    },
    width: "100%",
  },
  full: {},
});

// On the content, not the frame, so the frame can still grow open from no
// height; the page grows into the space, and the footer stays at the foot.
const minHeightStyles = stylex.create({
  narrow: { minHeight: frameMinHeight.narrow },
  wide: { minHeight: frameMinHeight.wide },
  full: { minHeight: null },
});
