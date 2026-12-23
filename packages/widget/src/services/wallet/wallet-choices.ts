import type { ChainState } from "../../domain/host-events/contract.ts";
import { isHostExternalProvider } from "./external-provider-connector-id.ts";
import {
  canSwitchNetwork,
  canDisconnect,
} from "./internal/runtime/capabilities.ts";
import { isRawExternalProvider } from "./wallet-connectors.ts";
import type { Chain } from "./wallet-descriptors.ts";
import type { NormalizedWalletState } from "./wallet-state.ts";

export type WalletChoices = Readonly<{
  host: ChainState | null;
  currentChain: Chain | null;
  canDisconnect: boolean;
  walletName: string | undefined;
}>;

/**
 * The choices for one Wallet State. Hosts see the connector's chain IDs in
 * connector order, except a Raw External Provider, whose networks have no
 * public chain ID.
 */
export const walletChoices = (
  connection: NormalizedWalletState
): WalletChoices => {
  const { connector, connectorChains, chain } = connection;
  const host: ChainState | null =
    connection.status === "connected" &&
    canSwitchNetwork(connection) &&
    !isRawExternalProvider(connector)
      ? {
          selectedChainId: connection.chain.id,
          chainIds: connectorChains.map(({ id }) => id),
        }
      : null;
  return {
    host,
    currentChain: connectorChains.find(({ id }) => id === chain?.id) ?? null,
    canDisconnect: connector !== null && canDisconnect(connector),
    walletName:
      connector !== null && !isHostExternalProvider(connector)
        ? connector.name
        : undefined,
  };
};

export type WalletNetworkRecovery =
  | { readonly _tag: "SwitchChain"; readonly chains: ReadonlyArray<Chain> }
  | { readonly _tag: "SwitchManually"; readonly chains: ReadonlyArray<Chain> }
  | { readonly _tag: "Connect" }
  | { readonly _tag: "Unavailable" };

/** A feature names the networks it accepts, not how the wallet reaches them. */
export const walletNetworkRecovery = (
  connection: NormalizedWalletState,
  accepts: (chainId: number) => boolean,
  preferred?: number
): WalletNetworkRecovery => {
  if (!connection.connector) return { _tag: "Connect" };
  const chains: Chain[] = [];
  for (const chain of connection.connectorChains) {
    if (!accepts(chain.id)) continue;
    if (chain.id === preferred) chains.unshift(chain);
    else chains.push(chain);
  }
  if (chains.length === 0) return { _tag: "Unavailable" };
  return canSwitchNetwork(connection)
    ? { _tag: "SwitchChain", chains }
    : { _tag: "SwitchManually", chains };
};
