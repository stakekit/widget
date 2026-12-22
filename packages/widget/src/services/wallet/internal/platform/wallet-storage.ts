/**
 * The storage the widget's wallet integrations own (`docs/wallet.md`,
 * "Persisted state"). Each SDK that lets the widget name its storage writes
 * under a widget namespace, so a host or another dapp on the page that uses
 * the same SDK keeps its own: wagmi under `wagmiStorageKey` (with every
 * family connector's markers, and TonConnect's session), and each
 * WalletConnect client under its `walletConnectStoragePrefixes` entry, its
 * provider records included (`walletConnectStorage`).
 */
import { createStorage, type Storage } from "@wagmi/core";
import type { IKeyValueStorage } from "@walletconnect/keyvaluestorage";
import { Option, Schema } from "effect";

import { config } from "../../../../shared/config/widget-defaults.ts";
import { pageStorage } from "../../../persistence/page-storage.ts";

/** The key wagmi stores each item under, as `<key>.<item>`. */
export const wagmiStorageKey = `${config.appPrefix}@1//wagmi`;

/**
 * wagmi's storage for the widget: `pageStorage` under
 * `wagmiStorageKey`, with wagmi's default handling of a full one.
 */
export const makeWagmiStorage = (): Storage => {
  const storage = pageStorage();
  return createStorage({
    key: wagmiStorageKey,
    storage: {
      getItem: (key) => storage.getItem(key),
      removeItem: (key) => storage.removeItem(key),
      setItem: (key, value) => {
        try {
          storage.setItem(key, value);
        } catch {
          // As wagmi's default storage: a full storage keeps the state in
          // memory only.
        }
      },
    },
  });
};

/** The `customStoragePrefix` of each WalletConnect client the widget creates. */
export const walletConnectStoragePrefixes = {
  /** The non-EVM protocol's SignClient. */
  protocol: "stakekit-walletconnect",
  /** AppKit's inert provider, which only presents pairings. */
  presentation: "stakekit-appkit-presentation",
  /** The EVM connector's EthereumProvider. */
  evm: "stakekit-evm-walletconnect",
} as const;

// WalletConnect's storage (`@walletconnect/keyvaluestorage`) keeps every
// client of the origin in one store and writes a client's key as
// `wc@2:<module>:<version>:<customStoragePrefix>:<name>` (each `/` turned
// into `:`). Its UniversalProvider and EthereumProvider write their records
// as `wc@2:universal_provider:<name>` and `wc@2:ethereum_provider:<name>`,
// without the prefix: every provider on the origin shares them, and a
// UniversalProvider whose client holds no session deletes every
// `wc@2:universal_provider:*` record. The widget's providers keep theirs as
// `wc@2:<provider module>:<customStoragePrefix>:<name>`.
const providerRecord = /^(wc@2:(?:universal_provider|ethereum_provider):)(.*)$/;

/** Whether `key` is an entry of the widget's WalletConnect client `prefix`. */
export const ownsWalletConnectKey =
  (prefix: string) =>
  (key: IDBValidKey): boolean => {
    if (typeof key !== "string" || !key.startsWith("wc@2:")) return false;
    const segments = key.split(":");
    return providerRecord.test(key)
      ? segments[2] === prefix
      : segments[3] === prefix;
  };

/**
 * `storage` for the WalletConnect client `prefix`: the providers' records go
 * under the prefix, and other clients' records are out of their sight, so
 * neither reads, overwrites nor deletes another's.
 */
const namespacedWalletConnectStorage = (
  prefix: string,
  storage: () => IKeyValueStorage
): IKeyValueStorage => {
  const stored = (key: string) => key.replace(providerRecord, `$1${prefix}:$2`);
  const own = `${prefix}:`;
  /** The key the SDK knows `key` by, or `undefined` for another client's. */
  const known = (key: string): string | undefined => {
    const record = providerRecord.exec(key);
    if (record === null) return key;
    const [, module = "", name = ""] = record;
    return name.startsWith(own) ? module + name.slice(own.length) : undefined;
  };
  return {
    getKeys: async () =>
      (await storage().getKeys()).flatMap((key) => known(key) ?? []),
    getEntries: async <T>() =>
      (await storage().getEntries<T>()).flatMap(
        ([key, value]): Array<[string, T]> => {
          const name = known(key);
          return name === undefined ? [] : [[name, value]];
        }
      ),
    getItem: (key) => storage().getItem(stored(key)),
    setItem: (key, value) => storage().setItem(stored(key), value),
    removeItem: (key) => storage().removeItem(stored(key)),
  };
};

// The database and store every WalletConnect client of the origin shares,
// the host's included (`@walletconnect/keyvaluestorage`).
export const walletConnectDatabase = "WALLET_CONNECT_V2_INDEXED_DB";
export const walletConnectStore = "keyvaluestorage";

// Plain Promise constructors: `Promise.withResolvers` (Safari 17.4, Chrome
// 119) is above the browser floor.
export const settled = <T>(request: IDBRequest<T>) =>
  // @effect-diagnostics-next-line newPromise:off
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const completed = (tx: IDBTransaction) =>
  // @effect-diagnostics-next-line newPromise:off
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

