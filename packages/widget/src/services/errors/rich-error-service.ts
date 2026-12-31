import { Context, Effect, Layer, SubscriptionRef } from "effect";

import type { RichError } from "./rich-error.ts";

type PresentableApiRequest = {
  readonly richError: RichError | null;
};

/**
 * The rich error of a Widget Instance (spec §4), copied from the old
 * package and reshaped for Effect UI: the retry is an Effect, such as
 * refreshing the query that failed, which the rich-error modal's Command
 * runs.
 */
export class RichErrorService extends Context.Service<RichErrorService>()(
  "@stakekit/widget/services/errors/rich-error-service/RichErrorService",
  {
    make: Effect.gen(function* () {
      const current = yield* SubscriptionRef.make<RichError | null>(null);
      // How to run the presented failure's work again, when it can be.
      const retry = yield* SubscriptionRef.make<Effect.Effect<void> | null>(
        null
      );
      const presentedRequests = new WeakSet<PresentableApiRequest>();

      const present = (
        error: PresentableApiRequest,
        retryWith?: Effect.Effect<void>
      ) =>
        Effect.suspend(() => {
          if (!error.richError || presentedRequests.has(error)) {
            return Effect.void;
          }
          presentedRequests.add(error);
          return SubscriptionRef.set(retry, retryWith ?? null).pipe(
            Effect.andThen(SubscriptionRef.set(current, error.richError))
          );
        });

      return {
        current,
        retry,
        present,
        reset: SubscriptionRef.set(current, null),
      } as const;
    }),
  }
) {
  static readonly layer = Layer.effect(RichErrorService, RichErrorService.make);
}
