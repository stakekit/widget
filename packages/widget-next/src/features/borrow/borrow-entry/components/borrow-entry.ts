import { Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import { WalletNetwork } from "../../../../domain/wallet/network.ts";
import { sameWalletScopeOwner } from "../../../../domain/wallet/wallet-scope.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../../../services/events/widget-domain-events.ts";
import { walletScopeFromState } from "../../../../services/wallet/wallet-scope-adapter.ts";
import { WalletKey } from "../../../wallet/views.ts";
import {
  borrowFormAfterWorkflowStart,
  BorrowFormState,
} from "../model/borrow-form.ts";
import {
  BorrowEntryKey,
  BorrowEntryShare,
  ChangedBorrowForm,
} from "./borrow-entry-key.ts";

type WorkflowStarted = Extract<
  WidgetDomainEvent,
  { readonly _tag: "TransactionWorkflowStarted" }
>;

const Owner = Schema.Struct({ address: WalletAddress, network: WalletNetwork });

export const BorrowEntryMessage = UiSchema.TaggedEnum({
  ChangedWalletOwner: { owner: Schema.NullOr(Owner) },
  StartedWorkflow: { owner: Owner },
});

const BorrowEntryReceived = Schema.Union([
  ChangedBorrowForm,
  BorrowEntryMessage.cases.ChangedWalletOwner,
  BorrowEntryMessage.cases.StartedWorkflow,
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
    wallet: {
      provider: WalletKey,
      onChange: ({ connection }) => {
        const scope = walletScopeFromState(connection);
        return BorrowEntryMessage.ChangedWalletOwner({
          owner:
            scope === null
              ? null
              : { address: scope.address, network: scope.network },
        });
      },
    },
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
  subscriptions: () => [
    Subscription.make(
      "workflow-started",
      Stream.unwrap(
        WidgetDomainEvents.useSync((domainEvents) => domainEvents.events)
      ).pipe(
        Stream.filter(
          (event): event is WorkflowStarted =>
            event._tag === "TransactionWorkflowStarted"
        ),
        Stream.map(({ owner }) =>
          BorrowEntryMessage.StartedWorkflow({
            owner: { address: owner.address, network: owner.network },
          })
        )
      )
    ),
  ],
});
