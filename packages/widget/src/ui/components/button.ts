import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { keyframes } from "../tokens/keyframes.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import {
  type ButtonLookOptions,
  buttonContent,
  buttonLook,
} from "./button-styles.ts";

const spin = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

/**
 * The kit's `finalFocus` marker, paired with the picker's popup id. The
 * dialog looks it up at close: a choice can replace the entire card holding
 * its trigger, and WebKit does not focus buttons pressed with a pointer.
 */
export const pickerTriggerAttrs = <M>(
  h: Html.H<M>,
  key: string | undefined
) => {
  if (key === undefined) return undefined;
  const id = h.id(key);
  return {
    id: `${id}-trigger`,
    "aria-haspopup": "dialog" as const,
    "data-final-focus": id,
  };
};

export type ButtonOptions<M> = ButtonLookOptions &
  Readonly<{
    /** The visible label. */
    label: View.Input<M>;
    /** What a press sends. Unset, the button sends nothing (a submit button). */
    onPress?: NoInfer<M> | undefined;
    /** A pointer or keyboard focus reached the enabled button. */
    onIntent?: NoInfer<M> | undefined;
    /** The key of the SelectSheet this button opens. */
    pickerKey?: string | undefined;
    disabled?: boolean;
    /**
     * Ignores presses at once but keeps focus, so a keyboard user can act
     * again once it is done. A longer wait shows a spinner over the label.
     */
    loading?: boolean;
    type?: "button" | "submit";
    /** Rendered as `data-testid`. */
    testId?: string | undefined;
  }>;

/**
 * A button. Its disabled look follows the kit's `data-disabled`, and it
 * shows a focus ring when reached by keyboard. The `cta` size reads the
 * call-to-action height Presentation Setting. Returns the button's builder:
 * the caller may add attributes, such as `aria-describedby`.
 */
export const Button = <M>(h: Html.H<M>, options: ButtonOptions<M>) => {
  const { loading = false, disabled = false, onIntent } = options;
  const button = KitButton(h, {
    props: {
      disabled: disabled || loading,
      focusableWhenDisabled: loading,
      type: options.type ?? "button",
    },
    onPress: options.onPress,
  })
    .attrs({
      ...pickerTriggerAttrs(h, options.pickerKey),
      "aria-busy": loading ? "true" : undefined,
      "data-testid": options.testId,
    })
    .pipe(buttonLook(options));
  const content = buttonContent(h, options);
  if (loading) {
    return button.children(
      h.span.pipe(sx(styles.label)).children(...content),
      h.span
        .attr("aria-hidden", "true")
        .pipe(sx(styles.overlay))
        .children(h.span.pipe(sx(styles.spinner)))
    );
  }
  return (
    disabled || onIntent === undefined
      ? button
      : button.on("pointerenter", onIntent).on("focusin", onIntent)
  ).children(...content);
};

const styles = stylex.create({
  // The original content still sizes and names the button. Swap only the
  // paint, even under reduced motion; never hold a finished action busy.
  label: {
    gap: "inherit",
    alignItems: "center",
    animationDelay: motion.indicatorDelay,
    animationDirection: "reverse",
    animationFillMode: "both",
    animationName: keyframes.appear,
    display: "inline-flex",
  },
  overlay: {
    animationDelay: motion.indicatorDelay,
    animationFillMode: "backwards",
    animationName: keyframes.appear,
    display: "flex",
    position: "absolute",
  },
  spinner: {
    borderColor: "currentColor",
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: borderWidth.thick,
    animationDuration: motion.spin,
    animationIterationCount: "infinite",
    animationName: spin,
    animationTimingFunction: motion.linear,
    boxSizing: "border-box",
    flexShrink: 0,
    borderRightColor: "transparent",
    height: "1em",
    width: "1em",
  },
});
