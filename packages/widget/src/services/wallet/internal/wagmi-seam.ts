import type { Address } from "viem";

import type { WalletRoutingId } from "../../../domain/wallet/network.ts";

/** Reads a connector-reported chain id: numeric strings are numbers, anything else is a Cosmos chain reference. */
export const parseWalletRoutingId = (chainId: string): WalletRoutingId => {
  const numericChainId = Number(chainId);

  return Number.isNaN(numericChainId) ? chainId : numericChainId;
};

/** Hands a routing id to wagmi, which stores it unchanged as the connection's `chainId`. */
export const toWagmiChainId = (routingId: WalletRoutingId): number =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi types Chain["id"] and connector chain ids as number; Cosmos chain references travel through that slot as strings at runtime
  routingId as number;

/** Reads a chain id back from wagmi, where Cosmos chain references sit in the numeric slot. */
export const fromWagmiChainId = (chainId: number): WalletRoutingId => chainId;

/** Hands a connected account to wagmi, which stores it unchanged. */
export const toWagmiAccount = (address: string): Address =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi types connector accounts as EVM Address; non-EVM connectors carry their native address formats through that slot
  address as Address;

/** Hands a connector's account list to wagmi as the same array. */
export const toWagmiAccounts = (
  addresses: readonly string[]
): readonly Address[] =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi types connector accounts as EVM Address; non-EVM connectors carry their native address formats through that slot
  addresses as readonly Address[];
