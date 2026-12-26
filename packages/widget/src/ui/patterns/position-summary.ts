import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Badge } from "../components/badge.ts";
import { Card } from "../components/card.ts";
import { type DetailItem, DetailRows } from "../components/detail-list.ts";
import { Divider } from "../components/divider.ts";
import { Skeleton } from "../components/skeleton.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { container } from "../tokens/container.stylex.ts";
import { space } from "../tokens/space.stylex.ts";

type PositionSummaryMetric = Readonly<{
  label: string;
  /** The formatted figure, such as "$2,100.00" or "1.42". */
  value: string;
  /**
   * `warning` and `danger` mark a risk figure, such as a health factor near
   * liquidation.
   */
  tone?: "default" | "success" | "muted" | "warning" | "danger";
}>;

/**
 * The block a position's page leads with: what the position is worth as the
 * hero figure, its token amount under it, an optional badge beside it, a few
 * side figures, and label-value rows under a divider. From `sm` the hero
 * sits left and the side figures right on one row; narrower they stack.
 * Screen readers read each figure as a term and its description.
 */
export const PositionSummary = <M>(
  h: Html.H<M>,
  {
    label,
    value,
    subvalue,
    badge,
    badgeTone = "success",
    metrics = [],
    rows = [],
    content,
    loading = false,
    testId,
  }: Readonly<{
    /** What the card sums up, such as "Your position". */
    label: string;
    /** The hero figure, already formatted, such as "$0.23". */
    value: string;
    /** The figure under the hero, such as the token amount "0.2331 USDC". */
    subvalue?: string | undefined;
    /**
     * A property of the whole position beside the hero, such as its reward
     * rate "4.06% APY", in `success`.
     */
    badge?: string | undefined;
    /** The badge warns instead, such as "Not earning". */
    badgeTone?: "success" | "warning";
    /** Side figures beside the hero, such as a borrow position's debt. */
    metrics?: ReadonlyArray<PositionSummaryMetric>;
    /**
     * Label-value rows under a divider, such as what the position earned and
     * is projected to earn.
     */
    rows?: ReadonlyArray<DetailItem<M>>;
    /** Extra content under the figures, such as an LTV `Meter`. */
    content?: View.Input<M>;
    /** A placeholder in the same shape while the position loads. */
    loading?: boolean;
    /** Renders as the card's `data-testid`. */
    testId?: string | undefined;
  }>
) =>
  Card(h, { padding: 16, testId }).children(
    Stack(h, { gap: 16 })
      .attr("aria-busy", loading ? "true" : undefined)
      .children(
        h.div.pipe(sx(styles.top)).children(
          h.dl.pipe(sx(styles.figures)).children(
            h.div.pipe(sx(styles.hero)).children(
              h.dt
                .pipe(sx(styles.part))
                .children(
                  Text(h, { variant: "label", tone: "muted" }).children(label)
                ),
              h.dd.pipe(sx([styles.part, styles.column])).children(
                ...(loading
                  ? [
                      Skeleton(h, {
                        shape: "line",
                        variant: "title",
                        width: "half",
                      }),
                      Skeleton(h, {
                        shape: "line",
                        variant: "caption",
                        width: "quarter",
                      }),
                    ]
                  : [
                      Text(h, {
                        variant: "title",
                        as: "span",
                        numeric: true,
                        breakAnywhere: true,
                      }).children(value),
                      subvalue !== undefined &&
                        Text(h, {
                          variant: "caption",
                          tone: "muted",
                          numeric: true,
                          breakAnywhere: true,
                        }).children(subvalue),
                    ])
              )
            ),
            ...metrics.map((metric) =>
              h.div
                .key(metric.label)
                .pipe(sx(styles.metric))
                .children(
                  h.dt
                    .pipe(sx(styles.part))
                    .children(
                      Text(h, { variant: "label", tone: "muted" }).children(
                        metric.label
                      )
                    ),
                  h.dd.pipe(sx(styles.part)).children(
                    loading
                      ? Skeleton(h, {
                          shape: "line",
                          variant: "metric",
                          width: "full",
                        })
                      : Text(h, {
                          variant: "metric",
                          as: "span",
                          numeric: true,
                          tone: metric.tone ?? "default",
                        }).children(metric.value)
                  )
                )
            )
          ),
          badge !== undefined &&
            !loading &&
            Badge(h, { label: badge, tone: badgeTone, variant: "outline" })
        ),
        rows.length > 0 && !loading && Divider(h),
        rows.length > 0 && !loading && DetailRows(h, { rows }),
        content
      )
  );

// Each figure is a direct group of the list, so screen readers pair its
// term and description. Below `sm` the hero takes its own line and the
// side figures wrap under it; from `sm` they share the row, the hero
// growing so the figures sit right. A badge sits at the top's end.
const styles = stylex.create({
  top: {
    gap: space[12],
    alignItems: "flex-start",
    display: "flex",
    minWidth: 0,
  },
  figures: {
    margin: 0,
    gap: space[16],
    alignItems: "flex-start",
    display: "flex",
    flexGrow: 1,
    flexWrap: "wrap",
    minWidth: 0,
  },
  hero: {
    gap: space[4],
    display: "flex",
    flexBasis: { default: "100%", [container.sm]: 0 },
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
  column: { display: "flex", flexDirection: "column" },
  metric: {
    gap: space[4],
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
    textAlign: { default: "start", [container.sm]: "end" },
    minWidth: space[64],
  },
  part: { margin: 0 },
});
