import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { StartedWorkflow, workflowStarts } from "../../entry-intent/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  clearEarnAmountsOnWorkflowStart,
  reconcileEarnEntry,
} from "../model/entry-owner.ts";
import {
  ChangedEarnEntry,
  EarnEntryKey,
  EarnEntryShare,
} from "./earn-entry-key.ts";

const ChangedWallet = Schema.TaggedStruct("ChangedWallet", {});

const EarnEntryMessage = Schema.Union([
  ChangedEarnEntry,
  ChangedWallet,
  StartedWorkflow,
]);

/**
 * Earn's entry state (spec §4): the selection and amount survive
 * navigation. It follows the wallet: a Wallet Scope Owner takes over a
 * visitor's entry and starts another owner's over, and the init params seed
 * the first selection once the wallet is resolved. A Transaction Workflow its
 * owner starts spends the amount.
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
    receives: ["ChangedEarnEntry"],
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const { configuration, initParams } = $.reads.instance;
    const following = (entry: typeof $.model) =>
      reconcileEarnEntry(entry, $.reads.wallet, {
        categoryGrouping: configuration.earnCategoryGrouping,
        initParams,
      });
    switch (message._tag) {
      case "ChangedWallet":
        return following($.model);
      case "ChangedEarnEntry":
        return following(message.entry);
      case "StartedWorkflow":
        return clearEarnAmountsOnWorkflowStart(
          following($.model),
          message.owner
        );
    }
  },
  subscriptions: () => [workflowStarts],
});
