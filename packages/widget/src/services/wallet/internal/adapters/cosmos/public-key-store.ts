import { Effect } from "effect";

import type { WalletAddress } from "../../../../../domain/identity/identifiers";
import type { WidgetPersistence } from "../../../../persistence/widget-persistence";

type Persistence = Pick<
  WidgetPersistence["Service"],
  "readStoredPublicKeys" | "upsertStoredPublicKey"
>;

/**
 * Cosmos accounts' public keys kept per address when they connect, so the
 * Additional Addresses do not ask the signer for them again.
 */
export type PublicKeyStore = {
  readonly read: (
    address: WalletAddress
  ) => Effect.Effect<
    string | undefined,
    Effect.Error<Persistence["readStoredPublicKeys"]>
  >;
  readonly persist: (input: {
    readonly address: WalletAddress;
    readonly publicKey: string;
  }) => Effect.Effect<
    void,
    Effect.Error<ReturnType<Persistence["upsertStoredPublicKey"]>>
  >;
};

export const makePublicKeyStore = (
  persistence: Persistence
): PublicKeyStore => ({
  read: (address) =>
    persistence.readStoredPublicKeys.pipe(Effect.map((keys) => keys[address])),
  persist: persistence.upsertStoredPublicKey,
});
