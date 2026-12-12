import { Data, Schema, SchemaGetter } from "effect";

import { WalletAddress } from "../identity/identifiers.ts";
import { AdditionalAddresses } from "./address.ts";
import { isEvmWalletNetwork, WalletNetwork } from "./network.ts";

const normalizeStrings = (values: ReadonlyArray<string>) =>
  [...new Set(values)].sort();

const normalizeAdditionalAddresses = (
  addresses: AdditionalAddresses | null | undefined
): AdditionalAddresses | null => {
  if (!addresses) return null;

  if ("stakeAccounts" in addresses) {
    return {
      ...addresses,
      lidoStakeAccounts: normalizeStrings(addresses.lidoStakeAccounts),
      stakeAccounts: normalizeStrings(addresses.stakeAccounts),
    };
  }

  return { ...addresses };
};

export class WalletScopeKey extends Data.TaggedClass("WalletScopeKey")<{
  readonly additionalAddresses: AdditionalAddresses | null;
  readonly address: WalletAddress;
  readonly network: WalletNetwork;
}> {
  constructor(input: {
    readonly additionalAddresses?: AdditionalAddresses | null;
    readonly address: WalletAddress;
    readonly network: WalletNetwork;
  }) {
    super({
      ...input,
      additionalAddresses: normalizeAdditionalAddresses(
        input.additionalAddresses
      ),
    });
  }
}

/**
 * A Wallet Scope as a Schema, held as it is. Its JSON form is its address,
 * network and additional addresses, which Effect UI's DevTools show.
 */
export const WalletScopeKeySchema = Schema.instanceOf(WalletScopeKey, {
  expected: "a Wallet Scope",
  toCodecJson: () =>
    Schema.link<WalletScopeKey>()(
      Schema.Struct({
        address: WalletAddress,
        network: WalletNetwork,
        additionalAddresses: Schema.NullOr(AdditionalAddresses),
      }),
      {
        decode: SchemaGetter.transform((fields) => new WalletScopeKey(fields)),
        encode: SchemaGetter.transform(
          ({ address, network, additionalAddresses }) => ({
            address,
            network,
            additionalAddresses,
          })
        ),
      }
    ),
});

export class WalletScopeOwnerKey extends Data.TaggedClass(
  "WalletScopeOwnerKey"
)<{
  readonly address: WalletAddress;
  readonly network: WalletNetwork;
}> {}

export const walletScopeOwnerKey = (
  scope: Pick<WalletScopeKey, "address" | "network">
) =>
  new WalletScopeOwnerKey({
    // Lowercasing a non-empty address keeps it non-empty, so `make` cannot throw.
    address: isEvmWalletNetwork(scope.network)
      ? WalletAddress.make(scope.address.toLowerCase())
      : scope.address,
    network: scope.network,
  });

export type WalletScopeOwner = {
  readonly address: WalletAddress;
  readonly network: WalletNetwork;
};

/** A stable child key across a wallet's address casing and extra-address updates. */
export const walletScopeOwnerId = (scope: WalletScopeOwner | null) => {
  if (scope === null) return "no-owner";
  const { network, address } = walletScopeOwnerKey(scope);
  return `${network}:${address}`;
};

export const sameWalletScopeOwner = (
  first: WalletScopeOwner,
  second: WalletScopeOwner
): boolean =>
  first.network === second.network &&
  (isEvmWalletNetwork(first.network)
    ? first.address.toLowerCase() === second.address.toLowerCase()
    : first.address === second.address);
