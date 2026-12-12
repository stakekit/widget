import * as stylex from "@stylexjs/stylex";
import { Effect, Queue, Schema, Stream } from "effect";
import { Component, Mount, UiSchema, View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import {
  type ButtonElement,
  Dialog,
  DialogDismissReason,
  Drawer,
} from "effect/ui/kit";

import { overlayEntry } from "../overlays/overlay-stack.ts";
import { scrollStyles } from "../primitives/scroll.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { borderWidth, focusRing } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { layer } from "../tokens/layer.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { overlaySize } from "../tokens/overlay.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { font } from "../tokens/typography.stylex.ts";
import { viewport } from "../tokens/viewport.stylex.ts";
import { dialogStyles } from "./dialog-styles.ts";
import { IconButton } from "./icon-button.ts";

/**
 * Whether a wallet SDK's own modal is open (AppKit, TonConnect, the Solana
 * and Stellar pickers), which the wallet services report (spec §6). Every
 * open `Modal` steps aside while it is: it hides, and shows again after.
 */
export const WalletModalKey = Component.sharedKey({
  name: "WalletModal",
  schema: Schema.Boolean,
});

const WalletModalWatchEvents = UiSchema.TaggedEnum({
  Changed: { open: Schema.Boolean },
});

const WalletModalWatchMessage = UiSchema.TaggedEnum({
  ChangedShare: { open: Schema.Boolean },
});

/**
 * Reports to its Modal whether a wallet SDK's modal is open
 * (`WalletModalKey`), when a provider shares it. A child of its own: a
 * component that both reads a share and takes slots overflows the type
 * checker at its call sites (effect 4.2.1).
 */
const WalletModalWatch = Html.component({
  name: "WalletModalWatch",
  model: Schema.Null,
  message: WalletModalWatchMessage,
  events: WalletModalWatchEvents,
  reads: {
    walletModal: {
      provider: WalletModalKey,
      optional: true,
      onChange: (open) => WalletModalWatchMessage.ChangedShare({ open }),
    },
  },
}).make({
  init: () => null,
  update: ($, { open }) => $.emit(WalletModalWatchEvents.Changed({ open })),
  view: () => View.text(""),
});

/** The one viewport width a Modal reads: a sheet below it, a dialog from it. */
const dialogQuery = "(min-width: 520px)";

const ModalBack = Schema.Struct({
  /** The back button's accessible name. */
  label: Schema.String,
  /** Renders as the back button's `data-testid`. */
  testId: Schema.optional(Schema.String),
});

const ModalProps = Schema.Struct({
  /** Popup id for a picker trigger drawn outside the dialog. */
  id: Schema.optional(Schema.String),
  /** Whether the Modal shows; the caller keeps it. */
  open: Schema.Boolean,
  /** Names the dialog; shown in the title type role. */
  title: Schema.String,
  /** The dialog's message, in the default tone, announced as it opens. */
  description: Schema.optional(Schema.String),
  /** The close button's accessible name. */
  closeLabel: Schema.String,
  /**
   * `page` is a full-height dialog, as wide as the split container size,
   * whose body holds a page edge to edge, such as an `EmbeddedPage`.
   * `picker` is a narrower dialog for a compact choice, such as a network.
   */
  size: Schema.optional(Schema.Literals(["default", "picker", "page"])),
  /**
   * Holds the dialog at its height cap whatever its content, so content that
   * changes, such as search results narrowing, never moves its top or
   * resizes it.
   */
  fixedHeight: Schema.optional(Schema.Boolean),
  /**
   * The body's content scrolls itself, such as a `VirtualList` that fills
   * it, so the body keeps no scrollbar gutter of its own. Otherwise the body
   * keeps one whether or not it overflows, so content that grows never
   * shifts when its scrollbar appears.
   */
  contentScrolls: Schema.optional(Schema.Boolean),
  /**
   * `dialog` focuses the dialog itself as it opens, named by its title, so
   * no control shows a focus ring: Tab then reaches its first control.
   * Unset, the first focusable element takes focus.
   */
  initialFocus: Schema.optional(Schema.Literal("dialog")),
  /** A back button before the title, such as returning to a previous step. */
  back: Schema.optional(ModalBack),
  /**
   * Hides an open Modal, without ending it, while another surface shows over
   * it. Focus returns to the original opener only when it finally closes.
   */
  suspended: Schema.optional(Schema.Boolean),
  /** Renders as the popup's `data-testid`. */
  testId: Schema.optional(Schema.String),
  /** Renders as the title's `data-testid`. */
  titleTestId: Schema.optional(Schema.String),
  /** Renders as the close button's `data-testid`. */
  closeTestId: Schema.optional(Schema.String),
  /** Renders as the scrolling body's `data-testid`. */
  bodyTestId: Schema.optional(Schema.String),
});

type ModalProps = typeof ModalProps.Type;

/** Why a Modal asks to close: a dialog's reasons, and a sheet's swipe. */
const ModalCloseReason = Schema.Literals([
  ...DialogDismissReason.literals,
  "swipe",
]);

const ModalEvents = UiSchema.TaggedEnum({
  /** Escape, a press outside, the close button or a swipe asks to close. */
  RequestedClose: { reason: ModalCloseReason },
  /** The back button was pressed. */
  PressedBack: {},
});

const BodyScroll = Schema.Struct({
  /** The content overflows the body, so it scrolls. */
  overflows: Schema.Boolean,
  /**
   * It scrolls with nothing in it to focus, so the body itself takes focus
   * for the keyboard to scroll it.
   */
  needsFocus: Schema.Boolean,
});

type BodyScroll = typeof BodyScroll.Type;

const ModalMessage = UiSchema.TaggedEnum({
  ChangedViewport: { wide: Schema.Boolean },
  RequestedCloseModal: { reason: ModalCloseReason },
  PressedEscapeOverlay: {},
  PressedBackButton: {},
  MeasuredBody: { scroll: BodyScroll },
  ChangedWalletModal: { open: Schema.Boolean },
});

/** What the keyboard can reach: its own focus moves the scroll with it. */
const focusableSelector = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled)",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "iframe",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

