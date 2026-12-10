import * as BrowserKeyValueStore from "@effect/platform-browser/BrowserKeyValueStore";
import { Context, Data, Effect, Layer } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";

import {
  wagmiStorageKey,
  walletConnectStoragePrefixes,
} from "../platform/wallet-storage.ts";

export class WalletStorageCleanupError extends Data.TaggedError(
  "WalletStorageCleanupError"
)<{
  readonly cause: unknown;
}> {}

// `@walletconnect/keyvaluestorage` keeps every WalletConnect client of the
// origin in one database and store, the host's included. It writes a client's
// key as `wc@2:<module>:<version>:<customStoragePrefix>:<name>` (its storage
// turns each `/` into `:`), so a client's entries are told apart only by the
// prefix segment.
const walletConnectDatabase = "WALLET_CONNECT_V2_INDEXED_DB";
const walletConnectStore = "keyvaluestorage";
const ownsKey = (prefix: string) => (key: IDBValidKey) =>
  typeof key === "string" &&
  key.startsWith("wc@2:") &&
  key.split(":")[3] === prefix;
const sessionsKey = (prefix: string) => `wc@2:client:0.3:${prefix}:session`;

/** A stored session list that is absent or empty. */
const holdsNoSession = (stored: unknown) => {
  if (stored === undefined) return true;
  if (typeof stored !== "string") return false;
  try {
    const sessions: unknown = JSON.parse(stored);
    return Array.isArray(sessions) && sessions.length === 0;
  } catch {
    // Unreadable sessions may be live ones: keep them.
    return false;
  }
};

// Plain Promise constructors: `Promise.withResolvers` (Safari 17.4, Chrome
// 119) is above the browser floor.
const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const completed = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

/**
 * The WalletConnect database, or `undefined` when the origin has none:
 * opening a missing database would create it, so its creation is aborted.
 */
const openWalletConnectDatabase = async (factory: IDBFactory) => {
  const open = factory.open(walletConnectDatabase);
  let missing = false;
  open.onupgradeneeded = () => {
    missing = true;
    open.transaction?.abort();
  };
  try {
    return await settled(open);
  } catch (cause) {
    if (missing) return undefined;
    throw cause;
  }
};

/**
 * Deletes the entries of each widget WalletConnect client that holds no
 * session. Its disconnect already ended the wallet's session; what stays
 * (keychain, pairings, relay messages and history) belongs to no wallet. A
 * client with a session, live in another tab or Widget Instance, is left
 * whole. A loaded client keeps its state in memory and writes each store
 * whole again when it next changes.
 */
const clearIdleWalletConnectClients = async (factory: IDBFactory) => {
  const db = await openWalletConnectDatabase(factory);
  if (db === undefined) return;
  try {
    if (!db.objectStoreNames.contains(walletConnectStore)) return;
    const tx = db.transaction(walletConnectStore, "readwrite");
    const store = tx.objectStore(walletConnectStore);
    const done = completed(tx);
    const deleteIdle = async () => {
      const keys = await settled(store.getAllKeys());
      for (const prefix of Object.values(walletConnectStoragePrefixes)) {
        if (!holdsNoSession(await settled(store.get(sessionsKey(prefix))))) {
          continue;
        }
        for (const key of keys.filter(ownsKey(prefix))) store.delete(key);
      }
    };
    // A failed request aborts the transaction: both outcomes are awaited.
    await Promise.all([deleteIdle(), done]);
  } finally {
    db.close();
  }
};

export class WalletStorageCleanup extends Context.Service<
  WalletStorageCleanup,
  {
    readonly clearOwnedStorage: Effect.Effect<void, WalletStorageCleanupError>;
  }
>()(
  "@stakekit/widget/services/wallet/internal/runtime/wallet-storage-cleanup/WalletStorageCleanup"
) {
  /**
   * Runs after logout's disconnect and touches only storage the widget
   * namespaces (`platform/wallet-storage.ts`, `docs/wallet.md`), never a
   * whole database or another dapp's keys:
   *
   * - WalletConnect: the entries of each widget client without a session.
   * - wagmi: `recentConnectorId`, the wallet the widget last connected. The
   *   family connectors' `*.disconnected` markers stay: they keep the wallet
   *   disconnected on the next page load.
   *
   * The SDKs that cannot be given a namespace (AppKit's `@appkit/*`, TON
   * Connect UI's `ton-connect-ui_*`, Stellar Wallets Kit's
   * `@StellarWalletsKit/*`, WalletConnect's unprefixed
   * `wc@2:universal_provider:*`) share their keys with every dapp on the
   * origin, so cleanup leaves them to the SDKs, which clear them on
   * disconnect.
   */
  static readonly layer = Layer.effect(
    WalletStorageCleanup,
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      const clearWalletConnect = Effect.suspend(() => {
        const factory: IDBFactory | undefined = globalThis.indexedDB;
        return factory === undefined
          ? Effect.void
          : Effect.tryPromise({
              try: () => clearIdleWalletConnectClients(factory),
              catch: (cause) => new WalletStorageCleanupError({ cause }),
            });
      });
      return WalletStorageCleanup.of({
        clearOwnedStorage: clearWalletConnect.pipe(
          Effect.andThen(
            store
              .remove(`${wagmiStorageKey}.recentConnectorId`)
              .pipe(
                Effect.mapError(
                  (cause) => new WalletStorageCleanupError({ cause })
                )
              )
          )
        ),
      });
    })
  ).pipe(Layer.provide(BrowserKeyValueStore.layerLocalStorage));
}
