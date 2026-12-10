import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { sx } from "../sx.ts";
import { space } from "../tokens/space.stylex.ts";
import { lineHeight } from "../tokens/typography.stylex.ts";
import type { TypeRole } from "./type-role.ts";

/**
 * An icon or spinner set inline at the start of a run of text and centered on
 * its first line, so wrapped lines start at the text's own left edge, under
 * the icon, rather than beside it. Place it inside the `Text`, before the
 * text, with an `Icon` or `Spinner` no taller than the role's line height as
 * its child; `variant` is that `Text`'s type role, whose line height the
 * icon box takes.
 */
export const InlineIcon = <M>(
  h: Html.H<M>,
  {
    variant,
    gap,
  }: Readonly<{
    variant: TypeRole;
    /** The space between the icon and the text after it. */
    gap: keyof typeof gapStyles;
  }>
) => h.span.pipe(sx([styles.root(lineHeight[variant]), gapStyles[gap]]));

const styles = stylex.create({
  root: (height: string) => ({
    alignItems: "center",
    display: "inline-flex",
    verticalAlign: "top",
    height,
  }),
});

const gapStyles = stylex.create({
  4: { marginInlineEnd: space[4] },
  8: { marginInlineEnd: space[8] },
});
