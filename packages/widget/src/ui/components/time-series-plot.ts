/**
 * The drawing behind `TimeSeriesChart`: a module of its own, loaded with
 * the first chart that has points to draw, so `d3-shape` loads only then.
 * Only `time-series-chart.ts` imports it, lazily.
 */
import * as stylex from "@stylexjs/stylex";
import { area, curveMonotoneX, line } from "d3-shape";
import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { font, fontSize, fontWeight } from "../tokens/typography.stylex.ts";
import { focusRingStyles } from "./focus-ring.ts";

/**
 * One sample: `time` in epoch milliseconds, and how the hint over it reads,
 * such as "1.62%" on "Sep 22, 2026".
 */
export const TimeSeriesPoint = Schema.Struct({
  time: Schema.Number,
  value: Schema.Number,
  valueText: Schema.String,
  timeText: Schema.String,
});

export type TimeSeriesPoint = typeof TimeSeriesPoint.Type;

/** An axis's ticks and their labels, one each. */
const TimeSeriesAxis = Schema.Struct({
  /** Lowest or earliest first; the axis spans the first to the last. */
  ticks: Schema.Array(Schema.Number),
  labels: Schema.Array(Schema.String),
});

type TimeSeriesAxis = typeof TimeSeriesAxis.Type;

export const TimeSeriesPlotProps = Schema.Struct({
  /** Names the plot, such as "Reward rate history". */
  label: Schema.String,
  data: Schema.Array(TimeSeriesPoint),
  /**
   * The value axis, such as "1.5% / 1.6% / 1.7%": round ticks the Feature
   * labels together, in one precision.
   */
  valueAxis: TimeSeriesAxis,
  /**
   * The time axis: it spans the selected range even where the data starts
   * late or stops early, such as "Aug 8 / Sep 22 / Nov 6".
   */
  timeAxis: TimeSeriesAxis,
  /** Labels the latest point beside its dot, such as "883.29 ETH". */
  latestLabel: Schema.optional(Schema.String),
});

export type TimeSeriesPlotProps = typeof TimeSeriesPlotProps.Type;

/** The plot's size in pixels and the hovered point, which the mount reports. */
const PlotFrame = Schema.Struct({
  width: Schema.Number,
  height: Schema.Number,
  /** The widest value label, as drawn; null until the drawing is. */
  labelWidth: Schema.NullOr(Schema.Number),
  hovered: Schema.NullOr(Schema.Number),
});

type PlotFrame = typeof PlotFrame.Type;

/**
 * Room above the top value tick and beside the edge time ticks, so their
 * labels sit inside the drawing; the time axis's band under the plot; and the
 * gap between the plot and the value labels at its end.
 */
const margin = { top: 8, inline: 2, timeBand: 20, valueGap: 8 } as const;

/** The latest point's dot and the gap between it and its label. */
const latestDotRadius = 4;
const latestLabelGap = 8;
/** A label within this fraction of the plot's top or bottom edge flips. */
const latestLabelEdge = 0.2;

/** Strokes: the grid and cursor dashes, the line, the label's halo. */
const chartStroke = { dash: "3 3", line: 2, labelHalo: 4 } as const;

/** Where the hint sits from the hovered point, clear of the line. */
const hintOffset = { x: 12, y: 16 } as const;

type Geometry = Readonly<{
  x: (time: number) => number;
  y: (value: number) => number;
  plotRight: number;
  plotBottom: number;
}>;

/** Places times and values on the plot of a `width` by `height` frame. */
const plotGeometry = (
  { valueAxis, timeAxis, data }: TimeSeriesPlotProps,
  { width, height, labelWidth }: Omit<PlotFrame, "hovered">
): Geometry => {
  const first = timeAxis.ticks[0] ?? data[0]?.time ?? 0;
  const last = timeAxis.ticks.at(-1) ?? data.at(-1)?.time ?? first;
  const low = valueAxis.ticks[0] ?? Math.min(...data.map(({ value }) => value));
  const high =
    valueAxis.ticks.at(-1) ?? Math.max(...data.map(({ value }) => value));
  const plotRight = Math.max(
    margin.inline,
    width - (labelWidth ?? 0) - margin.valueGap
  );
  const plotBottom = Math.max(margin.top, height - margin.timeBand);
  const span = (from: number, to: number) => (to === from ? 1 : to - from);
  return {
    x: (time) =>
      margin.inline +
      ((time - first) / span(first, last)) * (plotRight - margin.inline),
    y: (value) =>
      margin.top +
      ((high - value) / span(low, high)) * (plotBottom - margin.top),
    plotRight,
    plotBottom,
  };
};

