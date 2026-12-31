import { Schema } from "effect";
import { Component } from "effect/ui";

/** A page can signal intent without importing its destination or the Layout. */
export const PageIntent = {
  page: Schema.Literals(["PositionDetails", "BorrowPosition", "YieldFlow"]),
};

export const ApproachedPage = Schema.TaggedStruct("ApproachedPage", PageIntent);

export const PageIntentKey = Component.sharedKey({
  name: "PageIntents",
  schema: Schema.Null,
  message: ApproachedPage,
  receives: ["ApproachedPage"],
});
