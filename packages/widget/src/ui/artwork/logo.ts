import type { Html } from "effect/ui/html";

import {
  type MarkSize,
  markLabel,
  markSizeStyles,
  markStyles,
} from "../primitives/svg-mark.ts";
import { sx } from "../sx.ts";

/**
 * The StakeKit logo, in its brand gradient. Artwork keeps its own colors, so
 * it is exempt from the Color Role rules and never themed. `id` names its
 * gradient and clip path, unique within the shadow root it renders in.
 * The old logo's faint inner highlight is a filter, which Effect UI's SVG
 * vocabulary has no primitives for; the mark draws without it.
 */
export const Logo = <M>(
  h: Html.H<M>,
  {
    id = "sk-logo",
    size = "sm",
    label,
  }: Readonly<{
    id?: string;
    size?: Exclude<MarkSize, "xl">;
    /** Names the logo; unset, it is decorative. */
    label?: string;
  }> = {}
) =>
  h.svg
    .attrs({
      ...markLabel(label),
      viewBox: "0 0 17 16",
      fill: "none",
    })
    .pipe(sx([markStyles.root, markSizeStyles[size]]))
    .children(
      h.g.attr("clip-path", `url(#${id}-clip)`).children(
        h.path.attrs({
          fill: `url(#${id}-fill)`,
          d: "M13.573 6.92c.028-2.343.043-3.515-.703-4.17-.747-.657-1.905-.491-4.222-.16l-3.065.439a1.142 1.142 0 1 0 .395 2.248l1.952-.405c.702-.146 1.053-.218 1.205-.126.14.086.223.24.216.405-.008.178-.264.429-.776.93L6.787 7.834c-.423.414-.634.621-.737.804-.375.671-.169 1.52.474 1.943.175.116.458.203 1.024.377.177.054.265.081.32.117.198.132.26.396.14.603-.032.056-.1.12-.234.246l-1.93 1.825a1.232 1.232 0 1 0 1.814 1.654l2.104-2.696c.645-.826.967-1.239.944-1.659a1.122 1.122 0 0 0-.12-.444c-.189-.375-.675-.573-1.646-.967-.344-.14-.516-.21-.576-.34a.361.361 0 0 1-.032-.153c0-.144.13-.278.387-.545l1.604-1.665c.413-.428.619-.642.779-.662a.456.456 0 0 1 .44.207c.086.135.054.431-.01 1.022l-.218 1.996a1.115 1.115 0 1 0 2.226.137l.033-2.714Z",
        })
      ),
      h.defs.children(
        h.linearGradient
          .attrs({
            id: `${id}-fill`,
            x1: "11.651",
            x2: "4.464",
            y1: "2.55",
            y2: "16.736",
            gradientUnits: "userSpaceOnUse",
          })
          .children(
            h.stop.attrs({ offset: "0.052", "stop-color": "#FFC21B" }),
            h.stop.attrs({ offset: "0.234", "stop-color": "#B1A5B9" }),
            h.stop.attrs({ offset: "0.385", "stop-color": "#F46FC8" }),
            h.stop.attrs({ offset: "0.797", "stop-color": "#FF5F25" }),
            h.stop.attrs({ offset: "1", "stop-color": "#6D05F3" })
          ),
        h.clipPath
          .attr("id", `${id}-clip`)
          .children(h.path.attrs({ fill: "#fff", d: "M.935.975h16v15h-16z" }))
      )
    );
