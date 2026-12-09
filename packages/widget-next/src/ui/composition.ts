import * as stylex from "@stylexjs/stylex";
import { Context, Effect, Queue, Stream } from "effect";
import { Subscription } from "effect/ui";
import type { Html } from "effect/ui/html";

import { sx } from "./sx.ts";
import { color } from "./tokens/color.stylex.ts";
import { font, fontSize, lineHeight } from "./tokens/typography.stylex.ts";

const styles = stylex.create({
  root: {
    color: color.text,
    display: "block",
    fontFamily: font.sans,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
  },
});

/**
 * The theme root (spec §6): the element in the shadow root that carries the
 * widget's text defaults and `lang`. A minimal one until the Design System
 * foundations (07) add theme classes, Presentation Settings and Appearance
 * variables.
 */
export const ThemeRoot = <M>(
  h: Html.H<M>,
  options: { readonly language: string | undefined }
) =>
  h.div
    .attr("data-sk-root", "")
    .attr("lang", options.language)
    .pipe(sx(styles.root));

type OverlayEntry = Readonly<{ escape: () => void }>;

/**
 * The open popups of a Widget Instance, topmost last (spec §6). Each popup
 * registers while open (`overlayEntry`). When Escape is pressed inside the
 * widget and a popup is open, the element's guard stops the key from
 * reaching the host and closes the topmost popup through its owner.
 */
export class OverlayStack extends Context.Service<
  OverlayStack,
  {
    /** Whether a popup is open. */
    readonly isOpen: () => boolean;
    /** Asks the topmost popup's owner to close it. */
    readonly escape: () => void;
    /** Registers a popup while the Stream runs; emits when Escape closes it. */
    readonly register: () => Stream.Stream<void>;
  }
>()("@stakekit/widget-next/ui/OverlayStack") {
  /** An empty stack, for one Widget Instance. */
  static readonly make = (): OverlayStack["Service"] => {
    const entries: Array<OverlayEntry> = [];
    return OverlayStack.of({
      isOpen: () => entries.length > 0,
      escape: () => entries.at(-1)?.escape(),
      register: () =>
        Stream.callback<void>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const entry: OverlayEntry = {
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
    });
  };
}

/**
 * The Subscription an open popup's owner declares: it holds the popup's
 * place in the overlay stack and sends `onEscape` when Escape closes it.
 */
export const overlayEntry = <Msg>(
  id: string,
  onEscape: () => Msg
): Subscription.Subscription<Msg, OverlayStack> =>
  Subscription.make("yield-widget/overlay", id, () =>
    Stream.unwrap(OverlayStack.useSync((stack) => stack.register())).pipe(
      Stream.map(onEscape)
    )
  );
