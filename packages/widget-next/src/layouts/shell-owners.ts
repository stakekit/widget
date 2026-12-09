import { Schema } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  ActivityFilterKey,
  BorrowEntryKey,
  CampaignDetailsRequestKey,
  EarnEntryKey,
  ShellOwnerShare,
} from "../features/widget-shell/index.ts";

/** Earn's entry state (17): the selection and amount survive navigation. */
const EarnEntry = Html.component({
  name: "EarnEntry",
  model: Schema.Null,
  message: Schema.Never,
  shares: { key: EarnEntryKey, schema: ShellOwnerShare, value: () => null },
}).make({ init: () => null, update: ($) => $.model });

/** Borrow's entry state (25), which survives navigation like Earn's. */
const BorrowEntry = Html.component({
  name: "BorrowEntry",
  model: Schema.Null,
  message: Schema.Never,
  shares: { key: BorrowEntryKey, schema: ShellOwnerShare, value: () => null },
}).make({ init: () => null, update: ($) => $.model });

/** The Activity filter (24), kept across Activity's pages. */
const ActivityFilter = Html.component({
  name: "ActivityFilter",
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    key: ActivityFilterKey,
    schema: ShellOwnerShare,
    value: () => null,
  },
}).make({ init: () => null, update: ($) => $.model });

/** The campaign details a page asked to show (22). */
const CampaignDetailsRequest = Html.component({
  name: "CampaignDetailsRequest",
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    key: CampaignDetailsRequestKey,
    schema: ShellOwnerShare,
    value: () => null,
  },
}).make({ init: () => null, update: ($) => $.model });

/**
 * The shell's owners of state that outlives a page (spec §4), above the
 * Layout's routes: Earn's and Borrow's entry, the Activity filter and the
 * campaign-details request.
 */
export const shellOwners = <M, R>(
  h: Html.H<M>,
  content: () => View.Content<M, R>
) =>
  EarnEntry(h, {
    key: "earn-entry",
    view: () =>
      BorrowEntry(h, {
        key: "borrow-entry",
        view: () =>
          ActivityFilter(h, {
            key: "activity-filter",
            view: () =>
              CampaignDetailsRequest(h, {
                key: "campaign-details-request",
                view: content,
              }),
          }),
      }),
  });