/**
 * Reports how the body scrolls, when that changes. It measures again as the
 * body resizes, as it grows with its content up to the dialog's height cap,
 * and as its content changes, which a capped body does not resize for. A
 * virtual list in the body changes its rows on every scroll step, so content
 * changes are measured once per frame, and an unchanged measure is not
 * reported: the Modal draws again only when its body's scroll changes.
 */
const ObserveBodyScroll = Mount.makeStream(
  "ObserveModalBodyScroll",
  {},
  (body: HTMLElement) =>
    Stream.callback<BodyScroll>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          let reported: BodyScroll | undefined;
          let frame: number | undefined;
          const measure = () => {
            if (frame !== undefined) cancelAnimationFrame(frame);
            frame = undefined;
            const overflows = body.scrollHeight > body.clientHeight;
            const needsFocus =
              overflows && body.querySelector(focusableSelector) === null;
            if (
              reported?.overflows === overflows &&
              reported.needsFocus === needsFocus
            ) {
              return;
            }
            reported = { overflows, needsFocus };
            Queue.offerUnsafe(queue, reported);
          };
          const resizes = new ResizeObserver(measure);
          resizes.observe(body);
          const mutations = new MutationObserver(() => {
            frame ??= requestAnimationFrame(measure);
          });
          mutations.observe(body, {
            attributeFilter: [
              "disabled",
              "href",
              "tabindex",
              "contenteditable",
            ],
            characterData: true,
            childList: true,
            subtree: true,
          });
          return { resizes, mutations, frame: () => frame };
        }),
        ({ resizes, mutations, frame }) =>
          Effect.sync(() => {
            resizes.disconnect();
            mutations.disconnect();
            const pending = frame();
            if (pending !== undefined) cancelAnimationFrame(pending);
          })
      )
    )
);

