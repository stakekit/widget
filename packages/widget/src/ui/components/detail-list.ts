import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { space } from "../tokens/space.stylex.ts";
import { Avatar } from "./avatar.ts";
import { CopyButton } from "./copy-button.ts";
import { Meter } from "./meter.ts";
import { Skeleton } from "./skeleton.ts";

/** The value as a gauge under the row, such as loan to value. */
type DetailRowMeter = Readonly<{
  value: number;
  min?: number;
  max?: number;
  /** The value as the user reads it, such as "62%". */
  valueText: string;
  /** A point on the scale, such as max LTV; it reads out with the value. */
  marker?: Readonly<{ value: number; label: string }>;
}>;

// A meter takes the row's tone; an untoned or muted row's meter is accent.
const meterTone = {
  default: "accent",
  muted: "accent",
  success: "success",
  warning: "warning",
  danger: "danger",
} as const;

/**
 * The value's text tone, such as `danger` for a value at risk, `success` for
 * an amount the user can claim or `muted` for an estimate.
 */
type DetailRowTone = "default" | "muted" | "success" | "warning" | "danger";

type Copyable = Readonly<{
  /** What is copied, in full, whatever the row shows. */
  value: string;
  /** Names the copy button, such as "Copy address". */
  label: string;
  /** Announced once copied, such as "Copied". */
  copiedLabel: string;
}>;

/**
 * The logo of what the value names, such as a network's, a token's or a
 * provider's; it is decorative, as the value names it.
 */
type DetailRowLogo = Readonly<{
  /** The logo's URL; unset or failing, the name's initials show. */
  src?: string | undefined;
  name: string;
  /** `square` for a validator's logo. */
  shape?: "round" | "square";
}>;

type DetailRowCommon<M> = Readonly<{
  label: string;
  /** Give a long comparison its own line rather than truncating the result. */
  wrap?: boolean | undefined;
  /** Context under the value, such as its fiat equivalent. */
  caption?: string | undefined;
  /**
   * An info button beside the label that explains the figure: the caller's
   * `InfoTip`.
   */
  info?: View.Input<M>;
  logo?: DetailRowLogo | undefined;
  tone?: DetailRowTone | undefined;
  meter?: DetailRowMeter | undefined;
  /** Renders as the row's `data-testid`. */
  testId?: string | undefined;
}>;

export type DetailRowOptions<M> = DetailRowCommon<M> &
  Readonly<{
    /** The formatted value, or a part such as a `Badge` or `ExpandableAmount`. */
    value: View.Input<M>;
    copyable?: Copyable | undefined;
  }>;

/** Label-value rows, such as a position's or a transaction's details. */
export const DetailList = <M>(h: Html.H<M>) => h.dl.pipe(sx(styles.list));

/**
 * One row of a `DetailList`: the label, and the value at the end. With
 * `copyable` a button beside the value copies it and announces the outcome.
 * A `caption` under the value gives its context, such as its fiat value.
 * An `info` part beside the label explains the figure. A `logo` before the
 * value shows what it names, such as a network. A `meter` draws the value
 * as a thin gauge across the row's width, under it, in the row's tone.
 */
export const DetailRow = <M>(
  h: Html.H<M>,
  {
    label,
    value,
    caption,
    copyable,
    logo,
    info,
    tone = "default",
    meter,
    wrap = false,
    testId,
  }: DetailRowOptions<M>
) => {
  const shown = Text(h, { numeric: true, truncate: !wrap, tone }).children(
    value
  );
  return h.div
    .attr("data-testid", testId)
    .pipe(
      sx([
        styles.row,
        wrap && styles.wrap,
        meter !== undefined && styles.meterRow,
      ])
    )
    .children(
      h.dt
        .pipe(sx([styles.term, wrap && styles.wrapped]))
        .children(Text(h, { tone: "muted" }).children(label), info),
      h.dd
        .pipe(
          sx([styles.description, wrap && styles.wrapped, wrap && styles.end])
        )
        .children(
          logo &&
            Avatar(h, {
              src: logo.src,
              fallback: logo.name,
              size: "xs",
              shape: logo.shape ?? "round",
            }),
          caption === undefined
            ? shown
            : h.span.pipe(sx(styles.values)).children(
                shown,
                Text(h, {
                  variant: "caption",
                  tone: "muted",
                  numeric: true,
                }).children(caption)
              ),
          copyable &&
            CopyButton(h, { key: `copy:${label}`, props: { ...copyable } })
        ),
      // A second description of the same term: the value as a gauge.
      meter !== undefined &&
        h.dd.pipe(sx(styles.meter)).children(
          Meter(h, {
            ...meter,
            label,
            size: "compact",
            tone: meterTone[tone],
          })
        )
    );
};

/**
 * One row of `DetailRows`, as data: what a `DetailRow` shows, with a
 * formatted value or one still loading.
 */
export type DetailItem<M> = DetailRowCommon<M> &
  (
    | Readonly<{
        /** The formatted value, such as "$1.20" or "0.5%". */
        value: string;
        loading?: never;
      }>
    | Readonly<{
        /**
         * The value is still loading, such as a gas estimate: a placeholder
         * holds its place while the other rows show.
         */
        loading: true;
        value?: never;
      }>
  );

/**
 * A `DetailList` of `DetailRow`s drawn from `rows`, one per label; a value
 * still loading shows a placeholder a short figure wide. The patterns'
 * label-value rows; Features compose `DetailRow`s themselves.
 */
export const DetailRows = <M>(
  h: Html.H<M>,
  { rows }: Readonly<{ rows: ReadonlyArray<DetailItem<M>> }>
) =>
  DetailList(h).children(
    ...rows.map(({ loading, value, ...row }) =>
      DetailRow(h, {
        ...row,
        value:
          loading === true
            ? h.span
                .pipe(sx(styles.pendingValue))
                .children(Skeleton(h, { shape: "line" }))
            : value,
      })
    )
  );

const styles = stylex.create({
  list: {
    margin: 0,
    gap: space[12],
    display: "flex",
    flexDirection: "column",
  },
  row: {
    gap: space[16],
    alignItems: "center",
    display: "flex",
    justifyContent: "space-between",
    minWidth: 0,
  },
  wrap: { flexWrap: "wrap", rowGap: space[4] },
  wrapped: { overflowWrap: "anywhere", maxWidth: "100%" },
  end: { marginInlineStart: "auto" },
  // The gauge spans the row under the label and value.
  meterRow: {
    columnGap: space[16],
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    rowGap: space[6],
  },
  meter: { margin: 0, gridColumnEnd: "-1", gridColumnStart: "1" },
  term: {
    margin: 0,
    gap: space[4],
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
  },
  description: {
    margin: 0,
    gap: space[4],
    alignItems: "center",
    display: "flex",
    justifyContent: "flex-end",
    textAlign: "end",
    minWidth: 0,
  },
  values: {
    alignItems: "flex-end",
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  // The value's width is unknown while it loads; a short figure's stands in.
  pendingValue: { display: "block", width: space[64] },
});
