import { Duration, Effect, Stream } from "effect";
import { Subscription } from "effect/ui";

/** How long a sent transaction confirms before Steps calls it slow. */
const slowAfter = Duration.seconds(30);

/**
 * Sends `slow(stepId)` once the step sent to the network (see
 * `getInFlightTransactionStepId`) has been in flight for longer than usual.
 * Keyed by the step, so the wait starts again each time a step is sent;
 * nothing while none is, such as while a step waits for its signature.
 */
export const slowStepSubscription = <M>(
  inFlightStepId: string | null,
  slow: (stepId: string) => M
) =>
  inFlightStepId !== null &&
  Subscription.make("slow-step", inFlightStepId, (stepId) =>
    Stream.fromEffect(Effect.sleep(slowAfter).pipe(Effect.as(slow(stepId))))
  );
