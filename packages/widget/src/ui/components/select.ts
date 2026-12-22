import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { Select as KitSelect } from "effect/ui/kit";

import type { FixedIconName } from "../icons/glyphs.ts";
import { overlayEntryFor } from "../overlays/overlay-stack.ts";
import { Icon } from "../primitives/icon.ts";
import { scrollStyles } from "../primitives/scroll.ts";
import { sx } from "../sx.ts";
import { borderWidth, focusRing } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { layer } from "../tokens/layer.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { overlaySize, popupOffset } from "../tokens/overlay.stylex.ts";
import { controlRadius, radius } from "../tokens/radius.stylex.ts";
import { controlHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";
import { hitAreaStyles } from "./hit-area.ts";
import { popupStyles } from "./popup-styles.ts";

/** One choice: what it stores and what it shows. */
export type SelectOption<T extends string = string> = Readonly<{
  value: T;
  label: string;
  disabled?: boolean;
}>;

export type SelectOptions<M, T extends string> = Readonly<{
  /** Tells two selects under one parent apart. */
  key?: string;
  options: ReadonlyArray<SelectOption<T>>;
  /** The chosen option's value; `null` shows the placeholder. */
  value: NoInfer<T> | null;
  /** Whether the list is open; the caller keeps it. */
  open: boolean;
  /** Asks to open (`true`) or close (`false`) the list. */
  onOpenChange: (open: boolean) => M;
  /** Sends the option the user picked. */
  onValueChange: (value: T) => M;
  /** Names the trigger and the list. */
  label: string;
  /** Names the close button only a screen reader finds after the options. */
  closeLabel: string;
  /** Shown while nothing is chosen. */
  placeholder?: string;
  size?: keyof typeof sizeStyles;
  disabled?: boolean;
  /**
   * Draws the trigger as a square icon button in place of a field showing the
   * choice, for a choice beside another control, such as a sort beside a
   * search field. Its name says the choice; `marked` dots it, such as while
   * the choice is not the default.
   */
  iconTrigger?: Readonly<{ icon: FixedIconName; marked?: boolean }>;
  /** Rendered as the trigger's `data-testid`. */
  testId?: string | undefined;
}>;

/**
 * A control that opens a list of options and shows the chosen one. Arrow
 * keys and typing move through the list, Enter or a press picks, and Escape
 * or a press outside closes it, focus back on the trigger.
 */
export const Select = <M, const T extends string>(
  h: Html.H<M>,
  {
    key,
    options,
    value,
    open,
    onOpenChange,
    onValueChange,
    label,
    closeLabel,
    placeholder,
    size = "md",
    disabled = false,
    iconTrigger,
    testId,
  }: SelectOptions<M, T>
) => {
  const chosen = options.find((option) => option.value === value);
  const pick = (picked: unknown) =>
    options.find((option) => option.value === picked)?.value;
  return KitSelect(h, {
    ...(key === undefined ? {} : { key }),
    props: {
      open,
      value,
      items: options.map(({ value, label, disabled = false }) => ({
        value,
        label,
        disabled,
      })),
      disabled,
      dismissLabel: closeLabel,
      alignItemWithTrigger: false,
      // A narrow icon trigger's list grows from its end, into the room
      // beside it.
      align: iconTrigger === undefined ? "center" : "end",
      sideOffset: Number.parseFloat(popupOffset.list),
      ...(placeholder === undefined ? {} : { placeholder }),
    },
    onEmit: {
      RequestedOpen: () => onOpenChange(true),
      RequestedClose: () => onOpenChange(false),
      Picked: ({ value: picked }) => {
        const next = pick(picked);
        return next === undefined ? undefined : onValueChange(next);
      },
      Settled: () => undefined,
    },
    view: (select) =>
      h.span.pipe(sx(styles.wrapper)).children(
        iconTrigger === undefined
          ? select
              .trigger(h.button.attr("aria-label", label))
              .attr("data-testid", testId)
              .pipe(
                sx([
                  styles.trigger,
                  styles.fieldTrigger,
                  sizeStyles[size],
                  hitAreaStyles.coarse,
                ])
              )
              .children(
                select.value(h.span.pipe(sx(styles.value))),
                select
                  .icon(h.span.pipe(sx(styles.icon)))
                  .children(Icon(h, { name: "CaretDownIcon", size: "sm" }))
              )
          : select
              .trigger(
                h.button.attr(
                  "aria-label",
                  chosen === undefined ? label : `${label}: ${chosen.label}`
                )
              )
              .attr("data-testid", testId)
              .pipe(
                sx([
                  styles.trigger,
                  styles.iconTrigger,
                  sizeStyles[size],
                  iconTriggerSizeStyles[size],
                  hitAreaStyles.coarse,
                ])
              )
              .children(
                Icon(h, {
                  name: iconTrigger.icon,
                  size: size === "sm" ? "sm" : "md",
                }),
                iconTrigger.marked === true &&
                  h.span.attr("aria-hidden", "true").pipe(sx(styles.mark))
              ),
        select
          .positioner(
            h.div.pipe(sx([popupStyles.positioner, styles.positioner]))
          )
          .children(
            select
              .popup(
                h.div
                  .attr("aria-label", label)
                  .pipe(
                    sx([
                      popupStyles.surface,
                      styles.popup,
                      styles.list,
                      scrollStyles.stableGutter,
                    ])
                  )
              )
              .children(
                options.map((option) =>
                  select
                    .item({
                      element: h.div.pipe(sx([popupStyles.item, styles.item])),
                      value: option.value,
                    })
                    .children(
                      select.itemText(h.div).children(option.label),
                      select
                        .itemIndicator({
                          element: h.span.pipe(sx(styles.indicator)),
                          value: option.value,
                        })
                        ?.children(Icon(h, { name: "CheckIcon", size: "sm" }))
                    )
                )
              ),
            overlayEntryFor(h, `select:${key ?? ""}`, open, () =>
              onOpenChange(false)
            )
          )
      ),
  });
};

const styles = stylex.create({
  wrapper: { display: "contents" },
  trigger: {
    borderColor: {
      default: color.borderStrong,
      ":is([data-disabled])": color.border,
    },
    borderRadius: radius.control,
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    alignItems: "center",
    backgroundColor: {
      default: color.surface,
      ":hover:not([data-disabled])": color.surfaceHover,
    },
    boxSizing: "border-box",
    color: { default: color.text, ":is([data-disabled])": color.textMuted },
    cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
    display: "inline-flex",
    flexShrink: 0,
    justifyContent: "center",
    outlineColor: color.focusRing,
    outlineOffset: focusRing.offset,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: focusRing.width,
    position: "relative",
    transitionDuration: motion.fast,
    transitionProperty: "background-color, border-color",
    transitionTimingFunction: motion.easing,
  },
  fieldTrigger: {
    gap: space[8],
    paddingInline: space[12],
    fontFamily: font.sans,
    fontSize: fontSize.body,
    fontWeight: fontWeight.medium,
    justifyContent: "space-between",
    lineHeight: lineHeight.body,
    textAlign: "start",
    whiteSpace: "nowrap",
    width: "100%",
  },
  // A dot in the icon trigger's top end corner, inside its edge.
  mark: {
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    insetBlockStart: space[6],
    insetInlineEnd: space[6],
    pointerEvents: "none",
    position: "absolute",
    height: space[6],
    width: space[6],
  },
  value: {
    overflow: "hidden",
    color: { default: "inherit", ":is([data-placeholder])": color.textMuted },
    textOverflow: "ellipsis",
    minWidth: 0,
  },
  icon: {
    color: color.textMuted,
    display: "flex",
    flexShrink: 0,
  },
  positioner: { zIndex: layer.dropdown },
  popup: { minWidth: "var(--anchor-width)" },
  list: {
    padding: space[4],
    boxSizing: "border-box",
    outlineStyle: "none",
    maxHeight: `min(var(--available-height), ${overlaySize.selectMaxHeight})`,
    overflowY: "auto",
  },
  item: { justifyContent: "space-between" },
  indicator: {
    color: color.accentText,
    display: "flex",
  },
  // Pressed and disabled, it reads as an `IconButton` does.
  iconTrigger: {
    opacity: { default: 1, ":is([data-disabled])": opacity.disabled },
    transform: {
      default: "none",
      ":active:not([data-disabled])": motion.press,
    },
    transitionProperty: "background-color, border-color, opacity, transform",
  },
});

const sizeStyles = stylex.create({
  sm: { height: controlHeight.sm },
  md: { height: controlHeight.md },
  lg: { height: controlHeight.lg },
});

/**
 * The icon trigger is square, as wide as it is tall, with its size's corners,
 * as an `IconButton`.
 */
const iconTriggerSizeStyles = stylex.create({
  sm: { padding: 0, borderRadius: controlRadius.sm, width: controlHeight.sm },
  md: { padding: 0, borderRadius: controlRadius.md, width: controlHeight.md },
  lg: { padding: 0, borderRadius: controlRadius.lg, width: controlHeight.lg },
});
