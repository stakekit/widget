import { Data, Effect } from "effect";

/** A wallet's or chain's icon: a URL, or a host's lazy loader of one. */
export type WalletIconSource = string | (() => Promise<string>);

class WalletIconLoadError extends Data.TaggedError("WalletIconLoadError")<{
  readonly cause: unknown;
}> {}

/**
 * The icon's URL, once a lazy loader resolves; `undefined` without an icon
 * and when the loader fails, so the fallback's initials show.
 */
export const resolveWalletIcon = (
  source: WalletIconSource | null | undefined
): Effect.Effect<string | undefined> =>
  typeof source === "function"
    ? Effect.tryPromise({
        try: source,
        catch: (cause) => new WalletIconLoadError({ cause }),
      }).pipe(Effect.orElseSucceed(() => undefined))
    : Effect.succeed(source ?? undefined);
