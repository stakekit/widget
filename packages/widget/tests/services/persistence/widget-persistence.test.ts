import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";

import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WidgetPersistence } from "../../../src/services/persistence/widget-persistence.ts";

const publicKeys = "sk-widget@1//skPubKeys";
const first = WalletAddress.make("cosmos1first");
const second = WalletAddress.make("cosmos1second");

/** Persistence over a store whose reads and writes give other fibers a turn. */
const persistenceOver = (items: Map<string, string>) =>
  Layer.effect(WidgetPersistence, WidgetPersistence.make).pipe(
    Layer.provide(
      Layer.succeed(
        KeyValueStore.KeyValueStore,
        KeyValueStore.makeStringOnly({
          get: (key) =>
            Effect.yieldNow.pipe(
              Effect.andThen(Effect.sync(() => items.get(key)))
            ),
          set: (key, value) =>
            Effect.yieldNow.pipe(
              Effect.andThen(Effect.sync(() => void items.set(key, value)))
            ),
          remove: (key) => Effect.sync(() => void items.delete(key)),
          clear: Effect.sync(() => items.clear()),
          clearPrefix: () => Effect.die("unused"),
          size: Effect.sync(() => items.size),
          keys: Effect.sync(() => [...items.keys()]),
        })
      )
    )
  );

it.effect.each(["{oops", "[1]"])(
  "reads no public keys from the unusable value %s and replaces it",
  (stored) => {
    const items = new Map([[publicKeys, stored]]);
    return Effect.gen(function* () {
      const persistence = yield* WidgetPersistence;
      expect(yield* persistence.readStoredPublicKeys).toEqual({});

      yield* persistence.upsertStoredPublicKey({
        address: first,
        publicKey: "key",
      });
      expect(yield* persistence.readStoredPublicKeys).toEqual({
        [first]: "key",
      });
    }).pipe(Effect.provide(persistenceOver(items)));
  }
);

it.effect("keeps both public keys saved at the same time", () =>
  Effect.gen(function* () {
    const persistence = yield* WidgetPersistence;
    yield* Effect.all(
      [
        persistence.upsertStoredPublicKey({ address: first, publicKey: "a" }),
        persistence.upsertStoredPublicKey({ address: second, publicKey: "b" }),
      ],
      { concurrency: "unbounded" }
    );

    expect(yield* persistence.readStoredPublicKeys).toEqual({
      [first]: "a",
      [second]: "b",
    });
  }).pipe(Effect.provide(persistenceOver(new Map())))
);
