import { Record, Schema } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Case } from "effect/ui/testing";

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
