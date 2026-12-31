import { Layer, Record, Schema } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Case } from "effect/ui/testing";

import { makeOverlayStack, OverlayStack } from "./overlay-stack.ts";

/**
 * What a popup's caller does with it in a Case: keeps whether it is open and
 * what it picked, and logs the actions pressed in it.
 */
export const PopupCaseMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  /** A popup inside the first, such as a Select in a Modal. */
  ChangedNestedOpen: { open: Schema.Boolean },
  /** Another surface shows over the popup, such as a wallet's own modal. */
  ChangedAside: { aside: Schema.Boolean },
  Picked: { value: Schema.String },
  Pressed: { action: Schema.String },
});

export type PopupCaseMessage = typeof PopupCaseMessage.Type;

const PopupCaseModel = Schema.Struct({
  open: Schema.Boolean,
  nestedOpen: Schema.Boolean,
  aside: Schema.Boolean,
  value: Schema.NullOr(Schema.String),
  pressed: Schema.Array(Schema.String),
});

export type PopupCaseState = typeof PopupCaseModel.Type;

/** A popup as its caller draws it, from the caller's state. */
export type PopupSample = (
  h: Html.H<PopupCaseMessage>,
  state: PopupCaseState
) => View.Content<PopupCaseMessage>;

type PopupSampleInput = Readonly<{
  /** Whether it starts open; closed when unset. */
  open?: boolean;
  /** What it starts with picked; nothing when unset. */
  value?: string;
  view: PopupSample;
}>;

/**
 * The Cases of a popup part (spec §6): one Case per named sample, each in a
 * caller that keeps the popup's state as a Feature would, over a fresh
 * overlay stack.
 */
export const popupCases = <const Key extends string>(
  part: string,
  samples: Readonly<Record<Key, PopupSampleInput>>
) => {
  const byName = new Map<string, PopupSampleInput>(Object.entries(samples));
  const PopupCaller = Html.component({
    name: part,
    props: Schema.Struct({ sample: Schema.String }),
    model: PopupCaseModel,
    message: PopupCaseMessage,
  }).make({
    init: ($) => ({
      open: byName.get($.props.sample)?.open ?? false,
      nestedOpen: false,
      aside: false,
      value: byName.get($.props.sample)?.value ?? null,
      pressed: [],
    }),
    update: {
      ChangedOpen: ($, { open }) => $.evolve({ open }),
      ChangedNestedOpen: ($, { open }) => $.evolve({ nestedOpen: open }),
      ChangedAside: ($, { aside }) => $.evolve({ aside }),
      Picked: ($, { value }) => $.evolve({ value }),
      Pressed: ($, { action }) =>
        $.evolve({ pressed: (pressed) => [...pressed, action] }),
    },
    view: (h, model) => byName.get(h.props.sample)?.view(h, model) ?? h.div,
  });
  return Case.make(
    PopupCaller,
    Record.map(samples, (_, sample) => ({
      props: { sample },
      layer: Layer.sync(OverlayStack, makeOverlayStack),
    }))
  );
};