/**
 * The latest point's label goes where the line is not: below the dot when
 * the line falls into it, above when it rises, and away from the plot's top
 * or bottom edge when the dot sits near one.
 */
const isLabelBelow = ({
  latest,
  previous,
  low,
  high,
}: Readonly<{
  latest: number;
  previous: number;
  low: number;
  high: number;
}>) => {
  const height = high - low;
  const position = height > 0 ? (latest - low) / height : 0.5;
  if (position > 1 - latestLabelEdge) return true;
  if (position < latestLabelEdge) return false;
  return previous > latest;
};

/** The first time label hangs right of its tick, the last left, the rest center. */
const edgeAnchor = (
  time: number,
  first: number | undefined,
  last: number | undefined
) => {
  if (time === first) return "start";
  if (time === last) return "end";
  return "middle";
};

/** The point nearest `x` across the plot, by its time's place. */
const nearestIndex = (xs: ReadonlyArray<number>, x: number) =>
  xs.reduce(
    (best, candidate, index) =>
      Math.abs(candidate - x) < Math.abs((xs[best] ?? Infinity) - x)
        ? index
        : best,
    0
  );

/** Where each key moves the hovered point, from `at` among `last` + 1. */
const keyMoves: Readonly<Record<string, (at: number, last: number) => number>> =
  {
    ArrowLeft: (at) => Math.max(0, at - 1),
    ArrowDown: (at) => Math.max(0, at - 1),
    ArrowRight: (at, last) => Math.min(last, at + 1),
    ArrowUp: (at, last) => Math.min(last, at + 1),
    Home: () => 0,
    End: (_, last) => last,
  };

/**
 * Follows the frame's size and the pointer over it: the point whose time is
 * nearest the pointer is hovered, none once it leaves. A touch hovers too,
 * until the finger lifts: the focus that follows a tap opens no point. The
 * keyboard starts on the latest point and moves through the rest.
 */
const TrackPlot = Mount.makeStream(
  "TrackTimeSeriesPlot",
  { args: { xs: Schema.Array(Schema.Number) } },
  (frame: HTMLElement, initial, changes) =>
    Stream.callback<PlotFrame>((queue) =>
      Effect.gen(function* () {
        let xs = initial.xs;
        let hovered: number | null = null;
        const report = () =>
          Queue.offerUnsafe(queue, {
            width: frame.clientWidth,
            height: frame.clientHeight,
            labelWidth:
              frame.querySelector("svg") === null
                ? null
                : Math.max(
                    0,
                    ...Array.from(
                      frame.querySelectorAll<SVGTextElement>(
                        "[data-value-label]"
                      ),
                      (label) => Math.ceil(label.getBBox().width)
                    )
                  ),
            hovered,
          });
        const hover = (next: number | null) => {
          if (next === hovered) return;
          hovered = next;
          report();
        };
        const onMove = (event: PointerEvent) => {
          const left = frame.getBoundingClientRect().left;
          hover(nearestIndex(xs, event.clientX - left));
        };
        const onLeave = () => hover(null);
        const onFocus = () => {
          if (frame.matches(":focus-visible")) hover(hovered ?? xs.length - 1);
        };
        const onKey = (event: KeyboardEvent) => {
          const move = keyMoves[event.key];
          if (
            move === undefined ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey
          )
            return;
          event.preventDefault();
          const last = xs.length - 1;
          hover(move(Math.min(hovered ?? last, last), last));
        };
        const resizes = new ResizeObserver(report);
        // The value labels, once drawn, set the room the plot leaves them.
        const drawn = new MutationObserver(report);
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            frame.addEventListener("pointermove", onMove);
            frame.addEventListener("pointerdown", onMove);
            frame.addEventListener("pointerleave", onLeave);
            frame.addEventListener("focus", onFocus);
            frame.addEventListener("blur", onLeave);
            frame.addEventListener("keydown", onKey);
            resizes.observe(frame);
            drawn.observe(frame, { childList: true, subtree: true });
          }),
          () =>
            Effect.sync(() => {
              frame.removeEventListener("pointermove", onMove);
              frame.removeEventListener("pointerdown", onMove);
              frame.removeEventListener("pointerleave", onLeave);
              frame.removeEventListener("focus", onFocus);
              frame.removeEventListener("blur", onLeave);
              frame.removeEventListener("keydown", onKey);
              resizes.disconnect();
              drawn.disconnect();
            })
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            xs = next.xs;
          })
        ).pipe(Effect.forkScoped);
      })
    )
);

