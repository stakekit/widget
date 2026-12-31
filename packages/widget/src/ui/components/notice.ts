import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { FixedIconName } from "../icons/glyphs.ts";
import { Icon } from "../primitives/icon.ts";
import { InlineIcon } from "../primitives/inline-icon.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import type { Tone } from "../tone.ts";
import { Spinner } from "./spinner.ts";
import { toneSoftStyles, toneTextStyles } from "./tone-styles.ts";

const toneIcons = {
  neutral: "InfoIcon",
  accent: "InfoIcon",
  info: "InfoIcon",
  success: "CheckCircleIcon",
  warning: "WarningIcon",
  danger: "WarningIcon",
} as const satisfies Record<Tone, FixedIconName>;

/**
 * A message on its tone's tint, with the tone's icon, an optional title and
 * optional actions below the body. The icon never indents the text: with a
 * title it sits on the title's line, and without one it sits inline at the
 * start of the body's first line; the body's wrapped lines and the actions
 * start at the notice's own left edge. While `busy`, a spinner replaces the
 * icon and the notice reads as busy.
 */
export const Notice = <M>(
  h: Html.H<M>,
  {
    tone = "info",
    title,
    body,
    actions = [],
    busy = false,
    role,
    testId,
  }: Readonly<{
    tone?: Tone;
    title?: string | undefined;
    /** The message: text, which flows after the icon when there is no title. */
    body: View.Input<M>;
    /** Buttons or links that resolve the notice. */
    actions?: ReadonlyArray<View.Input<M>>;
    /** The work the notice describes is in progress, such as a status check. */
    busy?: boolean;
    /**
     * Announces the notice, for one that answers what the user did: `alert`
     * for a failure, `status` for news that can wait its turn.
     */
    role?: "status" | "alert" | undefined;
    /** Rendered as `data-testid`. */
    testId?: string | undefined;
  }>
) => {
  const icon = h.span
    .pipe(sx([styles.icon, toneTextStyles[tone]]))
    .children(
      busy
        ? Spinner(h, { size: "md" })
        : Icon(h, { name: toneIcons[tone], size: "md" })
    );
  const untitled = title === undefined || title === "";
  // The body reads in the text color; the tone shows in the title, icon and tint.
  return h.div
    .attrs({
      role,
      "data-testid": testId,
      "aria-busy": busy ? "true" : undefined,
    })
    .pipe(sx([styles.root, toneSoftStyles[tone]]))
    .children(
      untitled
        ? Text(h, { tone: "default" }).children(
            InlineIcon(h, { variant: "body", gap: 8 }).children(icon),
            body
          )
        : Stack(h, { gap: 2 }).children(
            Stack(h, { direction: "row", gap: 8, align: "center" }).children(
              icon,
              Text(h, { variant: "label", weight: "semibold" }).children(title)
            ),
            Text(h, { tone: "default" }).children(body)
          ),
      actions.length > 0 &&
        Stack(h, { direction: "row", gap: 8, wrap: true }).children(...actions)
    );
};

const styles = stylex.create({
  root: {
    borderRadius: radius.control,
    gap: space[8],
    paddingBlock: space[12],
    paddingInline: space[16],
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
  },
  icon: { display: "flex", flexShrink: 0 },
});
