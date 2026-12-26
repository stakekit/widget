import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { WalletStorageCleanup } from "../../../src/services/wallet/internal/runtime/wallet-storage-cleanup.ts";
import {
  blockPageStorage,
  failPageDatabases,
} from "../../support/blocked-storage.ts";

const walletConnectDatabase = "WALLET_CONNECT_V2_INDEXED_DB";
const walletConnectStore = "keyvaluestorage";

/** The result of an IndexedDB request. */
const settled = <T>(request: IDBRequest<T>) =>
  Effect.callback<T, DOMException | null>((resume) => {
    request.onsuccess = () => resume(Effect.succeed(request.result));
    request.onerror = () => resume(Effect.fail(request.error));
  });

// Other test files on this origin may have loaded WalletConnect.
const deleteWalletConnectDatabase = Effect.suspend(() =>
  settled(indexedDB.deleteDatabase(walletConnectDatabase))
);

it.effect("creates no WalletConnect database on an origin that has none", () =>
  Effect.gen(function* () {
    yield* deleteWalletConnectDatabase;
    yield* WalletStorageCleanup.use((cleanup) => cleanup.clearOwnedStorage);

    const databases = yield* Effect.promise(() => indexedDB.databases());
    expect(databases.map(({ name }) => name)).not.toContain(
      walletConnectDatabase
    );
  }).pipe(Effect.provide(WalletStorageCleanup.layer))
);

// The browser floor (README: Safari 17, Chrome 114) predates
// `Promise.withResolvers` (Safari 17.4, Chrome 119).
it.effect("clears an idle widget client without Promise.withResolvers", () =>
  Effect.gen(function* () {
    yield* deleteWalletConnectDatabase;
    const open = indexedDB.open(walletConnectDatabase);
    open.onupgradeneeded = () =>
      open.result.createObjectStore(walletConnectStore);
    const db = yield* settled(open);
    const store = db
      .transaction(walletConnectStore, "readwrite")
      .objectStore(walletConnectStore);
    yield* settled(
      store.put("widget", "wc@2:core:0.3:stakekit-evm-walletconnect:keychain")
    );
    yield* settled(
      store.put("[]", "wc@2:client:0.3:stakekit-evm-walletconnect:session")
    );
    db.close();

    const withResolvers = Object.getOwnPropertyDescriptor(
      Promise,
      "withResolvers"
    );
    Reflect.deleteProperty(Promise, "withResolvers");
    const cleared = yield* WalletStorageCleanup.use(
      (cleanup) => cleanup.clearOwnedStorage
    ).pipe(
      Effect.exit,
      Effect.ensuring(
        Effect.sync(() => {
          if (withResolvers) {
            Object.defineProperty(Promise, "withResolvers", withResolvers);
          }
        })
      )
    );

    expect(cleared._tag).toBe("Success");
    const reopened = yield* settled(indexedDB.open(walletConnectDatabase));
    const keys = yield* settled(
      reopened
        .transaction(walletConnectStore)
        .objectStore(walletConnectStore)
        .getAllKeys()
    );
    reopened.close();
    expect(keys).toEqual([]);
    yield* deleteWalletConnectDatabase;
  }).pipe(Effect.provide(WalletStorageCleanup.layer))
);

it.effect.each([
  ["is blocked", blockPageStorage],
  ["cannot open a database", failPageDatabases],
] as const)("has nothing to clear where the page's storage %s", ([, block]) =>
  Effect.gen(function* () {
    const restore = block();
    yield* Effect.addFinalizer(() => Effect.sync(restore));

    yield* WalletStorageCleanup.use((cleanup) => cleanup.clearOwnedStorage);
  }).pipe(Effect.provide(WalletStorageCleanup.layer))
);
