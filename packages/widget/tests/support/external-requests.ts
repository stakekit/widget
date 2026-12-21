import { Effect, SubscriptionRef } from "effect";

import { PendingExternalRequests } from "../../src/queries/pending-external-requests/pending-external-requests.ts";
import type { ExternalRequestsSnapshot } from "../../src/services/external-requests/external-requests.ts";

/**
 * PendingExternalRequests following `snapshot` for every owner, for the
 * views that read it; its `state` lets a test reconcile another snapshot.
 */
export const pendingExternalRequestsStub = Effect.fn(
  "pendingExternalRequestsStub"
)(function* (
  snapshot: ExternalRequestsSnapshot = { actions: [], progress: new Map() }
) {
  const state = yield* SubscriptionRef.make(snapshot);
  const layer = PendingExternalRequests.toLayer(() =>
    SubscriptionRef.changes(state)
  );
  return { state, layer } as const;
});
