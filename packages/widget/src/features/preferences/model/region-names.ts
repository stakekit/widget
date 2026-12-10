import { Data, Effect } from "effect";

/** The region code is not in the ISO 3166-2 list, or the list did not load. */
export class UnknownRegion extends Data.TaggedError("UnknownRegion")<{
  readonly regionCode: string;
  readonly cause?: unknown;
}> {}

/**
 * The region code's ISO 3166-2 subdivision name, from the list
 * (`region-iso-3166-codes.json`, code → name) loaded on first use.
 */
export const regionName = (
  regionCode: string
): Effect.Effect<string, UnknownRegion> =>
  Effect.tryPromise({
    try: () =>
      import("./region-iso-3166-codes.json", { with: { type: "json" } }),
    catch: (cause) => new UnknownRegion({ regionCode, cause }),
  }).pipe(
    Effect.flatMap(({ default: list }) => {
      const names: Readonly<Record<string, string>> = list;
      const name = Object.hasOwn(names, regionCode)
        ? names[regionCode]
        : undefined;
      return name === undefined
        ? Effect.fail(new UnknownRegion({ regionCode }))
        : Effect.succeed(name);
    })
  );
