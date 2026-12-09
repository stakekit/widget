import { Schema } from "effect";
import { Component } from "effect/ui";

/**
 * The state that outlives a page, owned by the shell above the routes and
 * shared down (spec §4). Empty until its Feature fills it: the Activity
 * filter (24). Earn's entry key, Borrow's entry owner and the campaign-details
 * request are their Features'.
 */
export const ShellOwnerShare = Schema.Null;

export const ActivityFilterKey = Component.sharedKey({
  name: "ActivityFilter",
  schema: ShellOwnerShare,
});
