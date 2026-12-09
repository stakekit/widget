import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { columnsStyles, gapStyles, type Space } from "../primitives/layout.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { space } from "../tokens/space.stylex.ts";
import { Card } from "./card.ts";

export type MetricOptions<M> = Readonly<{
  label: string;
  /** The formatted figure, or an `ExpandableAmount`. */
  value: View.Input<M>;
  /** Context under the value, such as its fiat equivalent. */
  caption?: View.Input<M>;
  /**
   * `success` is for positive rates and claimable amounts only; `warning`
   * and `danger` mark a risk figure, such as a health factor near liquidation.
   */
  valueTone?: "default" | "success" | "warning" | "danger";
  /** `lead` heads a compact summary: the value in the `title` role. */
  size?: "default" | "lead";
  /** Rendered as `data-testid`, for tests and hosts that locate the metric. */
  testId?: string | undefined;
}>;

const drawMetric = <M>(
  h: Html.H<M>,
  grouped: boolean,
  {
    label,
    value,
    caption,
    valueTone = "default",
    size = "default",
    testId,
  }: MetricOptions<M>
) =>
  h.div
    .attr("data-testid", testId)
    .pipe(sx(styles.root))
    .children(
      h
        .el(grouped ? "dt" : "div")
        .pipe(sx(styles.part))
        .children(Text(h, { variant: "label", tone: "muted" }).children(label)),
      h
        .el(grouped ? "dd" : "div")
        .pipe(sx([styles.part, styles.value]))
        .children(
          Text(h, {
            variant: size === "lead" ? "title" : "metric",
            as: "span",
            numeric: true,
            tone: valueTone,
          }).children(value),
          caption !== undefined &&
            Text(h, { variant: "caption", tone: "muted" }).children(caption)
        )
    );

/**
 * A labelled figure: the label above a neutral value, with an optional
 * caption. `lead` heads a compact summary, such as a portfolio's total value
 * beside its smaller metrics: its value takes the `title` role, in tabular
 * figures. In a `MetricGroup` it is a term and its description.
 */
export const Metric = <M>(h: Html.H<M>, options: MetricOptions<M>) =>
  drawMetric(h, false, options);

/**
 * Metrics side by side: as many columns as fit (`metrics`), or a fixed count.
 * Screen readers read each metric as a term and its description. `framed`
 * sets them in one filled card, the block a details pane leads with.
 */
export const MetricGroup = <M>(
  h: Html.H<M>,
  {
    metrics,
    columns = "metrics",
    gap = 16,
    framed = false,
  }: Readonly<{
    metrics: ReadonlyArray<MetricOptions<M>>;
    columns?: 1 | 2 | 3 | 4 | "metrics";
    gap?: Space;
    framed?: boolean;
  }>
) => {
  const group = h.dl
    .pipe(sx([styles.group, columnsStyles(columns), gapStyles[gap]]))
    .children(...metrics.map((metric) => drawMetric(h, true, metric)));
  return framed ? Card(h, { padding: 16 }).children(group) : group;
};

const styles = stylex.create({
  root: {
    gap: space[4],
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  part: { margin: 0 },
  value: { display: "flex", flexDirection: "column" },
  group: { margin: 0, display: "grid" },
});
