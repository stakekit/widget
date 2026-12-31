import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { ActivityFilter } from "../features/activity/pages.ts";
import { BorrowEntry, BorrowPositionEntry } from "../features/borrow/pages.ts";
import { CampaignDetailsRequest } from "../features/campaigns/pages.ts";
import {
  DeepLinks,
  type DeepLinksProps,
} from "../features/deep-links/views.ts";
import { EarnEntry } from "../features/earn/pages.ts";
import { PositionDraftOwner } from "../features/position-details/pages.ts";

/**
 * The shell's owners of state that outlives a page (spec §4), above the
 * Layout's routes: Earn's and Borrow's entry, a market position's action
 * forms, the Activity filter and the campaign-details request, and the
 * deep links, which lead through the Layout's Router once per mount.
 */
export const shellOwners = <M, R>(
  h: Html.H<M>,
  deepLinks: DeepLinksProps,
  content: () => View.Content<M, R>
) =>
  EarnEntry(h, {
    key: "earn-entry",
    view: () =>
      BorrowEntry(h, {
        key: "borrow-entry",
        view: () =>
          BorrowPositionEntry(h, {
            key: "borrow-position-entry",
            view: () =>
              PositionDraftOwner(h, {
                key: "position-draft",
                view: () =>
                  ActivityFilter(h, {
                    key: "activity-filter",
                    view: () =>
                      CampaignDetailsRequest(h, {
                        key: "campaign-details-request",
                        view: () =>
                          DeepLinks(h, {
                            key: "deep-links",
                            props: deepLinks,
                            slots: { pages: content() },
                          }),
                      }),
                  }),
              }),
          }),
      }),
  });
