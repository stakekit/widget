import { Schema } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { sameWalletScopeOwner } from "../domain/wallet/wallet-scope.ts";
import {
  ActivityFilterKey,
  ActivityFilterShare,
  SelectedActivityFilter,
} from "../features/activity/views.ts";
import { BorrowEntry, BorrowPositionEntry } from "../features/borrow/pages.ts";
import {
  CampaignDetailsRequestKey,
  CampaignDetailsRequestShare,
  nextCampaignDetailsRequest,
  RequestedCampaignDetails,
} from "../features/campaigns/views.ts";
import {
  DeepLinks,
  type DeepLinksProps,
} from "../features/deep-links/views.ts";
import {
  clearEarnAmountsOnWorkflowStart,
  reconcileEarnEntry,
  withEarnIntent,
} from "../features/earn/index.ts";
import {
  ChangedEarnIntent,
  EarnEntryKey,
  EarnEntryShare,
  EarnWorkflowStarted,
  earnWorkflowStarts,
} from "../features/earn/views.ts";
import {
  ChangedPositionDraft,
  PositionDraftKey,
  PositionDraftShare,
} from "../features/position-details/index.ts";
import { WalletKey } from "../features/wallet/views.ts";
import { WidgetInstanceKey } from "../features/widget-instance/index.ts";
import { walletScopeFromState } from "../services/wallet/wallet-scope-adapter.ts";

const ChangedWallet = Schema.TaggedStruct("ChangedWallet", {});

const EarnEntryMessage = Schema.Union([
  ChangedEarnIntent,
  ChangedWallet,
  EarnWorkflowStarted,
]);

/**
 * Earn's entry state (spec §4): the selection and amount survive
 * navigation. It follows the wallet: a new Wallet Scope Owner starts the
 * entry over, and the init params seed the first selection once the wallet
 * is resolved. A Transaction Workflow its owner starts spends the amount.
 */
export const EarnEntry = Html.component({
  name: "EarnEntry",
  model: EarnEntryShare,
  message: EarnEntryMessage,
  reads: {
    instance: WidgetInstanceKey,
    wallet: { provider: WalletKey, onChange: () => ChangedWallet.make({}) },
  },
  shares: {
    key: EarnEntryKey,
    schema: EarnEntryShare,
    value: ({ model }) => model,
    receives: ["ChangedEarnIntent"],
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const { configuration, initParams } = $.reads.instance;
    const current = reconcileEarnEntry($.model, $.reads.wallet, {
      categoryGrouping: configuration.earnCategoryGrouping,
      initParams,
    });
    switch (message._tag) {
      case "ChangedWallet":
        return current;
      case "ChangedEarnIntent":
        return withEarnIntent(current, message.intent);
      case "EarnWorkflowStarted":
        return clearEarnAmountsOnWorkflowStart(current, message.owner);
    }
  },
  subscriptions: () => [earnWorkflowStarts],
});

/** Keep one position's unfinished forms through Review, scoped to the wallet. */
export const PositionDraftOwner = Html.component({
  name: "PositionDraft",
  model: PositionDraftShare,
  message: Schema.Union([
    ChangedPositionDraft,
    ChangedWallet,
    EarnWorkflowStarted,
  ]),
  reads: {
    wallet: { provider: WalletKey, onChange: () => ChangedWallet.make({}) },
  },
  shares: {
    key: PositionDraftKey,
    schema: PositionDraftShare,
    value: ({ model }) => model,
    receives: ["ChangedPositionDraft"],
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const draft =
      message._tag === "ChangedPositionDraft" ? message.draft : $.model;
    if (draft === null) return null;
    if (message._tag === "EarnWorkflowStarted") {
      return sameWalletScopeOwner(draft.owner, message.owner) ? null : draft;
    }
    const owner = walletScopeFromState($.reads.wallet.connection);
    return owner && sameWalletScopeOwner(draft.owner, owner) ? draft : null;
  },
  subscriptions: () => [earnWorkflowStarts],
});

/**
 * The Activity filter, kept across Activity's pages: opening an action and
 * coming back shows the same filter. It starts on All.
 */
const ActivityFilter = Html.component({
  name: "ActivityFilter",
  model: ActivityFilterShare,
  message: SelectedActivityFilter,
  shares: {
    key: ActivityFilterKey,
    schema: ActivityFilterShare,
    value: ({ model }) => model,
    receives: ["SelectedActivityFilter"],
  },
}).make({
  init: () => "all" as const,
  update: ($, { filter }) => $.set(filter),
});

/**
 * The campaign details a strip last asked to show, numbered so asking again
 * shows them again.
 */
export const CampaignDetailsRequest = Html.component({
  name: "CampaignDetailsRequest",
  model: CampaignDetailsRequestShare,
  message: RequestedCampaignDetails,
  shares: {
    key: CampaignDetailsRequestKey,
    schema: CampaignDetailsRequestShare,
    value: ({ model }) => model,
    receives: ["RequestedCampaignDetails"],
  },
}).make({
  init: () => null,
  update: ($, { yieldId }) =>
    $.set(nextCampaignDetailsRequest($.model, yieldId)),
});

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
