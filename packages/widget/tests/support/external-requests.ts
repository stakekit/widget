import { Effect, Layer, SubscriptionRef } from "effect";

import type { ExternalRequestsSnapshot } from "../../src/features/activity/model/external-requests.ts";
import { ExternalRequests } from "../../src/services/external-requests/external-requests.ts";

/**
 * ExternalRequests holding `snapshot` for the views that read it; its
 * `state` lets a test reconcile another snapshot. It never awaits an
 * outcome: views only read it.
 */
export const externalRequestsStub = Effect.fn("externalRequestsStub")(
  function* (
    snapshot: ExternalRequestsSnapshot = { actions: [], progress: new Map() }
  ) {
    const state = yield* SubscriptionRef.make(snapshot);
    const layer = Layer.succeed(
      ExternalRequests,
      ExternalRequests.of({
        state,
        refresh: Effect.void,
        awaitOutcome: () => Effect.die("ExternalRequests.awaitOutcome"),
      })
    );
    return { state, layer } as const;
  }
);
