import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { Switch as KitSwitch } from "effect/ui/kit";

import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { forcedColors } from "../tokens/forced-colors.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { selectionControlSize } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { choiceLabelStyles } from "./choice-label.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { hitAreaStyles } from "./hit-area.ts";

/**
 * An on/off setting that applies at once, such as using an asset as
 * collateral, on kit `Switch`. Space toggles it; its state is the `switch`
 * role's checked state. The label around it toggles it too.
 */
export const Switch = <M>(
  h: Html.H<M>,
  {
    checked,
    onChange,
    label,
    disabled = false,
    labelFirst = false,
    labelHidden = false,
    testId,
  }: Readonly<{
    checked: boolean;
    /** What a toggle sends, with the value the user asked for. */
    onChange: (checked: boolean) => M;
    /** The visible label; clicking it toggles the switch. */
    label: string;
    disabled?: boolean;
    /** Puts the label before the switch, as in a settings row. */
    labelFirst?: boolean;
    /**
     * Keeps the label for assistive technology only, where the row around
     * the switch already shows what it sets, such as an asset's name.
     */
    labelHidden?: boolean;
    /** Renders as the switch's `data-testid`. */
    testId?: string | undefined;
  }>
) =>
  KitSwitch(h, {
    props: { checked, disabled },
    onToggle: ({ checked: next }) => onChange(next),
    view: (parts) =>
      h.label
        .pipe(
          sx([
            choiceLabelStyles.root,
            labelFirst && styles.labelFirst,
            disabled && choiceLabelStyles.disabled,
          ])
        )
        .children(
          parts
            .root(h.button)
            .attr("data-testid", testId)
            .pipe(
              sx([styles.track, hitAreaStyles.coarse, focusRingStyles.visible])
            )
            .children(parts.thumb(h.span).pipe(sx(styles.thumb))),
          labelHidden ? VisuallyHidden(h).children(label) : label
        ),
  });

const styles = stylex.create({
  labelFirst: { flexDirection: "row-reverse", justifyContent: "space-between" },
  // Off is a muted track and on the accent; the thumb's position says it too.
  // Disabled, it keeps its on or off look at the disabled opacity.
  // Under forced colors an edge bounds the track, inside its size.
  track: {
    margin: 0,
    padding: {
      default: space[2],
      [forcedColors.active]: `calc(${space[2]} - ${borderWidth.thin})`,
    },
    borderColor: forcedColors.text,
    borderRadius: radius.pill,
    borderStyle: { default: "none", [forcedColors.active]: "solid" },
    borderWidth: borderWidth.thin,
    backgroundColor: {
      default: color.textMuted,
      ":is([data-checked])": color.accent,
      [forcedColors.active]: {
        default: forcedColors.canvas,
        ":is([data-checked])": forcedColors.highlight,
      },
    },
    boxSizing: "border-box",
    cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
    display: "inline-flex",
    flexShrink: 0,
    forcedColorAdjust: { default: null, [forcedColors.active]: "none" },
    opacity: { default: 1, ":is([data-disabled])": opacity.disabled },
    transitionDuration: motion.fast,
    transitionProperty: "background-color, opacity",
    transitionTimingFunction: motion.easing,
    height: selectionControlSize.switchHeight,
    width: selectionControlSize.switchWidth,
  },
  thumb: {
    borderRadius: radius.pill,
    backgroundColor: {
      default: color.background,
      ":is([data-checked])": color.onAccent,
      [forcedColors.active]: {
        default: forcedColors.text,
        ":is([data-checked])": forcedColors.onHighlight,
      },
    },
    display: "block",
    transform: {
      default: "none",
      ":is([data-checked])": `translateX(calc(${selectionControlSize.switchWidth} - ${selectionControlSize.switchHeight}))`,
    },
    transitionDuration: motion.fast,
    transitionProperty: "transform, background-color",
    transitionTimingFunction: motion.easing,
    height: selectionControlSize.switchThumb,
    width: selectionControlSize.switchThumb,
  },
});
