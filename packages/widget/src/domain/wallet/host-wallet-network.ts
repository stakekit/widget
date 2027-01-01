import {
  getWalletRoutingId,
  isEvmWalletNetwork,
  type WalletEvmNetwork,
  WalletNetwork,
  type WalletRoutingId,
} from "./network.ts";

/** The networks outside EVM that `SKTx` has a transaction for. */
const nonEvmNetworks = [
  "solana",
  "ton",
  "tron",
  "bittensor",
] as const satisfies ReadonlyArray<WalletNetwork>;

/**
 * A network whose transactions a `generic` host wallet can be handed, as an
 * `SKTx`. The External Provider's decoder handles each one; the Widget offers
 * such a wallet no other network. A Raw External Provider has no such limit.
 */
export type HostWalletNetwork =
  | WalletEvmNetwork
  | (typeof nonEvmNetworks)[number];

export const isHostWalletNetwork = (
  network: string
): network is HostWalletNetwork =>
  isEvmWalletNetwork(network) ||
  nonEvmNetworks.some((candidate) => candidate === network);

const hostWalletChainIds: ReadonlySet<WalletRoutingId> = new Set(
  WalletNetwork.literals
    .filter(isHostWalletNetwork)
    .map((network) => getWalletRoutingId(network))
);

/** Whether `chainId` is the Wallet Routing ID of a `HostWalletNetwork`. */
export const isHostWalletChainId = (chainId: WalletRoutingId): boolean =>
  hostWalletChainIds.has(chainId);
