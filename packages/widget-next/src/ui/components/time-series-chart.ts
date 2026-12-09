import * as stylex from "@stylexjs/stylex";
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { chartHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { Skeleton } from "./skeleton.ts";
import { Spinner } from "./spinner.ts";
import type { TimeSeriesPlotProps } from "./time-series-plot.ts";

/**
 * The drawing, from a chunk of its own: `d3-shape` loads with the first
 * chart that has points to draw, so a host that never shows one never
 * downloads it.
 */
const TimeSeriesPlot = Component.lazy("TimeSeriesPlot", () =>
  import("./time-series-plot.ts").then((module) => module.TimeSeriesPlot)
);

export type TimeSeriesChartOptions = TimeSeriesPlotProps &
  Readonly<{
    /** Tells two charts under one parent apart. */
    key?: string;
    /** Names the chart, such as "Reward rate history". */
    label: string;
    /**
     * A note under the plot, such as "Data to Sep 16" when the data stops
     * before the time axis ends.
     */
    caption?: string;
    /**
     * Without points, a skeleton stands in for the chart; with points, the
     * chart dims under a spinner while new ones load.
     */
    loading?: boolean;
    /** Shown when there are fewer than two points to draw. */
    emptyLabel: string;
  }>;

/**
 * A line over a soft area for values sampled through time, such as a
 * reward-rate or TVL history, with round value ticks, a time axis over the
 * whole selected range, the latest point marked and labelled, and a hint for
 * the hovered point. It takes no focus. Its height never changes, with or
 * without a caption, so switching ranges never moves what follows it. Until
 * its drawing loads, a skeleton holds the plot's place.
 */
export const TimeSeriesChart = <M>(
  h: Html.H<M>,
  {
    key,
    label,
    data,
    valueAxis,
    timeAxis,
    latestLabel,
    caption,
    loading = false,
    emptyLabel,
  }: TimeSeriesChartOptions
) => {
  if (data.length < 2) {
    // The empty message is text a screen reader must reach, so that frame is
    // a named figure; an image would hide it as a presentational child.
    return loading
      ? h.div
          .attrs({ role: "img", "aria-label": label, "aria-busy": "true" })
          .pipe(sx(styles.frame))
          .children(Skeleton(h, { shape: "rect", height: "fill" }))
      : h.figure
          .attr("aria-label", label)
          .pipe(sx([styles.frame, styles.empty]))
          .children(Text(h, { tone: "muted" }).children(emptyLabel));
  }
  return h.div
    .attrs({
      role: "img",
      "aria-label": label,
      "aria-busy": loading ? "true" : "false",
    })
    .pipe(sx([styles.frame, styles.stack]))
    .children(
      h.div.pipe(sx([styles.plot, loading && styles.dimmed])).children(
        TimeSeriesPlot(h, {
          ...(key === undefined ? {} : { key }),
          props: {
            data,
            valueAxis,
            timeAxis,
            ...(latestLabel === undefined ? {} : { latestLabel }),
          },
          fallback: () => Skeleton(h, { shape: "rect", height: "fill" }),
        })
      ),
      caption !== undefined &&
        h.span
          .pipe(sx(styles.caption))
          .children(
            Text(h, { variant: "caption", tone: "muted" }).children(caption)
          ),
      loading &&
        h.span
          .pipe(sx(styles.spinner))
          .children(Spinner(h, { size: "sm", tone: "muted" }))
    );
};

const styles = stylex.create({
  frame: {
    position: "relative",
    height: chartHeight.md,
    width: "100%",
  },
  stack: {
    gap: space[4],
    display: "flex",
    flexDirection: "column",
  },
  empty: {
    margin: 0,
    alignItems: "center",
    display: "flex",
    justifyContent: "center",
  },
  plot: {
    flexGrow: 1,
    opacity: 1,
    minHeight: 0,
    width: "100%",
  },
  dimmed: { opacity: 0.5 },
  caption: {
    display: "flex",
    justifyContent: "flex-end",
  },
  spinner: {
    insetInlineEnd: space[8],
    position: "absolute",
    top: space[8],
  },
});
