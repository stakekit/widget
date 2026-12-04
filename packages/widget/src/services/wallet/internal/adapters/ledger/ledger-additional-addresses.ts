import type { Account } from "@ledgerhq/wallet-api-client";
import { Record as ERecord, Effect, Option, Result } from "effect";
import { Base64, Hex } from "effect/encoding";

import type { AdditionalAddresses } from "../../../../../domain/wallet/address";
import type { LedgerLiveNetwork } from "../../../../../domain/wallet/ledger-live-networks";
import { isCosmosWalletNetwork } from "../../../../../domain/wallet/network";
import { ledgerLiveCurrencies } from "./ledger-live-currencies";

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

/** Each Ledger Live currency id's network. */
const networkByCurrencyId: ReadonlyMap<string, LedgerLiveNetwork> = new Map(
  ERecord.toEntries(ledgerLiveCurrencies).map(([network, { currencyId }]) => [
    currencyId,
    network,
  ])
);

type LedgerAccount = Pick<
  Account,
  "address" | "currency" | "id" | "parentAccountId"
>;

/**
 * The Additional Addresses the Yield API needs for the Ledger Live account
 * with `address` (a token account answers for its parent account): its
 * public key on a Cosmos network or Tezos, asked from Ledger Live each time.
 * Null when no account has the address, on any other network, or when
 * Ledger Live returns no usable key within 5 seconds, so the account still
 * publishes without it.
 */
export const getLedgerAdditionalAddresses = <E>({
  accounts,
  address,
  getPublicKey,
}: {
  readonly accounts: ReadonlyArray<LedgerAccount>;
  readonly address: string;
  /** Asks Ledger Live for an account's public key. */
  readonly getPublicKey: (accountId: string) => Effect.Effect<string, E>;
}): Effect.Effect<AdditionalAddresses | null> => {
  const account = accounts.find((candidate) => candidate.address === address);
  const owner = account?.parentAccountId
    ? accounts.find((candidate) => candidate.id === account.parentAccountId)
    : account;
  const network = owner ? networkByCurrencyId.get(owner.currency) : undefined;
  if (!owner || !network) return Effect.succeed(null);
  const family = isCosmosWalletNetwork(network) ? "cosmos" : network;
  if (family !== "cosmos" && family !== "tezos") return Effect.succeed(null);

  return getPublicKey(owner.id).pipe(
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
