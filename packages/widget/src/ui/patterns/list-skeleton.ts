import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { Skeleton } from "../components/skeleton.ts";
import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";

const rowKeys = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

/**
 * Stand-in rows for a list of `card` `ListRow`s that is loading, such as
 * positions or activity: each row an avatar, a title and a caption line and
 * a trailing value, at a loaded row's height, so the list keeps its place.
 * The list says it is busy; the rows are decorative.
 */
export const ListSkeleton = <M>(
  h: Html.H<M>,
  {
    rows = 5,
    label,
    testId,
  }: Readonly<{
    /** How many rows, at most eight. */
    rows?: number;
    /** Says what is loading, such as "Loading positions". */
    label: string;
    /** Renders as the list's `data-testid`. */
    testId?: string | undefined;
  }>
) =>
  h.div
    .attrs({ role: "status", "aria-busy": "true", "data-testid": testId })
    .pipe(sx(styles.list))
    .children(
      VisuallyHidden(h).children(label),
      ...rowKeys.slice(0, rows).map((key) =>
        h.div
          .key(key)
          .attr("aria-hidden", "true")
          .pipe(sx(styles.row))
          .children(
            Skeleton(h, { shape: "circle", size: "md" }),
            h.div
              .pipe(sx(styles.lines))
              .children(
                Skeleton(h, { shape: "line", width: "half" }),
                Skeleton(h, { shape: "line", width: "quarter" })
              ),
            h.div
              .pipe(sx(styles.trailing))
              .children(Skeleton(h, { shape: "line", width: "full" }))
          )
      )
    );

const styles = stylex.create({
  list: { gap: space[8], display: "flex", flexDirection: "column" },
  // A `card` ListRow's box.
  row: {
    borderRadius: radius.control,
    gap: space[12],
    paddingBlock: space[12],
    paddingInline: space[12],
    alignItems: "center",
    backgroundColor: color.surface,
    display: "flex",
  },
  lines: {
    gap: space[4],
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
  trailing: { flexBasis: "20%", flexShrink: 0 },
});
