import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { Separator } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";

/** A line that separates content; screen readers announce it as a separator. */
export const Divider = <M>(
  h: Html.H<M>,
  {
    orientation = "horizontal",
  }: Readonly<{ orientation?: keyof typeof orientationStyles }> = {}
) =>
  Separator(h, { props: { orientation } }).pipe(
    sx([styles.root, orientationStyles[orientation]])
  );

const styles = stylex.create({
  root: {
    margin: 0,
    borderStyle: "none",
    backgroundColor: color.border,
    flexShrink: 0,
  },
});

const orientationStyles = stylex.create({
  horizontal: { height: borderWidth.thin, width: "100%" },
  vertical: { alignSelf: "stretch", width: borderWidth.thin },
});
