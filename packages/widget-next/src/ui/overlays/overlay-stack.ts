import { Context, Effect, Queue, Schema, Stream } from "effect";
import { Subscription, UiSchema, View } from "effect/ui";
import { Html } from "effect/ui/html";

type OverlayEntryHandle = Readonly<{ escape: () => void }>;

/**
 * The open popups of a Widget Instance, topmost last (spec §6). Each popup
 * registers while open (`overlayEntry`). When Escape is pressed inside the
 * widget and a popup is open, the element's guard stops the key from
 * reaching the host and closes the topmost popup through its owner.
 */
export interface OverlayStack {
  /** Whether a popup is open. */
  readonly isOpen: () => boolean;
  /** Asks the topmost popup's owner to close it. */
  readonly escape: () => void;
  /** Registers a popup while the Stream runs; emits when Escape closes it. */
  readonly register: () => Stream.Stream<void>;
}

/** An empty stack, for one Widget Instance. */
export const makeOverlayStack = (): OverlayStack => {
  const entries: Array<OverlayEntryHandle> = [];
  return {
    isOpen: () => entries.length > 0,
    escape: () => entries.at(-1)?.escape(),
    register: () =>
      Stream.callback<void>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            const entry: OverlayEntryHandle = {
              escape: () => Queue.offerUnsafe(queue, undefined),
            };
            entries.push(entry);
            return entry;
          }),
          (entry) =>
            Effect.sync(() => {
              const index = entries.indexOf(entry);
              if (index >= 0) entries.splice(index, 1);
            })
        )
      ),
  };
};

/**
 * The Widget Instance's overlay stack; the element provides one per
 * instance. A reference with a default, not a requirement: Effect UI 4.2.1
 * cannot type a call to a component that takes slots and has a requirement
 * (TS2589), and `Modal` takes slots.
 */
export const OverlayStack = Context.Reference<OverlayStack>(
  "@stakekit/widget-next/ui/OverlayStack",
  { defaultValue: makeOverlayStack }
);

/**
 * The Subscription an open popup's owner declares: it holds the popup's
 * place in the overlay stack and sends `onEscape` when Escape closes it.
 */
export const overlayEntry = <Msg>(
  id: string,
  onEscape: () => Msg
): Subscription.Subscription<Msg> =>
  Subscription.make("yield-widget/overlay", id, () =>
    Stream.unwrap(OverlayStack.useSync((stack) => stack.register())).pipe(
      Stream.map(onEscape)
    )
  );

const OverlayEntryMessage = UiSchema.TaggedEnum({ PressedEscape: {} });

const OverlayEntryEvents = UiSchema.TaggedEnum({ Escaped: {} });

/**
 * A popup's place in the overlay stack, for the parts that are view
 * functions (`Select`, `Tooltip`, `InfoTip`): drawn while the popup shows,
 * it registers on mount, leaves on unmount, and emits `Escaped` when Escape
 * closes the popup. It draws nothing.
 */
const OverlayEntry = Html.component({
  name: "OverlayEntry",
  model: Schema.Null,
  message: OverlayEntryMessage,
  events: OverlayEntryEvents,
}).make({
  init: () => null,
  update: ($) => $.emit(OverlayEntryEvents.Escaped()),
  subscriptions: () => [
    overlayEntry("entry", () => OverlayEntryMessage.PressedEscape()),
  ],
  // An empty text node: the entry draws nothing.
  view: () => View.text(""),
});

/**
 * Draws a view-function popup's `OverlayEntry` while it is open, under
 * `key`, sending `onEscape` when Escape closes it.
 */
export const overlayEntryFor = <M>(
  h: Html.H<M>,
  key: string,
  open: boolean,
  onEscape: () => M
) => (open ? OverlayEntry(h, { key, onEmit: { Escaped: onEscape } }) : null);
