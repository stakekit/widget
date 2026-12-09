import { Schema } from "effect";
import { Component } from "effect/ui";

/**
 * The state that outlives a page, owned by the shell above the routes and
 * shared down (spec §4). Empty until the Features fill them: Earn's entry
 * (17), Borrow's entry (25), the Activity filter (24) and the requested
 * campaign details (22).
 */
export const ShellOwnerShare = Schema.Null;

export const EarnEntryKey = Component.sharedKey({
  name: "EarnEntry",
  schema: ShellOwnerShare,
});

export const BorrowEntryKey = Component.sharedKey({
  name: "BorrowEntry",
  schema: ShellOwnerShare,
});

export const ActivityFilterKey = Component.sharedKey({
  name: "ActivityFilter",
  schema: ShellOwnerShare,
});

export const CampaignDetailsRequestKey = Component.sharedKey({
  name: "CampaignDetailsRequest",
  schema: ShellOwnerShare,
});
