import * as stylex from "@stylexjs/stylex";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { DisplayPreferences } from "../theme/display-preferences.ts";
import { countDuration, motionEasing } from "../tokens/motion-timing.ts";

/**
 * The longest frame a count advances by: a hidden tab gets no frames, and
 * the first one after it returns covers the whole time away.
 */
const longestFrame = 100;

const TweenModel = Schema.Struct({
  /** The value the count started from. */
  from: Schema.Number,
  /** The value it counts to. */
  to: Schema.Number,
  /** How far into the count, in ms; `null` at rest, showing `to`. */
  elapsed: Schema.NullOr(Schema.Number),
});
type TweenModel = typeof TweenModel.Type;

const TweenMessage = UiSchema.TaggedEnum({
  ChangedValue: { value: Schema.Number },
  TickedFrame: { delta: Schema.Number },
});

const shownOf = ({ from, to, elapsed }: TweenModel) =>
  elapsed === null
    ? to
    : from + (to - from) * motionEasing(elapsed / countDuration);

/**
 * The number an `AnimatedNumber` shows as it counts: on each new value it
 * counts from what it shows to the value over `countDuration`, on the
 * `motion.easing` curve, a frame at a time. Under reduced motion it jumps.
 * Headless: `AnimatedNumber` draws it.
 */
const NumberTween = Html.component({
  name: "AnimatedNumber",
  props: Schema.Struct({ value: Schema.Number }),
  model: TweenModel,
  message: TweenMessage,
  reads: { display: DisplayPreferences },
}).make({
  init: ($) => ({ from: $.props.value, to: $.props.value, elapsed: null }),
  onPropsChange: (props, previous) =>
    props.value === previous.value
      ? undefined
      : TweenMessage.ChangedValue({ value: props.value }),
  update: {
    ChangedValue: ($, { value }) =>
      $.reads.display.reducedMotion
        ? $.evolve({ from: value, to: value, elapsed: null })
        : $.evolve({ from: shownOf($.model), to: value, elapsed: 0 }),
    TickedFrame: ($, { delta }) => {
      const elapsed = ($.model.elapsed ?? 0) + Math.min(delta, longestFrame);
      return elapsed >= countDuration || $.reads.display.reducedMotion
        ? $.evolve({ from: $.model.to, elapsed: null })
        : $.evolve({ elapsed });
    },
  },
  // Frames come only while it counts.
  subscriptions: ({ model }) => [
    model.elapsed !== null &&
      HtmlSubscription.onAnimationFrame((delta) =>
        TweenMessage.TickedFrame({ delta })
      ),
  ],
  parts: (_, model) => ({ shown: shownOf(model) }),
});

/**
 * A number that counts to each new value, in tabular figures inside the
 * surrounding text. It shows its value at once when it mounts, so a screen
 * the user returns to never replays a count; only a change of value while it
 * shows counts. Only the digits change while it counts; the prefix and
 * suffix stay put and move only as the digits' width does. Under reduced
 * motion it shows the new value at once. Assistive technology reads only the
 * final value. A component: it owns the count.
 */
export const AnimatedNumber = <M>(
  h: Html.H<M>,
  {
    key = "number",
    value,
    format,
    prefix = "",
    suffix = "",
  }: Readonly<{
    /** Tells sibling numbers apart under one parent. */
    key?: string;
    value: number;
    /**
     * Formats the digits of every value it passes through, such as "4.21".
     * Keep the decimal places fixed so the digits change count only when the
     * integer part does.
     */
    format: (value: number) => string;
    /** Static text before the digits, such as a currency sign. */
    prefix?: string | undefined;
    /** Static text after the digits, such as "%". */
    suffix?: string | undefined;
  }>
) =>
  NumberTween(h, {
    key,
    props: { value },
    view: (numberTween) =>
      h.span
        .pipe(sx(styles.root))
        .children(
          h.span
            .attr("aria-hidden", "true")
            .children(
              prefix !== "" && h.span.children(prefix),
              h.span.children(format(numberTween.shown)),
              suffix !== "" && h.span.children(suffix)
            ),
          VisuallyHidden(h).children(`${prefix}${format(value)}${suffix}`)
        ),
  });

const styles = stylex.create({
  root: { fontVariantNumeric: "tabular-nums" },
});
