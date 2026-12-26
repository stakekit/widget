import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { sameWalletScopeOwner } from "../../../../domain/wallet/wallet-scope.ts";
import {
  ChangedWalletOwner,
  StartedWorkflow,
  walletOwnerRead,
  workflowStarts,
} from "../../../entry-intent/views.ts";
import {
  borrowFormAfterWorkflowStart,
  BorrowFormState,
} from "../model/borrow-form.ts";
import {
  BorrowEntryKey,
  BorrowEntryShare,
  ChangedBorrowForm,
} from "./borrow-entry-key.ts";

const BorrowEntryReceived = Schema.Union([
  ChangedBorrowForm,
  ChangedWalletOwner,
  StartedWorkflow,
]);

/**
 * The owner of what the user entered on Borrow (spec §4): the Borrow page
 * sends it each change of the form. The form belongs to the wallet's owner
 * it was entered for: another wallet, or none, starts it over. A
 * Transaction Workflow of that owner spends its amounts.
 */
export const BorrowEntry = Html.component({
  name: "BorrowEntry",
  model: Schema.Struct({ form: Schema.NullOr(BorrowFormState) }),
  message: BorrowEntryReceived,
  reads: {
    wallet: walletOwnerRead,
  },
  shares: {
    key: BorrowEntryKey,
    schema: BorrowEntryShare,
    value: ({ model }) => model,
    receives: ["ChangedBorrowForm"],
  },
}).make({
  init: () => ({ form: null }),
  update: ($, message) => {
    switch (message._tag) {
      case "ChangedBorrowForm":
        return $.set({ form: message.form });
      case "ChangedWalletOwner": {
        const { form } = $.model;
        const { owner } = message;
        return form === null ||
          (owner !== null && sameWalletScopeOwner(form.owner, owner))
          ? $.model
          : $.set({ form: null });
      }
      case "StartedWorkflow":
        return $.set({
          form: borrowFormAfterWorkflowStart($.model.form, message.owner),
        });
    }
  },
  subscriptions: () => [workflowStarts],
});
