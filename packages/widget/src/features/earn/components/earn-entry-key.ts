import { Schema, Stream } from "effect";
import { Component, Subscription } from "effect/ui";

import { WalletAddress } from "../../../domain/identity/identifiers.ts";
import { WalletNetwork } from "../../../domain/wallet/network.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../../services/events/widget-domain-events.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";
import type { EarnEntryIntent } from "../model/earn-selection/types.ts";

/**
 * Earn's entry state as its owner shares it: null until the owner first
 * follows the wallet, which a reader resolves the same way meanwhile.
 * Held values, compared by reference.
 */
export const EarnEntryShare = Schema.NullOr(
  opaque(
    "EarnEntryState",
    (value: unknown): value is EarnEntryState =>
      typeof value === "object" &&
      value !== null &&
      "intent" in value &&
      "initializationPhase" in value
  )
);

const EarnEntryIntentSchema = opaque(
  "EarnEntryIntent",
  (value: unknown): value is EarnEntryIntent =>
    typeof value === "object" && value !== null && "stakeAmount" in value
);

/** The user changed Earn's selection or amount: the entry takes `intent`. */
export const ChangedEarnIntent = Schema.TaggedStruct("ChangedEarnIntent", {
  intent: EarnEntryIntentSchema,
});

/**
 * The shared key of Earn's entry owner (spec §4), above the Layout's routes:
 * the selection and the amount survive navigation, and start over for a new
 * Wallet Scope Owner.
 */
export const EarnEntryKey = Component.sharedKey({
  name: "EarnEntry",
  schema: EarnEntryShare,
  message: Schema.Union([ChangedEarnIntent]),
  receives: ["ChangedEarnIntent"],
});

/** `$.send(EarnEntryKey, changedEarnIntent(intent))`. */
export const changedEarnIntent = (intent: EarnEntryIntent) =>
  ChangedEarnIntent.make({ intent });

/** A Transaction Workflow started for the Wallet Scope Owner `owner`. */
export const EarnWorkflowStarted = Schema.TaggedStruct("EarnWorkflowStarted", {
  owner: Schema.Struct({ address: WalletAddress, network: WalletNetwork }),
});

type WorkflowStarted = Extract<
  WidgetDomainEvent,
  { readonly _tag: "TransactionWorkflowStarted" }
>;

/**
 * The Transaction Workflows that start, for Earn's entry owner: one started
 * for its owner spends the entered amount.
 */
export const earnWorkflowStarts = Subscription.make(
  "earn-workflow-started",
  Stream.unwrap(
    WidgetDomainEvents.useSync((domainEvents) => domainEvents.events)
  ).pipe(
    Stream.filter(
      (event): event is WorkflowStarted =>
        event._tag === "TransactionWorkflowStarted"
    ),
    Stream.map(({ owner }) =>
      EarnWorkflowStarted.make({
        owner: { address: owner.address, network: owner.network },
      })
    )
  )
);
