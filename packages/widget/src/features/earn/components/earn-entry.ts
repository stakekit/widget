import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { StartedWorkflow, workflowStarts } from "../../entry-intent/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  clearEarnAmountsOnWorkflowStart,
  reconcileEarnEntry,
  withEarnIntent,
} from "../model/entry-owner.ts";
import {
  ChangedEarnIntent,
  EarnEntryKey,
  EarnEntryShare,
} from "./earn-entry-key.ts";

const ChangedWallet = Schema.TaggedStruct("ChangedWallet", {});

const EarnEntryMessage = Schema.Union([
  ChangedEarnIntent,
  ChangedWallet,
  StartedWorkflow,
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
      case "StartedWorkflow":
        return clearEarnAmountsOnWorkflowStart(current, message.owner);
    }
  },
  subscriptions: () => [workflowStarts],
});
