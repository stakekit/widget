import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { WalletStorageCleanup } from "../../../src/services/wallet/internal/runtime/wallet-storage-cleanup.ts";

it.effect("creates no WalletConnect database on an origin that has none", () =>
  Effect.gen(function* () {
    yield* WalletStorageCleanup.use((cleanup) => cleanup.clearOwnedStorage);

    const databases = yield* Effect.promise(() => indexedDB.databases());
    expect(databases.map(({ name }) => name)).not.toContain(
      "WALLET_CONNECT_V2_INDEXED_DB"
    );
  }).pipe(Effect.provide(WalletStorageCleanup.layer))
);
