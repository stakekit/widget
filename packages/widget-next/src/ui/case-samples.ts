import { Record, Schema } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Case } from "effect/ui/testing";

import type { SkAttributeValue } from "./sk-attributes.ts";
import { sx } from "./sx.ts";
import { presentationMarker } from "./tokens/presentation.stylex.ts";

/** One variant or state of a part, drawn by calling the part (spec §6). */
export type Sample = (h: Html.H<never>) => View.Content<never>;

/**
 * The Cases of a part that is a view function: one Case per named sample,
 * each rendering the part as a caller would. A part that is a component
 * names its Cases with `Case.make` over the component itself.
 */
export const sampleCases = <const Key extends string>(
  part: string,
  samples: Readonly<Record<Key, Sample>>
) => {
  const byName = new Map<string, Sample>(Object.entries(samples));
  const PartSamples = Html.component({
    name: part,
    props: Schema.Struct({ sample: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => byName.get(h.props.sample)?.(h) ?? h.div,
  });
  return Case.make(
    PartSamples,
    Record.map(samples, (_, sample) => ({ props: { sample } }))
  );
};

/** What a controlled sample sends: the value its part asked for. */
export type Changed<A> = Readonly<{ value: A }>;

/**
 * One state of a part the caller controls: the value it starts from in the
 * Case's Model, and the view that draws the part over the current value,
 * sending `set(next)` as the part's message.
 */
export type ControlledSample<A> = Readonly<{
  initial: A;
  view: (
    h: Html.H<Changed<A>>,
    value: A,
    set: (value: A) => Changed<A>
  ) => View.Content<Changed<A>>;
}>;

/**
 * The Cases of a part controlled by its caller, such as a switch or a tab
 * list: each Case keeps the part's value in its Model, as a Feature would,
 * so an `HtmlPlay` can operate the part and read the result.
 */
export const controlledCases = <A, const Key extends string>(
  part: string,
  value: Schema.Codec<A, unknown>,
  samples: Readonly<Record<Key, ControlledSample<NoInfer<A>>>>
) => {
  const byName = new Map<string, ControlledSample<A>>(Object.entries(samples));
  const sampleOf = (name: string) => {
    const sample = byName.get(name);
    if (sample === undefined) throw new Error(`No ${part} sample ${name}`);
    return sample;
  };
  const set = (next: A): Changed<A> => ({ value: next });
  const PartControls = Html.component({
    name: part,
    props: Schema.Struct({ sample: Schema.String }),
    model: value,
    message: Schema.Struct({ value }),
  }).make({
    init: ($) => sampleOf($.props.sample).initial,
    update: (_, message) => message.value,
    view: (h, model) => sampleOf(h.props.sample).view(h, model, set),
  });
  return Case.make(
    PartControls,
    Record.map(samples, (_, sample) => ({ props: { sample } }))
  );
};

/**
 * Presents what it holds in a surface style other than the Case theme's,
 * as a Host Profile's theme root would.
 */
export const InSurfaceStyle = <M>(
  h: Html.H<M>,
  style: SkAttributeValue<"data-sk-surface-style">
) => h.div.attr("data-sk-surface-style", style).pipe(sx(presentationMarker));

/**
 * Presents what it holds with a tabs indicator other than the Case theme's,
 * as a Layout's theme root would.
 */
export const InTabsIndicator = <M>(
  h: Html.H<M>,
  indicator: SkAttributeValue<"data-sk-tabs-indicator">
) =>
  h.div.attr("data-sk-tabs-indicator", indicator).pipe(sx(presentationMarker));
