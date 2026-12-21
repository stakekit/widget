/**
 * What Activity's views read of the wallet's External Requests: the one
 * shared ExternalRequests reconciliation, as each change arrives.
 */
import { DateTime, Effect, Predicate, Stream, SubscriptionRef } from "effect";
import { Subscription } from "effect/ui";

import { ExternalRequests } from "../../../services/external-requests/external-requests.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import type { ExternalRequestsSnapshot } from "../model/external-requests.ts";

/** Held values: service-owned and compared by reference. */
export const ExternalRequestsSnapshotSchema = opaque(
  "ExternalRequestsSnapshot",
  (value: unknown): value is ExternalRequestsSnapshot =>
    Predicate.isObject(value) && "actions" in value && "progress" in value
);

/**
 * Tells a view of every change to the wallet's External Requests, with
 * when it arrived: each reconciliation updates it, so it also keeps time.
 */
export const externalRequestsSubscription = <M>(
  toMessage: (snapshot: ExternalRequestsSnapshot, now: DateTime.Utc) => M
) =>
  Subscription.make(
    "external-requests",
    Stream.unwrap(
      ExternalRequests.useSync(({ state }) => SubscriptionRef.changes(state))
    ).pipe(
      Stream.mapEffect((snapshot) =>
        Effect.map(DateTime.now, (now) => toMessage(snapshot, now))
      )
    )
  );
