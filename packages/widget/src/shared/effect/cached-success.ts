import { Duration, Effect, Exit } from "effect";

/**
 * `effect`, run at most once until it succeeds: concurrent callers share a
 * run, a success is kept, and a failure is not, so the next caller runs it
 * again. For lazily loaded modules, whose download can fail and be retried.
 */
export const cachedSuccess = <A, E, R>(
  effect: Effect.Effect<A, E, R>
): Effect.Effect<Effect.Effect<A, E, R>> =>
  Effect.cachedWithTTL(effect, (exit) =>
    Exit.isSuccess(exit) ? Duration.infinity : Duration.zero
  );