/**
 * A dialog (spec §6): a bottom sheet (kit `Drawer`) below a 520px viewport
 * and a centered dialog (kit `Dialog`) from there up. Its height is capped,
 * so a long list scrolls in its body under the title. It traps focus,
 * closes on Escape and returns focus to its opener, also after being
 * `suspended` in between or stepping aside for a wallet's own modal. A sheet
 * shows a grab handle: swiped down past half its height, or flicked down, it
 * closes; let go sooner, it settles back.
 *
 * Slots: `body` (the scrolling content), `footer` (actions under the body,
 * ruled off from it once it overflows) and `titleStatus` (right after the
 * title, such as a `Spinner` while work is pending).
 */
const ModalComponent = Html.component({
  name: "Modal",
  props: ModalProps,
  model: Schema.Struct({
    /** Whether the viewport is 520px wide or more; unknown until measured. */
    wide: Schema.NullOr(Schema.Boolean),
    body: BodyScroll,
    /** Whether a wallet SDK's own modal is open (`WalletModalKey`). */
    walletModal: Schema.Boolean,
  }),
  message: ModalMessage,
  events: ModalEvents,
  slots: ["body", "footer", "titleStatus"],
}).make({
  init: () => ({
    wide: null,
    body: { overflows: false, needsFocus: false },
    walletModal: false,
  }),
  update: {
    ChangedViewport: ($, { wide }) => $.evolve({ wide }),
    RequestedCloseModal: ($, { reason }) =>
      steppedAside($.props, $.model)
        ? $.model
        : $.emit(ModalEvents.RequestedClose({ reason })),
    PressedEscapeOverlay: ($) =>
      $.emit(ModalEvents.RequestedClose({ reason: "escape-key" })),
    PressedBackButton: ($) => $.emit(ModalEvents.PressedBack()),
    MeasuredBody: ($, { scroll }) => $.evolve({ body: scroll }),
    ChangedWalletModal: ($, { open }) => $.evolve({ walletModal: open }),
  },
  subscriptions: ($) => [
    HtmlSubscription.onMediaQuery(dialogQuery, (wide) =>
      ModalMessage.ChangedViewport({ wide })
    ),
    $.props.open &&
      !steppedAside($.props, $.model) &&
      overlayEntry("modal", () => ModalMessage.PressedEscapeOverlay()),
  ],
  view: (h, model) => {
    const watch = WalletModalWatch(h, {
      onEmit: {
        Changed: ({ open }) => ModalMessage.ChangedWalletModal({ open }),
      },
    });
    if (model.wide === null)
      return h.span.pipe(sx(styles.contents)).children(watch);
    const aside = steppedAside(h.props, model);
    // Stepped aside, the dialog stays open, so it keeps its opener, but
    // draws nothing and is not modal, so the surface over it takes focus and
    // presses, as the old Modal's `suspended` did. Clearing `initialFocus`
    // as it shows again moves focus back in.
    const props = {
      id: h.props.id,
      // The kit retains the opener at activation too: a conditional
      // picker can unmount its portal before the final-focus lookup.
      triggerId: h.props.id === undefined ? undefined : `${h.props.id}-trigger`,
      open: h.props.open,
      modal: !aside,
      initialFocus: !aside,
      disablePointerDismissal: aside,
    };
    const onEmit = {
      RequestedOpen: () => undefined,
      RequestedClose: ({ reason }: { reason: typeof ModalCloseReason.Type }) =>
        ModalMessage.RequestedCloseModal({ reason }),
      Settled: () => undefined,
    };
    const size = h.props.size ?? "default";
    return model.wide
      ? Dialog(h, {
          props,
          onEmit,
          view: (dialog) =>
            h.span
              .pipe(sx(styles.contents))
              .children(
                watch,
                dialog
                  .portal(h.div)
                  ?.children(
                    aside
                      ? null
                      : dialog.backdrop(h.div.pipe(sx(dialogStyles.backdrop))),
                    aside
                      ? null
                      : focusOf(
                          h.props,
                          dialog.initialFocus,
                          dialog.popup(popupOf(h, h.props, false))
                        ).children(
                          headerOf(
                            h,
                            h.props,
                            h.slots.titleStatus,
                            dialog.title(h.h2.pipe(sx(styles.heading))),
                            dialog.close(h.button)
                          ),
                          bodyOf(h, h.props, model.body, size).children(
                            h.props.description === undefined
                              ? null
                              : dialog
                                  .description(h.p.pipe(sx(styles.description)))
                                  .children(
                                    descriptionText(h, h.props.description)
                                  ),
                            h.slots.body
                          ),
                          footerOf(h, model.body, h.slots.footer)
                        )
                  )
              ),
        })
      : Drawer(h, {
          props: { ...props, swipeDirection: "down" },
          onEmit: { ...onEmit, Snapped: () => undefined },
          view: (drawer) =>
            h.span.pipe(sx(styles.contents)).children(
              watch,
              drawer.portal(h.div)?.children(
                aside
                  ? null
                  : drawer.backdrop(
                      h.div.pipe(
                        sx([dialogStyles.backdrop, styles.sheetBackdrop])
                      )
                    ),
                aside
                  ? null
                  : focusOf(
                      h.props,
                      drawer.initialFocus,
                      drawer.popup(popupOf(h, h.props, true))
                    ).children(
                      // The handle is a pointer's affordance; the close button
                      // is the keyboard's and a screen reader's way to close.
                      h.div
                        .attr("aria-hidden", "true")
                        .pipe(sx(styles.handleArea))
                        .children(h.span.pipe(sx(styles.handle))),
                      headerOf(
                        h,
                        h.props,
                        h.slots.titleStatus,
                        drawer.title(h.h2.pipe(sx(styles.heading))),
                        drawer.close(h.button)
                      ),
                      drawer
                        .content(bodyOf(h, h.props, model.body, size))
                        .children(
                          h.props.description === undefined
                            ? null
                            : drawer
                                .description(h.p.pipe(sx(styles.description)))
                                .children(
                                  descriptionText(h, h.props.description)
                                ),
                          h.slots.body
                        ),
                      footerOf(h, model.body, h.slots.footer)
                    )
              )
            ),
        });
  },
});