// As the SDK's storage: `/` and `\` read as `:`, and repeated or edge `:`
// are dropped (unstorage's key normalization).
const normalizedKey = (key: string) =>
  key.replaceAll(/[/\\:]+/g, ":").replaceAll(/^:|:$/g, "");

const decodeJson = Schema.decodeOption(Schema.fromJsonString(Schema.Unknown));

// As the SDK's storage: a stored string reads back as the JSON it holds, or
// as itself when it holds none.
export const decodeWalletConnectValue = (value: unknown): unknown =>
  typeof value === "string"
    ? Option.getOrElse(decodeJson(value), () => value)
    : value;

// The SDK stores strings verbatim, bigints as `<digits>n` in JSON, and
// values without a JSON representation as the empty string.
const encodeWalletConnectValue = (value: unknown) => {
  if (typeof value === "string") return value;
  // @effect-diagnostics-next-line globalJson:off
  const json = JSON.stringify(value, (_, field: unknown) =>
    typeof field === "bigint" ? `${field}n` : field
  );
  return json ?? "";
};

/** WalletConnect's records in memory, read back as its database gives them. */
const makeWalletConnectMemoryStorage = (): IKeyValueStorage => {
  const records = new Map<string, string>();
  return {
    getKeys: async () => [...records.keys()],
    getEntries: async <T>() =>
      [...records].map(([key, value]): [string, T] => [
        key,
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the SDK names the type each of its stores reads
        decodeWalletConnectValue(value) as T,
      ]),
    getItem: async <T>(key: string) =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the SDK names the type each of its stores reads
      decodeWalletConnectValue(records.get(normalizedKey(key))) as
        | T
        | undefined,
    setItem: async (key, value) => {
      records.set(normalizedKey(key), encodeWalletConnectValue(value));
    },
    removeItem: async (key) => {
      records.delete(normalizedKey(key));
    },
  };
};

/**
 * WalletConnect's database, read and written as the SDK's default storage
 * (`KeyValueStorage`) does, without its first-load migration: on an origin
 * whose database has no `wc_storage_version`, that moves every localStorage
 * key whose name holds `walletconnect`, `wallet_connect`, `wc@` or `wc_`
 * into the database and deletes it from localStorage, a host's keys and the
 * widget's own alike. One connection for the page, opened on first use. A page
 * that may not open a database throws as it asks; the records then stay in
 * memory for the page.
 */
const makeWalletConnectPageStorage = (): (() => IKeyValueStorage) => {
  let opened: Promise<IDBDatabase> | undefined;
  const database = () => {
    opened ??= (() => {
      const open = indexedDB.open(walletConnectDatabase);
      open.onupgradeneeded = () =>
        open.result.createObjectStore(walletConnectStore);
      // A failed open is retried on the next use.
      return settled(open).catch((cause: unknown) => {
        opened = undefined;
        throw cause;
      });
    })();
    return opened;
  };
  const run = async <T>(
    mode: IDBTransactionMode,
    use: (store: IDBObjectStore) => IDBRequest<T>
  ) => {
    const tx = (await database()).transaction(walletConnectStore, mode);
    const [result] = await Promise.all([
      settled(use(tx.objectStore(walletConnectStore))),
      completed(tx),
    ]);
    return result;
  };
  const databaseStorage: IKeyValueStorage = {
    getKeys: async () =>
      (await run("readonly", (store) => store.getAllKeys())).flatMap((key) =>
        typeof key === "string" ? [key] : []
      ),
    getEntries: async <T>() => {
      const tx = (await database()).transaction(walletConnectStore);
      const store = tx.objectStore(walletConnectStore);
      // Both list the store in key order.
      const [keys, values] = await Promise.all([
        settled(store.getAllKeys()),
        settled(store.getAll()),
        completed(tx),
      ]);
      return keys.flatMap((key, index): Array<[string, T]> =>
        typeof key === "string"
          ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the SDK names the type each of its stores reads
            [[key, decodeWalletConnectValue(values[index]) as T]]
          : []
      );
    },
    getItem: async <T>(key: string) => {
      const value: unknown = await run("readonly", (store) =>
        store.get(normalizedKey(key))
      );
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the SDK names the type each of its stores reads
      return decodeWalletConnectValue(value) as T | undefined;
    },
    setItem: async (key, value) => {
      const encoded = encodeWalletConnectValue(value);
      await run("readwrite", (store) => store.put(encoded, normalizedKey(key)));
    },
    removeItem: async (key) => {
      await run("readwrite", (store) => store.delete(normalizedKey(key)));
    },
  };

  let chosen: IKeyValueStorage | undefined;
  return () => {
    if (chosen === undefined) {
      try {
        // The storage's first use awaits this same connection.
        void database();
        chosen = databaseStorage;
      } catch {
        chosen = makeWalletConnectMemoryStorage();
      }
    }
    return chosen;
  };
};

const walletConnectPageStorage = makeWalletConnectPageStorage();

/**
 * The `storage` of the widget's WalletConnect client `prefix`. Every client
 * the widget creates is given one, so the SDK never builds its default
 * storage, whose first load moves and deletes localStorage keys the widget
 * does not own.
 */
export const walletConnectStorage = (prefix: string): IKeyValueStorage =>
  namespacedWalletConnectStorage(prefix, walletConnectPageStorage);
