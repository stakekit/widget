import { Schema, Stream } from "effect";
import { Subscription } from "effect/ui";

import { WalletAddress } from "../../../domain/identity/identifiers.ts";
import { WalletNetwork } from "../../../domain/wallet/network.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../../services/events/widget-domain-events.ts";
import { walletScopeFromState } from "../../../services/wallet/wallet-scope-adapter.ts";
import type { WalletShare } from "../../wallet/index.ts";
import { WalletKey } from "../../wallet/views.ts";

const Owner = Schema.Struct({ address: WalletAddress, network: WalletNetwork });

export const ChangedWalletOwner = Schema.TaggedStruct("ChangedWalletOwner", {
  owner: Schema.NullOr(Owner),
});

/** For entry forms that follow only the Wallet Scope Owner, not wallet readiness. */
export const walletOwnerRead = {
  provider: WalletKey,
  onChange: ({ connection }: WalletShare) => {
    const scope = walletScopeFromState(connection);
    return ChangedWalletOwner.make({
      owner:
        scope === null
          ? null
          : { address: scope.address, network: scope.network },
    });
  },
};

export const StartedWorkflow = Schema.TaggedStruct("StartedWorkflow", {
  owner: Owner,
});

type WorkflowStarted = Extract<
  WidgetDomainEvent,
  { readonly _tag: "TransactionWorkflowStarted" }
>;

/** Each mounted entry owner decides which intent the workflow spends. */
export const workflowStarts = Subscription.make(
  "workflow-started",
  Stream.unwrap(
    WidgetDomainEvents.useSync((domainEvents) => domainEvents.events)
  ).pipe(
    Stream.filter(
      (event): event is WorkflowStarted =>
        event._tag === "TransactionWorkflowStarted"
    ),
    Stream.map(({ owner }) =>
      StartedWorkflow.make({
        owner: { address: owner.address, network: owner.network },
      })
    )
  )
);