type ModalEvent = typeof ModalEvents.Type;

/** What a caller passes a `Modal`. */
export type ModalOptions<M> = Readonly<{
  /** Tells two Modals under one parent apart. */
  key?: string;
  props: ModalProps;
  onEmit: Readonly<{
    RequestedClose: (
      event: Extract<ModalEvent, { _tag: "RequestedClose" }>
    ) => M | undefined;
    PressedBack: (
      event: Extract<ModalEvent, { _tag: "PressedBack" }>
    ) => M | undefined;
  }>;
  slots?: Readonly<{
    body?: View.Input<M>;
    footer?: View.Input<M>;
    titleStatus?: View.Input<M>;
  }>;
}>;

/**
 * The `Modal` component, called as any component is. Its call is typed by
 * hand: effect 4.2.1's inferred call type for a component that takes slots
 * and draws a kit popup overflows the type checker at every call site
 * (TS2589).
 */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the component's own call, typed by hand (TS2589 above).
export const Modal = ModalComponent as unknown as <M>(
  h: Html.H<M>,
  options: ModalOptions<M>
) => View.Node<M>;

/** Whether an open Modal hides for another surface over it. */
const steppedAside = (
  props: Pick<ModalProps, "suspended">,
  model: Readonly<{ walletModal: boolean }>
) => props.suspended === true || model.walletModal;

type H = Html.H<typeof ModalMessage.Type>;

/** The kit's title part applied to an `h2`. */
type HeadingBuilder = Html.Element<
  typeof ModalMessage.Type,
  never,
  Html.EventsOf<"h2">,
  HTMLHeadingElement,
  "h2"
>;

