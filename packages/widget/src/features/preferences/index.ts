import { Schema } from "effect";
import { Component } from "effect/ui";

/**
 * The host's latest `openHelp` (spec §2), which the root shares: its topic,
 * a number that grows with each request, so asking for the same topic again
 * opens the dialog again, and whether the user has yet to close it.
 */
export const HelpRequest = Schema.NullOr(
  Schema.Struct({
    topic: Schema.Literals(["getInTouch", "whatIsStakeKit"]),
    request: Schema.Number,
    open: Schema.Boolean,
  })
);
export type HelpRequest = typeof HelpRequest.Type;

/** The user closed the dialog of the help request numbered `request`. */
export const ClosedHelpRequest = Schema.TaggedStruct("ClosedHelpRequest", {
  request: Schema.Number,
});

/** The shared key of the root's `HelpRequest`; the global modals read it. */
export const HelpRequestKey = Component.sharedKey({
  name: "HelpRequest",
  schema: HelpRequest,
  message: Schema.Union([ClosedHelpRequest]),
  receives: ["ClosedHelpRequest"],
});

/** `$.send(HelpRequestKey, closedHelpRequest(1))`. */
export const closedHelpRequest = (request: number) =>
  ClosedHelpRequest.make({ request });
