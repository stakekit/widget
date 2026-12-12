import { Schema } from "effect";
import { Html } from "effect/ui/html";

import {
  ChangedWalletOwner,
  StartedWorkflow,
  walletOwnerRead,
  workflowStarts,
} from "../../../entry-intent/views.ts";
import {
  BorrowPositionIntent,
  intentAfterWorkflowStart,
  intentKeptFor,
} from "../model/position-intent.ts";
import {
  BorrowPositionEntryKey,
  BorrowPositionEntryShare,
  ChangedBorrowPositionIntent,
} from "./position-entry-key.ts";

const BorrowPositionEntryReceived = Schema.Union([
  ChangedBorrowPositionIntent,
  ChangedWalletOwner,
  StartedWorkflow,
]);

/**
 * The owner of what the user entered in a market position's action form
 * (spec §4), above the routes, so a Review and its way back keep it. The
 * position's page sends it each change. Another wallet owner, or none,
 * drops it, and a Transaction Workflow of its owner spends it.
 */
export const BorrowPositionEntry = Html.component({
  name: "BorrowPositionEntry",
  model: Schema.Struct({ intent: Schema.NullOr(BorrowPositionIntent) }),
  message: BorrowPositionEntryReceived,
  reads: {
    wallet: walletOwnerRead,
  },
  shares: {
    key: BorrowPositionEntryKey,
    schema: BorrowPositionEntryShare,
    value: ({ model }) => model,
    receives: ["ChangedBorrowPositionIntent"],
  },
}).make({
  init: () => ({ intent: null }),
  update: ($, message) => {
    switch (message._tag) {
      case "ChangedBorrowPositionIntent":
        return $.set({ intent: message.intent });
      case "ChangedWalletOwner": {
        const intent = intentKeptFor($.model.intent, message.owner);
        return intent === $.model.intent ? $.model : $.set({ intent });
      }
      case "StartedWorkflow": {
        const intent = intentAfterWorkflowStart($.model.intent, message.owner);
        return intent === $.model.intent ? $.model : $.set({ intent });
      }
    }
  },
  subscriptions: () => [workflowStarts],
});
