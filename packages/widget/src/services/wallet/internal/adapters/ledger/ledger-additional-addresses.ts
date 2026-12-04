import { Effect, Option, Result } from "effect";
import { Base64, Hex } from "effect/encoding";

import type { AdditionalAddresses } from "../../../../../domain/wallet/address";
import {
  isCosmosWalletNetwork,
  type WalletNetwork,
} from "../../../../../domain/wallet/network";

/** A compressed secp256k1 public key: 33 bytes, prefix 0x02 or 0x03. */
const isCompressedSecp256k1 = (bytes: Uint8Array) =>
  bytes.length === 33 && (bytes[0] === 0x02 || bytes[0] === 0x03);

/** An Ed25519 Tezos public key in base58: `edpk` and 50 more characters. */
const ed25519TezosPublicKey = /^edpk[1-9A-HJ-NP-Za-km-z]{50}$/;

/**
 * The Additional Addresses for a public key Ledger Live returned: on Cosmos
 * the compressed secp256k1 key in hex, which the Yield API takes in base64;
 * on Tezos a base58 key, of which the Yield API takes only Ed25519
 * (`edpk…`). Null for a key in any other form.
 */
const toAdditionalAddresses = (
  network: "cosmos" | "tezos",
  publicKey: string
): AdditionalAddresses | null => {
  if (network === "tezos") {
    return ed25519TezosPublicKey.test(publicKey)
      ? { tezosPubKey: publicKey }
      : null;
  }
  return Hex.decode(publicKey).pipe(
    Result.getSuccess,
    Option.filter(isCompressedSecp256k1),
    Option.match({
      onNone: () => null,
      onSome: (bytes) => ({ cosmosPubKey: Base64.encode(bytes) }),
    })
  );
};

/**
 * The Additional Addresses the Yield API needs for a Ledger Live account:
 * its public key on a Cosmos network or Tezos, asked from Ledger Live each
 * time; null on any other network, or when Ledger Live returns no usable key
 * within 5 seconds, so the account still publishes without it.
 */
export const getLedgerAdditionalAddresses = <E>({
  network,
  publicKey,
}: {
  readonly network: WalletNetwork;
  /** Asks Ledger Live for the account's public key. */
  readonly publicKey: Effect.Effect<string, E>;
}): Effect.Effect<AdditionalAddresses | null> => {
  const family = isCosmosWalletNetwork(network) ? "cosmos" : network;
  if (family !== "cosmos" && family !== "tezos") return Effect.succeed(null);

  return publicKey.pipe(
    Effect.timeout("5 seconds"),
    Effect.map((key) => toAdditionalAddresses(family, key)),
    Effect.catch((cause) =>
      Effect.logWarning("Ledger Live public key unavailable").pipe(
        Effect.annotateLogs({ cause, network }),
        Effect.as(null)
      )
    )
  );
};
