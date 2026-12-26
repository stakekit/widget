import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Icon } from "../primitives/icon.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  type ButtonLookOptions,
  buttonContent,
  buttonLook,
} from "./button-styles.ts";
import { focusRingStyles } from "./focus-ring.ts";

/**
 * A link to another site, such as a block explorer. It opens in a new tab
 * without giving that page access to this one, and says so: the trailing
 * icon is named `newTabLabel`. Inline, it takes the surrounding type role;
 * with `button`, it has a button's look.
 */
export const ExternalLink = <M>(
  h: Html.H<M>,
  {
    href,
    label,
    newTabLabel,
    onPress,
    button,
  }: Readonly<{
    href: string;
    label: View.Input<M>;
    /** Names the trailing icon, such as "opens in a new tab". */
    newTabLabel: string;
    /** Sent as the link opens, such as to record the visit. */
    onPress?: NoInfer<M> | undefined;
    /**
     * Draws the link as a button with this look, for an action that leaves
     * for another site, such as viewing an account on a block explorer. The
     * new-tab icon takes the end.
     */
    button?: Omit<ButtonLookOptions, "iconEnd">;
  }>
) => {
  const link = h.a.attrs({
    href,
    target: "_blank",
    rel: "noopener noreferrer",
  });
  const opened = onPress === undefined ? link : link.on("click", onPress);
  if (button !== undefined) {
    return opened.pipe(buttonLook(button)).children(
      ...buttonContent(h, {
        ...button,
        iconEnd: "ExternalLinkIcon",
        iconEndLabel: newTabLabel,
        label,
      })
    );
  }
  // A word joiner keeps the icon on the line of the label's last word; it is
  // hidden, so the link's name stays the label and the icon's.
  return opened
    .pipe(sx([styles.root, focusRingStyles.visible]))
    .children(
      label,
      h.span.attr("aria-hidden", "true").children("\u2060"),
      h.span
        .pipe(sx(styles.icon))
        .children(
          Icon(h, { name: "ExternalLinkIcon", size: "sm", label: newTabLabel })
        )
    );
};

// Inline, so a long label wraps with the sentence around it; underlined, so
// it reads as a link without relying on its color.
const styles = stylex.create({
  root: {
    borderRadius: radius.badge,
    textDecoration: { default: "underline", ":hover": "none" },
    color: color.accentText,
  },
  icon: {
    display: "inline-flex",
    marginInlineStart: space[4],
    verticalAlign: "text-bottom",
  },
});
