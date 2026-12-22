import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Popover } from "effect/ui/kit";

import { overlayEntryFor } from "../overlays/overlay-stack.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { layer } from "../tokens/layer.stylex.ts";
import { popupOffset } from "../tokens/overlay.stylex.ts";
import { Button } from "./button.ts";
import { IconButton } from "./icon-button.ts";
import { popupStyles } from "./popup-styles.ts";

/** An action at the end of a tip, such as opening the full details. */
type InfoTipAction<M> = Readonly<{
  label: string;
  /**
   * Sent in place of a close request: the caller closes the tip as it runs
   * the action, so what the action opens takes its place.
   */
  onPress: M;
}>;

export type InfoTipOptions<M> = Readonly<{
  /** Tells two tips under one parent apart. */
  key?: string;
  /** Names the info button, such as "About the reward rate". */
  label: string;
  /**
   * The explanation: text, or a short stack of paragraphs that may end in a
   * link to where it comes from, such as a rating's methodology.
   */
  content: View.Input<M>;
  /** Whether the tip shows; the caller keeps it. */
  open: boolean;
  /** Asks to open (`true`) or close (`false`) the tip. */
  onOpenChange: (open: boolean) => M;
  side?: "top" | "right" | "bottom" | "left";
  action?: InfoTipAction<M> | undefined;
}>;

/**
 * An info button that explains what is beside it. Unlike a `Tooltip`, it
 * opens on tap as well as on click and keyboard focus, so touch users can
 * read it. Focus stays on the button, which the explanation describes, and
 * Tab moves on to a link or the action inside it; Escape or a press outside
 * closes it, as does its action.
 */
export const InfoTip = <M>(
  h: Html.H<M>,
  {
    key,
    label,
    content,
    open,
    onOpenChange,
    side = "top",
    action,
  }: InfoTipOptions<M>
) => {
  const contentId = h.id(`info-tip-${key ?? ""}`);
  return Popover(h, {
    ...(key === undefined ? {} : { key }),
    props: {
      open,
      side,
      sideOffset: Number.parseFloat(popupOffset.hint),
      initialFocus: false,
    },
    onEmit: {
      RequestedOpen: () => onOpenChange(true),
      RequestedClose: () => onOpenChange(false),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.span.pipe(sx(styles.contents)).children(
        IconButton(h, {
          icon: "InfoIcon",
          label,
          size: "xs",
          element: popover.trigger({ element: h.button }),
        })
          .attr("aria-describedby", open ? contentId : undefined)
          // Only keyboard focus opens it. A press focuses without
          // `:focus-visible` and opens it with its click. A closing tip
          // returns the focus it held here, which must not open it again.
          .on("focus", ({ focusVisible }: Html.FocusPayload) =>
            focusVisible && !popover.mounted ? onOpenChange(true) : undefined
          ),
        popover.portal(h.div)?.children(
          popover
            .positioner(
              h.div.pipe(sx([popupStyles.positioner, styles.positioner]))
            )
            .children(
              popover
                .popup(
                  h.div
                    .attr("aria-label", label)
                    .pipe(sx([popupStyles.surface, popupStyles.panel]))
                )
                .children(
                  Stack(h, { gap: 8, align: "start" }).children(
                    Text(h, { as: "div" })
                      .attr("id", contentId)
                      .children(content),
                    action === undefined
                      ? null
                      : Button(h, {
                          label: action.label,
                          size: "sm",
                          variant: "link",
                          iconEnd: "ChevronRightIcon",
                          onPress: action.onPress,
                        })
                  )
                ),
              overlayEntryFor(h, `info-tip:${key ?? ""}`, open, () =>
                onOpenChange(false)
              )
            )
        )
      ),
  });
};

const styles = stylex.create({
  contents: { display: "contents" },
  positioner: { zIndex: layer.tooltip },
});
