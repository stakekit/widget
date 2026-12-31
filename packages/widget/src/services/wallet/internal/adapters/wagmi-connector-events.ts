import type { Connector } from "@wagmi/core";

import type { WalletRoutingId } from "../../../../domain/wallet/network.ts";
import { toWagmiAccounts, toWagmiChainId } from "../wagmi-seam.ts";

export type WagmiConnectorEvents = Pick<
  Connector,
  "onAccountsChanged" | "onChainChanged" | "onDisconnect"
>;

/**
 * Forwards a non-EVM connector's account, chain, and disconnect notifications
 * to wagmi. Chain ids pass through unchanged unless the connector supplies its
 * own mapping.
 */
export const makeWagmiConnectorEvents = (
  emitter: Connector["emitter"],
  mapChainId: (chainId: string) => WalletRoutingId = (chainId) => chainId
): WagmiConnectorEvents => ({
  onAccountsChanged: (accounts) => {
    if (accounts.length === 0) {
      emitter.emit("disconnect");
    } else {
      emitter.emit("change", { accounts: toWagmiAccounts(accounts) });
    }
  },
  onChainChanged: (chainId) => {
    emitter.emit("change", { chainId: toWagmiChainId(mapChainId(chainId)) });
  },
  onDisconnect: () => {
    emitter.emit("disconnect");
  },
});

/**
 * Reports the wallet's own account changes to wagmi. Wallet adapters announce
 * the same accounts again, and the widget's own connects and disconnects too;
 * only a change to a connected wallet is news. No account left means the
 * wallet disconnected.
 */
export const followAccounts = ({
  onAccountsChanged,
}: Pick<WagmiConnectorEvents, "onAccountsChanged">) => {
  let connected: ReadonlyArray<string> = [];
  return {
    /** The accounts a connect gives wagmi. */
    connected: (accounts: ReadonlyArray<string>) => {
      connected = accounts;
    },
    /** The widget is disconnecting the wallet itself. */
    disconnected: () => {
      connected = [];
    },
    /** The accounts the wallet shares now. */
    reported: (accounts: ReadonlyArray<string>) => {
      const unchanged =
        accounts.length === connected.length &&
        accounts.every((account, index) => account === connected[index]);
      if (connected.length === 0 || unchanged) return;
      connected = accounts;
      onAccountsChanged([...accounts]);
    },
  };
};
