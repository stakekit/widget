import type { Effect } from "effect";

export type RunWalletEffect = <A, E>(
  effect: Effect.Effect<A, E>,
  /** Aborting `signal` interrupts the effect. */
  options?: { readonly signal?: AbortSignal }
) => Promise<A>;
