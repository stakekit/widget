import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Checkbox as KitCheckbox } from "effect/ui/kit";

import { Icon } from "../primitives/icon.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { selectionControlSize } from "../tokens/size.stylex.ts";
import { choiceLabelStyles } from "./choice-label.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { hitAreaStyles } from "./hit-area.ts";

/**
 * A choice to confirm, such as agreeing to terms, on kit `Checkbox`. Space
 * toggles it; its state is the `checkbox` role's checked state. The label
 * around it toggles it too.
 */
export const Checkbox = <M>(
  h: Html.H<M>,
  {
    key = "checkbox",
    checked,
    onChange,
    label,
    disabled = false,
    testId,
  }: Readonly<{
    /** Tells sibling checkboxes apart under one parent. */
    key?: string;
    checked: boolean;
    /** What a toggle sends, with the value the user asked for. */
    onChange: (checked: boolean) => M;
    /**
     * The visible label; clicking it toggles the checkbox. It may hold
     * emphasis or a link, such as the terms to agree to.
     */
    label: View.Input<M>;
    disabled?: boolean;
    /** Renders as the checkbox's `data-testid`. */
    testId?: string | undefined;
  }>
) =>
  KitCheckbox(h, {
    key,
    props: { checked, disabled },
    onEmit: { Toggled: ({ checked: next }) => onChange(next) },
    view: (checkbox) =>
      h.label
        .pipe(
          sx([choiceLabelStyles.root, disabled && choiceLabelStyles.disabled])
        )
        .children(
          checkbox
            .root(h.button)
            .attr("data-testid", testId)
            .pipe(
              sx([styles.box, hitAreaStyles.coarse, focusRingStyles.visible])
            )
            .children(
              checkbox.checked &&
                checkbox
                  .indicator(h.span)
                  .pipe(sx(styles.indicator))
                  .children(Icon(h, { name: "CheckIcon", size: "sm" }))
            ),
          h.span.children(label)
        ),
  });

const styles = stylex.create({
  // Disabled, it keeps its checked or unchecked look at the disabled opacity.
  box: {
    margin: 0,
    padding: 0,
    borderColor: {
      default: color.textMuted,
      ":is([data-checked])": color.accent,
    },
    borderRadius: radius.badge,
    borderStyle: "solid",
    borderWidth: borderWidth.thick,
    alignItems: "center",
    backgroundColor: {
      default: color.background,
      ":is([data-checked])": color.accent,
    },
    boxSizing: "border-box",
    color: color.onAccent,
    cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
    display: "inline-flex",
    flexShrink: 0,
    justifyContent: "center",
    opacity: { default: 1, ":is([data-disabled])": opacity.disabled },
    transitionDuration: motion.fast,
    transitionProperty: "background-color, border-color, opacity",
    transitionTimingFunction: motion.easing,
    height: selectionControlSize.checkbox,
    width: selectionControlSize.checkbox,
  },
  indicator: { display: "flex" },
});
