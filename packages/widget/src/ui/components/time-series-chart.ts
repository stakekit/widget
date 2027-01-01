import * as stylex from "@stylexjs/stylex";
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

import { LoadingRegion } from "../patterns/loading-region.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { chartHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { BusyPresentation } from "./delayed-busy.ts";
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

export type TimeSeriesChartOptions =
  | Readonly<{ loading: true; label?: string }>
  | (TimeSeriesPlotProps &
      Readonly<{
        /** Tells two charts under one parent apart. */
        key?: string;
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
        /** A different selection earns its own refresh delay without remounting the plot. */
        refreshKey?: string;
      }>);

/**
 * A line over a soft area for values sampled through time, such as a
 * reward-rate or TVL history, with round value ticks, a time axis over the
 * whole selected range, the latest point marked and labelled, and a hint for
 * the hovered point, which arrow keys move once the plot has focus. A skeleton
 * holds the plot's exact height until it loads. With too few points it
 * collapses; the caller offers another range.
 */
export const TimeSeriesChart = <M>(
  h: Html.H<M>,
  options: TimeSeriesChartOptions
) => {
  const { label, loading = false } = options;
  const placeholder = () =>
    h.div
      .attrs({
        role: label === undefined ? undefined : "img",
        "aria-label": label,
        "aria-busy": label === undefined ? undefined : "true",
      })
      .pipe(sx(styles.frame))
      .children(Skeleton(h, { shape: "rect", height: "fill" }));
  // A shape inside an enclosing details placeholder has no wait of its own.
  if (!("data" in options)) return placeholder();
  const {
    key = "chart",
    data,
    valueAxis,
    timeAxis,
    latestLabel,
    caption,
    refreshKey = key,
  } = options;
  return LoadingRegion(h, {
    key,
    loading: data.length < 2 && loading,
    placeholder,
    content: () =>
      data.length < 2
        ? null
        : BusyPresentation(h, {
            key: `${key}-refresh`,
            props: { key: refreshKey, busy: loading, mode: "refresh" },
            view: ({ shown }) =>
              h.div
                .attrs({
                  role: "group",
                  "aria-label": label,
                  "aria-busy": shown ? "true" : "false",
                })
                .pipe(sx([styles.frame, styles.stack]))
                .children(
                  h.div
                    .pipe(sx([styles.plot, shown && styles.dimmed]))
                    .children(
                      TimeSeriesPlot(h, {
                        key,
                        props: {
                          label: options.label,
                          data,
                          valueAxis,
                          timeAxis,
                          ...(latestLabel === undefined ? {} : { latestLabel }),
                        },
                        fallback: () =>
                          Skeleton(h, { shape: "rect", height: "fill" }),
                      })
                    ),
                  caption !== undefined &&
                    h.span
                      .pipe(sx(styles.caption))
                      .children(
                        Text(h, { variant: "caption", tone: "muted" }).children(
                          caption
                        )
                      ),
                  shown &&
                    h.span
                      .pipe(sx(styles.spinner))
                      .children(Spinner(h, { size: "sm", tone: "muted" }))
                ),
          }),
  });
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
  plot: {
    flexGrow: 1,
    opacity: 1,
    minHeight: 0,
    width: "100%",
  },
  dimmed: { opacity: 0.8 },
  caption: {
    display: "flex",
    justifyContent: "flex-end",
  },
  spinner: {
    insetInlineStart: space[8],
    position: "absolute",
    top: space[8],
  },
});