const popupOf = (h: H, props: ModalProps, sheet: boolean) =>
  h.div
    .attr("data-testid", props.testId)
    .pipe(
      sx([
        styles.popup,
        sheet ? styles.sheet : styles.dialog,
        props.fixedHeight === true && styles.fixedHeightPopup,
        props.size === "picker" && styles.pickerPopup,
        props.size === "page" && styles.pagePopup,
      ])
    );

/**
 * The header: the back button, the title (the kit's title part on an `h2`)
 * with its status, and the close button (the kit's close part).
 */
const headerOf = (
  h: H,
  props: ModalProps,
  status: View.Outlet,
  title: HeadingBuilder,
  close: ButtonElement<typeof ModalMessage.Type>
) =>
  h.div.pipe(sx(styles.header)).children(
    props.back === undefined
      ? null
      : IconButton(h, {
          icon: "CaretLeftIcon",
          label: props.back.label,
          testId: props.back.testId,
          onPress: ModalMessage.PressedBackButton(),
        }),
    h.div
      .pipe(sx(styles.title))
      .children(
        title
          .attr("data-testid", props.titleTestId)
          .children(
            Text(h, { variant: "title", as: "span" }).children(props.title)
          ),
        status
      ),
    IconButton(h, {
      icon: "XIcon",
      label: props.closeLabel,
      testId: props.closeTestId,
      element: close,
    })
  );

/** The popup, marked as the element to focus on opening with `initialFocus: "dialog"`. */
const focusOf = <B extends View.PartTarget<"div">>(
  props: ModalProps,
  initialFocus: View.Part<string, []>,
  popup: B
) => (props.initialFocus === "dialog" ? initialFocus(popup) : popup);

const descriptionText = (h: H, description: string) =>
  Text(h, { tone: "default" }).children(description);

const bodyOf = (
  h: H,
  props: ModalProps,
  body: BodyScroll,
  size: NonNullable<ModalProps["size"]>
) =>
  h.div
    .attr("data-testid", props.bodyTestId)
    .attrs(
      // A body that scrolls with nothing to focus in it takes focus itself,
      // named by the title, so the keyboard can scroll it.
      body.needsFocus
        ? { tabindex: "0", role: "region", "aria-label": props.title }
        : {}
    )
    .onMount(
      ObserveBodyScroll({}).pipe(
        Mount.map((scroll) => ModalMessage.MeasuredBody({ scroll }))
      )
    )
    .pipe(
      sx([
        styles.body,
        !body.overflows && styles.bodyOverFooter,
        size === "page" && styles.pageBody,
        size !== "page" &&
          props.contentScrolls !== true &&
          scrollStyles.stableGutter,
        styles.bodyFocusRing,
      ])
    );

const footerOf = (h: H, body: BodyScroll, footer: View.Outlet) =>
  h.div
    .pipe(sx([styles.footer, body.overflows && styles.footerUnderScroll]))
    .children(footer);

const enteringOrLeaving = ":is([data-starting-style], [data-ending-style])";

/** The widest a centered dialog gets: the viewport less its inset each side. */
const viewportFit = `calc(100vw - 2 * ${overlaySize.dialogInset})`;

