import { Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import { WalletNetwork } from "../../../../domain/wallet/network.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../../../services/events/widget-domain-events.ts";
import { walletScopeFromState } from "../../../../services/wallet/wallet-scope-adapter.ts";
import { WalletKey } from "../../../wallet/views.ts";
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

type WorkflowStarted = Extract<
  WidgetDomainEvent,
  { readonly _tag: "TransactionWorkflowStarted" }
>;

const Owner = Schema.Struct({ address: WalletAddress, network: WalletNetwork });

export const BorrowPositionEntryMessage = UiSchema.TaggedEnum({
  ChangedWalletOwner: { owner: Schema.NullOr(Owner) },
  StartedWorkflow: { owner: Owner },
});

const BorrowPositionEntryReceived = Schema.Union([
  ChangedBorrowPositionIntent,
  BorrowPositionEntryMessage.cases.ChangedWalletOwner,
  BorrowPositionEntryMessage.cases.StartedWorkflow,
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
    wallet: {
      provider: WalletKey,
      onChange: ({ connection }) => {
        const scope = walletScopeFromState(connection);
        return BorrowPositionEntryMessage.ChangedWalletOwner({
          owner:
            scope === null
              ? null
              : { address: scope.address, network: scope.network },
        });
      },
    },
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
          BorrowPositionEntryMessage.StartedWorkflow({
            owner: { address: owner.address, network: owner.network },
          })
        )
      )
    ),
  ],
});
