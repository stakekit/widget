import { Schema } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { BorrowEntry, BorrowPositionEntry } from "../features/borrow/pages.ts";
import { reconcileEarnEntry, withEarnIntent } from "../features/earn/index.ts";
import {
  ChangedEarnIntent,
  EarnEntryKey,
  EarnEntryShare,
} from "../features/earn/views.ts";
import { WalletKey } from "../features/wallet/views.ts";
import { WidgetInstanceKey } from "../features/widget-instance/index.ts";
import {
  ActivityFilterKey,
  CampaignDetailsRequestKey,
  ShellOwnerShare,
} from "../features/widget-shell/index.ts";

const ChangedWallet = Schema.TaggedStruct("ChangedWallet", {});

const EarnEntryMessage = Schema.Union([ChangedEarnIntent, ChangedWallet]);

/**
 * Earn's entry state (spec §4): the selection and amount survive
 * navigation. It follows the wallet: a new Wallet Scope Owner starts the
 * entry over, and the init params seed the first selection once the wallet
 * is resolved.
 */
const EarnEntry = Html.component({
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
    }
  },
});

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
 * Layout's routes: Earn's and Borrow's entry, a market position's action
 * forms, the Activity filter and the campaign-details request.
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
          BorrowPositionEntry(h, {
            key: "borrow-position-entry",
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
      }),
  });
