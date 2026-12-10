import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { focusRing } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { hitAreaStyles } from "./hit-area.ts";

/**
 * An amount shown short ("1.23K") that a tap or Enter expands to the full
 * figure and back: the caller keeps `expanded` and flips it on `onToggle`.
 * It takes the surrounding type role, so it sits inside a `Text`, `Metric`
 * or `DetailRow` value; under a coarse pointer its hit area grows to a
 * finger's without changing how it reads.
 */
export const ExpandableAmount = <M>(
  h: Html.H<M>,
  {
    short,
    full,
    expanded,
    onToggle,
  }: Readonly<{
    short: string;
    full: string;
    expanded: boolean;
    onToggle: NoInfer<M>;
  }>
) =>
  KitButton(h, { onPress: onToggle })
    .pipe(sx([styles.root, hitAreaStyles.coarse]))
    .children(expanded ? full : short);

const styles = stylex.create({
  root: {
    margin: 0,
    padding: 0,
    borderRadius: radius.badge,
    borderStyle: "none",
    backgroundColor: "transparent",
    color: "inherit",
    cursor: "pointer",
    fontFamily: "inherit",
    fontSize: "inherit",
    fontWeight: "inherit",
    lineHeight: "inherit",
    outlineColor: color.focusRing,
    outlineOffset: focusRing.offset,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: focusRing.width,
    textAlign: "inherit",
  },
});
