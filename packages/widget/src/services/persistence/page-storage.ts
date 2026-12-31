import { Effect, Layer } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";

/** A `Storage` that lasts as long as the page. */
export class MemoryStorage implements Storage {
  readonly #items = new Map<string, string>();
  [name: string]: unknown;

  get length() {
    return this.#items.size;
  }
  clear() {
    this.#items.clear();
  }
  getItem(key: string) {
    return this.#items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.#items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.#items.delete(key);
  }
  setItem(key: string, value: string) {
    this.#items.set(key, value);
  }
}

// One for the page, so its readers see each other's items and a Widget
// mounted again finds what an earlier one kept.
const memoryStorage = new MemoryStorage();

/**
 * The page's localStorage, or memory for the page where it has none or may
 * not use it: a sandboxed iframe or a browser that blocks site data throws as
 * the property is read. Every reader of the page's storage goes through here.
 */
export const pageStorage = (): Storage => {
  try {
    // oxlint-disable-next-line widget/no-local-storage -- the one place that reads it
    const storage: Storage | null | undefined = globalThis.localStorage;
    return storage ?? memoryStorage;
  } catch {
    return memoryStorage;
  }
};

/**
 * `storage` as a `KeyValueStore` whose items stay in `memory` when it refuses
 * to keep them, as with a full quota, or to give them back. They are read from
 * there until a later write is kept.
 */
export const pageStoreLayer = (storage: () => Storage, memory: Storage) =>
  Layer.effect(
    KeyValueStore.KeyValueStore,
    Effect.gen(function* () {
      const stored = yield* KeyValueStore.KeyValueStore;
      const forget = (key: string) => Effect.sync(() => memory.removeItem(key));
      return KeyValueStore.makeStringOnly({
        ...stored,
        get: (key) =>
          Effect.suspend(() => {
            const kept = memory.getItem(key);
            if (kept !== null) return Effect.succeed(kept);
            return stored
              .get(key)
              .pipe(
                Effect.catch((cause) =>
                  Effect.logWarning("Could not read a stored item").pipe(
                    Effect.annotateLogs({ cause, key }),
                    Effect.as(undefined)
                  )
                )
              );
          }),
        set: (key, value) =>
          forget(key).pipe(
            Effect.andThen(stored.set(key, value)),
            // Kept only if it can be read back.
            Effect.andThen(stored.get(key)),
            Effect.asVoid,
            Effect.catch((cause) =>
              Effect.logWarning(
                "Could not store an item; it stays in memory for the page"
              ).pipe(
                Effect.annotateLogs({ cause, key }),
                Effect.andThen(Effect.sync(() => memory.setItem(key, value)))
              )
            )
          ),
        remove: (key) => forget(key).pipe(Effect.andThen(stored.remove(key))),
      });
    })
  ).pipe(Layer.provide(KeyValueStore.layerStorage(storage)));

/** `pageStorage` as a `KeyValueStore`. */
export const pageKeyValueStoreLayer = pageStoreLayer(
  pageStorage,
  memoryStorage
);

/** The keys in `pageKeyValueStoreLayer` now, which a `KeyValueStore` cannot list. */
export const pageStoreKeys = (): ReadonlyArray<string> =>
  [pageStorage(), memoryStorage].flatMap((storage) =>
    Array.from(
      { length: storage.length },
      (_, index) => storage.key(index) ?? ""
    )
  );
