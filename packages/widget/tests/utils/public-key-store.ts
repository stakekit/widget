import { Effect } from "effect";

import type { PublicKeyStore } from "../../src/services/wallet/internal/adapters/cosmos/public-key-store";

/** A Public Key Store holding `stored`, recording what is persisted. */
export const makeTestPublicKeyStore = (
  stored: Readonly<Record<string, string>> = {}
) => {
  const persisted: Array<{ address: string; publicKey: string }> = [];
  const store: PublicKeyStore = {
    persist: (input) => Effect.sync(() => void persisted.push(input)),
    read: (address) => Effect.succeed(stored[address]),
  };
  return { persisted, store } as const;
};
