import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import {
  type FixedIconName,
  type GlyphShape,
  glyphs,
  glyphViewBox,
} from "../icons/glyphs.ts";
import { sx } from "../sx.ts";
import {
  type MarkSize,
  markLabel,
  markSizeStyles,
  markStyles,
} from "./svg-mark.ts";
import { type TextTone, textToneStyles } from "./text-tone.ts";

/** The way `ArrowIcon` points. */
type ArrowDirection = "down" | "up" | "left" | "right";

type CommonOptions = Readonly<{
  /** 16, 20, 24 or, for an icon that illustrates, 32px. */
  size?: MarkSize;
  /** Meaning through color. Unset draws in the surrounding text color. */
  tone?: TextTone;
  /** Names the icon for assistive technology. Unset, the icon is decorative and hidden. */
  label?: string | undefined;
}>;

export type IconOptions = CommonOptions &
  (
    | Readonly<{ name: "ArrowIcon"; direction: ArrowDirection }>
    | Readonly<{ name: FixedIconName; direction?: never }>
  );

/**
 * The stroke width, in units of the glyphs' 24-unit grid, that draws a 1.5px
 * line at each size, so every icon keeps one stroke whatever its size.
 */
const strokeWidths = {
  sm: "2.25",
  md: "1.8",
  lg: "1.5",
  xl: "1.125",
} as const satisfies Record<MarkSize, string>;

/** The radius of a status mark's filled dot, on the glyph grid. */
const dotRadius = "1.25";

const shape = <M>(h: Html.H<M>, glyph: GlyphShape) => {
  if ("path" in glyph) return h.path.attr("d", glyph.path);
  if ("filledPath" in glyph) {
    return h.path.attrs({
      d: glyph.filledPath,
      fill: "currentColor",
      stroke: "none",
    });
  }
  if ("circle" in glyph) {
    const [cx, cy, r] = glyph.circle;
    return h.circle.attrs({ cx: String(cx), cy: String(cy), r: String(r) });
  }
  if ("dot" in glyph) {
    const [cx, cy] = glyph.dot;
    return h.circle.attrs({
      cx: String(cx),
      cy: String(cy),
      r: dotRadius,
      fill: "currentColor",
      stroke: "none",
    });
  }
  const [x, y, width, height, rx] = glyph.rect;
  return h.rect.attrs({
    x: String(x),
    y: String(y),
    width: String(width),
    height: String(height),
    rx: String(rx),
  });
};

/** One named icon from the Design System's set. */
export const Icon = <M>(
  h: Html.H<M>,
  { name, direction, size = "md", tone, label }: IconOptions
) => {
  const shapes: ReadonlyArray<GlyphShape> = glyphs[name];
  return h.svg
    .attrs({
      ...markLabel(label),
      viewBox: glyphViewBox,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": strokeWidths[size],
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
    .pipe(
      sx([
        markStyles.root,
        markSizeStyles[size],
        tone && textToneStyles[tone],
        direction && directionStyles[direction],
      ])
    )
    .children(shapes.map((glyph) => shape(h, glyph)));
};

const directionStyles = stylex.create({
  down: { transform: "none" },
  up: { transform: "rotate(180deg)" },
  left: { transform: "rotate(90deg)" },
  right: { transform: "rotate(-90deg)" },
});
