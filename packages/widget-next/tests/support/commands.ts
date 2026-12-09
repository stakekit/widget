import type { Effect } from "effect";
import type { FrameworkService } from "effect/ui/Command";

/**
 * A Command's implementation run outside a component, for a test at the
 * Command's seam: the widget's Commands use none of the framework services a
 * component's runtime offers them.
 */
export const outsideComponent = <A, E, R>(
  effect: Effect.Effect<A, E, R>
): Effect.Effect<A, E, Exclude<R, FrameworkService>> =>
  effect as Effect.Effect<A, E, Exclude<R, FrameworkService>>;
