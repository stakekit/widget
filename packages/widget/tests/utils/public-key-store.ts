import { Effect } from "effect";

import type { PublicKeyStore } from "../../src/services/wallet/internal/adapters/cosmos/public-key-store";

/**
 * A Public Key Store like the persisted one: it starts from `seeded` and
 * reads back what is persisted over it, recording each write.
 */
export const makeTestPublicKeyStore = (
  seeded: Readonly<Record<string, string>> = {}
) => {
  const keys = new Map(Object.entries(seeded));
  const persisted: Array<{ address: string; publicKey: string }> = [];
  const store: PublicKeyStore = {
    persist: (input) =>
      Effect.sync(() => {
        persisted.push(input);
        keys.set(input.address, input.publicKey);
      }),
    read: (address) => Effect.sync(() => keys.get(address)),
  };
  return { persisted, store } as const;
};
