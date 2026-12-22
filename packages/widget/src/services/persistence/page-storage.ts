import * as KeyValueStore from "effect/persistence/KeyValueStore";

/** A `Storage` that lasts as long as the page. */
class MemoryStorage implements Storage {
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

/** `pageStorage` as a `KeyValueStore`. */
export const pageKeyValueStoreLayer = KeyValueStore.layerStorage(pageStorage);
