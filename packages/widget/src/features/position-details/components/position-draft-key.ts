import { Predicate, Schema } from "effect";
import { Component } from "effect/ui";

import { opaque } from "../../../shared/effect/held-schema.ts";
import type { PositionDraft } from "../model/position-draft.ts";

// The shell holds the last draft by reference; only the lazy page needs
// the schemas for its token, pending actions and individual controls.
const draft = opaque(
  "PositionDraft",
  (value: unknown): value is PositionDraft =>
    Predicate.isObjectOrArray(value) && "forms" in value && "owner" in value
);
export const PositionDraftShare = Schema.NullOr(draft);
export const ChangedPositionDraft = Schema.TaggedStruct(
  "ChangedPositionDraft",
  { draft }
);

export const PositionDraftKey = Component.sharedKey({
  name: "PositionDraft",
  schema: PositionDraftShare,
  message: Schema.Union([ChangedPositionDraft]),
  receives: ["ChangedPositionDraft"],
});
