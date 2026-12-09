import { Context, Effect, Layer, SubscriptionRef } from "effect";

import {
  RichErrorService as LegacyRichErrorService,
  type RichErrorRetry as LegacyRichErrorRetry,
} from "#legacy/services/errors/rich-error-service.ts";
import type { RichError } from "#legacy/services/errors/rich-error.ts";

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
  "@stakekit/widget-next/services/errors/RichErrorService",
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

  /**
   * The old package's service over this one, for the API operations read
   * through `#legacy/services`, which present failures without a retry.
   */
  static readonly legacyLayer = Layer.effect(
    LegacyRichErrorService,
    Effect.gen(function* () {
      const richErrors = yield* RichErrorService;
      return LegacyRichErrorService.of({
        current: richErrors.current,
        // Never set: the operations present without a retry.
        retry: yield* SubscriptionRef.make<LegacyRichErrorRetry | null>(null),
        present: (error) => richErrors.present(error),
        reset: richErrors.reset,
      });
    })
  );
}
