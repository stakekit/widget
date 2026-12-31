import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Tooltip as KitTooltip, TooltipProvider } from "effect/ui/kit";

import { overlayEntryFor } from "../overlays/overlay-stack.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { layer } from "../tokens/layer.stylex.ts";
import { overlaySize, popupOffset } from "../tokens/overlay.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";
import { popupStyles } from "./popup-styles.ts";

/** How long the pointer rests on a lone trigger before its tooltip opens, in ms. */
const openDelay = 600;

/**
 * How long the pointer rests on a grouped trigger before its tooltip opens,
 * in milliseconds: shorter than a lone tooltip's, as a group's hints are
 * read one after another.
 */
const groupOpenDelay = 300;

export type TooltipOptions<
  M,
  B extends View.PartTarget<"button" | "a">,
> = Readonly<{
  /** Tells two tooltips under one parent apart. */
  key?: string;
  /** The hint. Only repeat what the element already says: touch never opens it. */
  label: string;
  /** Whether the hint shows; the caller keeps it. */
  open: boolean;
  /** Asks to show (`true`) or hide (`false`) the hint. */
  onOpenChange: (open: boolean) => M;
  /**
   * The control it describes, such as a `Button`'s builder; or, for a hint
   * on what is no control, such as a badge in a listbox option, an `h.a`
   * without `href`: neither a link nor a tab stop, it opens on hover alone.
   */
  trigger: B;
  side?: "top" | "right" | "bottom" | "left";
  /** Inside a `TooltipGroup`: opens sooner, and at once after another. */
  grouped?: boolean;
  /**
   * The hint repeats text read with what it describes, such as a badge's
   * hint read with its row: assistive technology skips the hint, and a
   * press on the trigger is left to what holds it, such as the row.
   */
  decorative?: boolean;
}>;

/**
 * A short hint shown on hover and keyboard focus; Escape hides it. Returns
 * the trigger with the hint beside it, in a wrapper that takes no box.
 */
export const Tooltip = <M, B extends View.PartTarget<"button" | "a">>(
  h: Html.H<M>,
  {
    key,
    label,
    open,
    onOpenChange,
    trigger,
    side = "top",
    grouped = false,
    decorative = false,
  }: TooltipOptions<M, B>
) =>
  KitTooltip(h, {
    ...(key === undefined ? {} : { key }),
    props: {
      open,
      side,
      sideOffset: Number.parseFloat(popupOffset.hint),
      delay: grouped ? groupOpenDelay : openDelay,
      ...(decorative ? { closeOnClick: false } : {}),
    },
    onEmit: (event) => onOpenChange(event._tag === "RequestedOpen"),
    view: (tooltip) =>
      h.span.pipe(sx(styles.wrapper)).children(
        tooltip.trigger(trigger),
        tooltip
          .positioner(
            h.div
              .attr("aria-hidden", decorative ? "true" : undefined)
              .pipe(sx([popupStyles.positioner, styles.positioner]))
          )
          .children(
            tooltip
              .popup(h.div.pipe(sx(styles.popup)))
              // The hint sits inside its trigger's parent: a press on it
              // must not press what it describes, such as a row it sits in.
              .on("click", () => undefined)
              .children(label),
            overlayEntryFor(h, `tooltip:${key ?? ""}`, open, () =>
              onOpenChange(false)
            )
          )
      ),
  });

/**
 * Groups the tooltips inside it, such as the badge hints down a list's rows:
 * a `grouped` tooltip opens sooner than a lone one, and once one has shown,
 * the next opens at once.
 */
export const TooltipGroup = <M, R>(h: Html.H<M>, content: View.Content<M, R>) =>
  TooltipProvider(h, { props: {}, view: () => content });

const styles = stylex.create({
  wrapper: { display: "contents" },
  positioner: { zIndex: layer.tooltip },
  popup: {
    borderRadius: radius.badge,
    paddingBlock: space[6],
    paddingInline: space[8],
    backgroundColor: color.surfaceRaised,
    boxShadow: elevation.overlay,
    color: color.text,
    fontFamily: font.sans,
    fontSize: fontSize.caption,
    fontWeight: fontWeight.medium,
    lineHeight: lineHeight.caption,
    // As wide as the room inside its boundary allows, so a long hint wraps
    // rather than shifting past the Widget's edge.
    maxWidth: `min(var(--available-width), ${overlaySize.tooltipMaxWidth})`,
  },
});