const styles = stylex.create({
  contents: { display: "contents" },
  popup: {
    backgroundColor: color.background,
    boxShadow: elevation.overlay,
    boxSizing: "border-box",
    color: color.text,
    display: "flex",
    flexDirection: "column",
    fontFamily: font.sans,
    opacity: { default: 1, [enteringOrLeaving]: 0 },
    outlineStyle: "none",
    position: "fixed",
    transitionDuration: motion.base,
    transitionProperty: "opacity, translate",
    transitionTimingFunction: motion.easing,
    zIndex: layer.modal,
  },
  // A sheet along the bottom edge, following the swipe.
  sheet: {
    transform: "translateY(var(--drawer-swipe-movement-y, 0px))",
    translate: {
      default: "0 0",
      [enteringOrLeaving]: `0 ${overlaySize.enterOffset}`,
    },
    borderTopLeftRadius: radius.overlay,
    borderTopRightRadius: radius.overlay,
    bottom: 0,
    left: 0,
    maxHeight: overlaySize.sheetMaxHeight,
    width: "100%",
  },
  // A centered dialog.
  dialog: {
    borderRadius: radius.overlay,
    translate: {
      default: "-50% -50%",
      [enteringOrLeaving]: `-50% calc(-50% + ${overlaySize.enterOffset})`,
    },
    left: "50%",
    maxHeight: overlaySize.dialogMaxHeight,
    top: "50%",
    width: `min(${overlaySize.dialogWidth}, ${viewportFit})`,
  },
  // A sheet's backdrop fades as it is swiped away.
  sheetBackdrop: {
    opacity: {
      default: "calc(1 - var(--drawer-swipe-progress, 0))",
      [enteringOrLeaving]: 0,
    },
  },
  // A sheet's grab handle, centered over the header. The strip is as wide as
  // the sheet, so a finger finds it.
  handleArea: {
    cursor: "grab",
    display: "flex",
    flexShrink: 0,
    justifyContent: "center",
    touchAction: "none",
    paddingTop: space[8],
  },
  handle: {
    borderRadius: radius.pill,
    backgroundColor: color.borderStrong,
    height: space[4],
    width: space[32],
  },
  header: {
    gap: space[12],
    paddingInline: space[16],
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    justifyContent: "space-between",
    // Under a sheet's handle, the handle's strip makes up the rest.
    paddingTop: { default: space[12], [viewport.dialog]: space[20] },
  },
  title: {
    gap: space[8],
    alignItems: "center",
    display: "flex",
    flexGrow: 1,
    minWidth: 0,
  },
  heading: { margin: 0, minWidth: 0 },
  description: { margin: 0 },
  // Its cap as its height: the top of a centered dialog, as of a sheet, stays
  // put as the content changes.
  fixedHeightPopup: {
    height: {
      default: overlaySize.sheetMaxHeight,
      [viewport.dialog]: overlaySize.dialogMaxHeight,
    },
  },
  pickerPopup: {
    width: {
      default: "100%",
      [viewport.dialog]: `min(${overlaySize.pickerDialogWidth}, ${viewportFit})`,
    },
  },
  // Fills the viewport but a scrim's margin, so an embedded page has room,
  // past the cap of a list's dialog.
  pagePopup: {
    height: {
      default: overlaySize.pageSheetHeight,
      [viewport.dialog]: overlaySize.pageDialogHeight,
    },
    maxHeight: "none",
    width: {
      default: "100%",
      [viewport.dialog]: `min(${overlaySize.pageDialogWidth}, ${viewportFit})`,
    },
  },
  body: {
    gap: space[12],
    overscrollBehavior: "contain",
    paddingBlock: space[16],
    paddingInline: space[16],
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
    overflowY: "auto",
  },
  // The footer's own top padding parts it from a body that fits. A body that
  // scrolls keeps its bottom padding, so its last row ends clear of the
  // footer's divider rather than against it.
  bodyOverFooter: {
    paddingBottom: { default: space[16], ":has(+ :not(:empty))": 0 },
  },
  // The focus ring of a body that takes focus, drawn inside it: the body
  // spans the dialog's width, so a ring outside it would pass its edges.
  bodyFocusRing: {
    outlineColor: color.focusRing,
    outlineOffset: `calc(-1 * ${focusRing.width})`,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: focusRing.width,
  },
  pageBody: {
    paddingBlock: 0,
    paddingInline: 0,
    marginTop: space[12],
    overflowY: "hidden",
  },
  footer: {
    gap: space[8],
    paddingInline: space[16],
    display: { default: "flex", ":empty": "none" },
    flexDirection: "column",
    flexShrink: 0,
    paddingBottom: space[20],
    paddingTop: space[16],
  },
  footerUnderScroll: {
    borderTopColor: color.border,
    borderTopStyle: "solid",
    borderTopWidth: borderWidth.thin,
  },
});
