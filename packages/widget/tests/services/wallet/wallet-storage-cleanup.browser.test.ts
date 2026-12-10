import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { WalletStorageCleanup } from "../../../src/services/wallet/internal/runtime/wallet-storage-cleanup.ts";

it.effect("creates no WalletConnect database on an origin that has none", () =>
  Effect.gen(function* () {
    // Other test files on this origin may have loaded WalletConnect.
    const deleted = indexedDB.deleteDatabase("WALLET_CONNECT_V2_INDEXED_DB");
    yield* Effect.callback<void>((resume) => {
      deleted.onsuccess = () => resume(Effect.void);
    });
    yield* WalletStorageCleanup.use((cleanup) => cleanup.clearOwnedStorage);

    const databases = yield* Effect.promise(() => indexedDB.databases());
    expect(databases.map(({ name }) => name)).not.toContain(
      "WALLET_CONNECT_V2_INDEXED_DB"
    );
  }).pipe(Effect.provide(WalletStorageCleanup.layer))
);
