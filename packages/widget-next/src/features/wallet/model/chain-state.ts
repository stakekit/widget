import type { NormalizedWalletState } from "#legacy/services/wallet/wallet-state.ts";

import type { ChainState } from "../../../services/host-events/host-events.ts";

/**
 * The chain state the host's `chain-picker` reads (`yield-chain-state`,
 * spec §2): a connected wallet whose connector can switch chains is on its
 * chain and can switch to its connector's chains. `null` otherwise: the host
 * has nothing to pick, and `switchChain` nothing to switch.
 */
export const walletChainState = (
  connection: NormalizedWalletState
): ChainState | null =>
  connection.status === "connected" &&
  connection.connector.switchChain !== undefined
    ? {
        selectedChainId: connection.chain.id,
        chainIds: connection.connectorChains.map((chain) => chain.id),
      }
    : null;