const TimeSeriesPlotMessage = UiSchema.TaggedEnum({
  ChangedFrame: { frame: PlotFrame },
});

/**
 * A line over a soft area for values sampled through time, with dashed grid
 * lines at the value ticks, the value labels at the end, the time labels
 * under it (the edge ones aligned to the edges), the latest point marked
 * and labelled, and a hint for the hovered point. It takes its frame's size,
 * and shows once its value labels are measured, so the plot never shows
 * running under them. To the keyboard and assistive technology it is a slider
 * over its points, whose value reads as the hint does.
 */
export const TimeSeriesPlot = Html.component({
  name: "TimeSeriesPlot",
  props: TimeSeriesPlotProps,
  model: PlotFrame,
  message: TimeSeriesPlotMessage,
}).make({
  init: () => ({ width: 0, height: 0, labelWidth: null, hovered: null }),
  update: {
    ChangedFrame: (_, { frame }) => frame,
  },
  view: (h, frame) => {
    const props = h.props;
    const { width, height } = frame;
    const geometry = plotGeometry(props, frame);
    const { data, valueAxis, timeAxis } = props;
    const xs = data.map(({ time }) => geometry.x(time));
    const gradientId = h.id("area");
    const first = timeAxis.ticks[0];
    const last = timeAxis.ticks.at(-1);
    const latest = data.at(-1);
    const hovered = frame.hovered === null ? undefined : data[frame.hovered];
    const read = hovered ?? latest;
    const lineOf = line<TimeSeriesPoint>()
      .x(({ time }) => geometry.x(time))
      .y(({ value }) => geometry.y(value))
      .curve(curveMonotoneX);
    const areaOf = area<TimeSeriesPoint>()
      .x(({ time }) => geometry.x(time))
      .y0(geometry.plotBottom)
      .y1(({ value }) => geometry.y(value))
      .curve(curveMonotoneX);
    const below =
      latest === undefined
        ? false
        : isLabelBelow({
            latest: latest.value,
            previous: data.at(-2)?.value ?? latest.value,
            low: valueAxis.ticks[0] ?? latest.value,
            high: valueAxis.ticks.at(-1) ?? latest.value,
          });
    const drawn = width > 0 && height > 0;
    return h.div
      .attrs({
        role: "slider",
        tabindex: "0",
        "aria-label": props.label,
        "aria-valuemin": "0",
        "aria-valuemax": String(data.length - 1),
        "aria-valuenow": String(
          hovered === undefined ? data.length - 1 : frame.hovered
        ),
        "aria-valuetext": read && `${read.valueText}, ${read.timeText}`,
      })
      .pipe(sx([styles.frame, focusRingStyles.visible]))
      .onMount(
        TrackPlot({ xs }).pipe(
          Mount.map((next) =>
            TimeSeriesPlotMessage.ChangedFrame({ frame: next })
          )
        )
      )
      .children(
        drawn &&
          h.svg
            .attrs({
              width: String(width),
              height: String(height),
              viewBox: `0 0 ${String(width)} ${String(height)}`,
              "aria-hidden": "true",
              "data-testid": "time-series-plot",
            })
            .pipe(
              sx([styles.svg, frame.labelWidth === null && styles.measuring])
            )
            .children(
              h.defs(
                h.linearGradient
                  .attrs({ id: gradientId, x1: "0", x2: "0", y1: "0", y2: "1" })
                  .children(
                    h.stop.attrs({
                      offset: "0%",
                      "stop-color": color.accent,
                      "stop-opacity": "0.24",
                    }),
                    h.stop.attrs({
                      offset: "100%",
                      "stop-color": color.accent,
                      "stop-opacity": "0",
                    })
                  )
              ),
              ...valueAxis.ticks.map((tick, index) =>
                h.g.key(`value:${String(tick)}`).children(
                  h.line.attrs({
                    x1: String(margin.inline),
                    x2: String(geometry.plotRight),
                    y1: String(geometry.y(tick)),
                    y2: String(geometry.y(tick)),
                    stroke: color.border,
                    "stroke-dasharray": chartStroke.dash,
                  }),
                  // Aligned to the drawing's end, so a label stays inside it
                  // even while a new one waits to be measured.
                  h.svgText
                    .attrs({
                      x: String(width),
                      y: String(geometry.y(tick)),
                      "dominant-baseline": "middle",
                      "text-anchor": "end",
                      "data-value-label": "",
                    })
                    .pipe(sx(styles.tick))
                    .children(valueAxis.labels[index] ?? "")
                )
              ),
              ...timeAxis.ticks.map((tick, index) =>
                h.svgText
                  .key(`time:${String(tick)}`)
                  .attrs({
                    x: String(geometry.x(tick)),
                    y: String(height),
                    "text-anchor": edgeAnchor(tick, first, last),
                  })
                  .pipe(sx(styles.tick))
                  .children(timeAxis.labels[index] ?? "")
              ),
              h.path.attrs({
                d: areaOf(data) ?? "",
                fill: `url(#${gradientId})`,
              }),
              h.path.attrs({
                d: lineOf(data) ?? "",
                fill: "none",
                stroke: color.accent,
                "stroke-width": String(chartStroke.line),
                "stroke-linecap": "round",
                "stroke-linejoin": "round",
                "data-testid": "time-series-line",
              }),
              hovered !== undefined &&
                h.g.children(
                  h.line.attrs({
                    x1: String(geometry.x(hovered.time)),
                    x2: String(geometry.x(hovered.time)),
                    y1: String(margin.top),
                    y2: String(geometry.plotBottom),
                    stroke: color.borderStrong,
                    "stroke-dasharray": chartStroke.dash,
                  }),
                  h.circle.attrs({
                    cx: String(geometry.x(hovered.time)),
                    cy: String(geometry.y(hovered.value)),
                    r: String(latestDotRadius),
                    fill: color.accent,
                    stroke: color.background,
                  })
                ),
              latest !== undefined &&
                h.g.attr("data-testid", "time-series-latest").children(
                  h.circle.attrs({
                    cx: String(geometry.x(latest.time)),
                    cy: String(geometry.y(latest.value)),
                    r: String(latestDotRadius),
                    fill: color.accent,
                    stroke: color.background,
                    "stroke-width": String(chartStroke.line),
                  }),
                  props.latestLabel !== undefined &&
                    h.svgText
                      .attrs({
                        x: String(geometry.x(latest.time) - latestLabelGap),
                        y: String(
                          geometry.y(latest.value) +
                            (below ? latestLabelGap : -latestLabelGap)
                        ),
                        "dominant-baseline": below ? "hanging" : "alphabetic",
                        "text-anchor": "end",
                        "paint-order": "stroke",
                        stroke: color.background,
                        "stroke-width": String(chartStroke.labelHalo),
                        "stroke-linejoin": "round",
                      })
                      .pipe(sx(styles.latestLabel))
                      .children(props.latestLabel)
                )
            ),
        hovered !== undefined &&
          h.div
            .attr("data-testid", "time-series-hint")
            .pipe(
              sx([
                styles.hint,
                hintPosition.at(
                  Math.min(
                    geometry.x(hovered.time) + hintOffset.x,
                    Math.max(0, width - 120)
                  ),
                  Math.max(0, geometry.y(hovered.value) - hintOffset.y - 40)
                ),
              ])
            )
            .children(
              Text(h, { weight: "medium", numeric: true }).children(
                hovered.valueText
              ),
              Text(h, { variant: "caption", tone: "muted" }).children(
                hovered.timeText
              )
            )
      );
  },
});

const styles = stylex.create({
  frame: { position: "relative", height: "100%", width: "100%" },
  svg: { overflow: "visible", display: "block" },
  measuring: { visibility: "hidden" },
  tick: {
    fill: color.textMuted,
    fontFamily: font.figure,
    fontSize: fontSize.caption,
    fontVariantNumeric: "tabular-nums",
  },
  latestLabel: {
    fill: color.text,
    fontFamily: font.figure,
    fontSize: fontSize.caption,
    fontVariantNumeric: "tabular-nums",
    fontWeight: fontWeight.medium,
  },
  hint: {
    borderColor: color.border,
    borderRadius: radius.control,
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    gap: space[2],
    paddingBlock: space[8],
    paddingInline: space[12],
    backgroundColor: color.surfaceRaised,
    boxShadow: elevation.overlay,
    display: "flex",
    flexDirection: "column",
    pointerEvents: "none",
    position: "absolute",
    whiteSpace: "nowrap",
  },
});

const hintPosition = stylex.create({
  at: (left: number, top: number) => ({
    left: `${String(left)}px`,
    top: `${String(top)}px`,
  }),
});
