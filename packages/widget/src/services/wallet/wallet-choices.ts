import type { ChainState } from "../../domain/host-events/contract.ts";
import { isEvmWalletNetwork } from "../../domain/wallet/network.ts";
import { isHostExternalProvider } from "./external-provider-connector-id.ts";
import {
  canSwitchNetwork,
  canDisconnect,
} from "./internal/runtime/capabilities.ts";
import {
  type WalletCommandIdentity,
  walletCommandIdentity,
} from "./wallet-command-identity.ts";
import { isRawExternalProvider } from "./wallet-connectors.ts";
import type { Chain } from "./wallet-descriptors.ts";
import type { NormalizedWalletState, WalletState } from "./wallet-state.ts";

export type WalletChoices = Readonly<{
  host: ChainState | null;
  chains: ReadonlyArray<Chain>;
  accountRequired: ReadonlySet<number> | undefined;
  currentChain: Chain | null;
  canDisconnect: boolean;
  walletName: string | undefined;
  otherAccounts: ReadonlyArray<string>;
  addAccount: WalletCommandIdentity | null;
}>;

const otherAccounts = (
  connection: NormalizedWalletState
): ReadonlyArray<string> => {
  if (!connection.ledgerAccounts?.length || connection.network === null)
    return [];
  const evm = isEvmWalletNetwork(connection.network);
  const current = evm ? connection.address.toLowerCase() : connection.address;
  const addresses: string[] = [];
  for (const { address } of connection.ledgerAccounts) {
    if ((evm ? address.toLowerCase() : address) !== current)
      addresses.push(address);
  }
  return addresses;
};

/**
 * The choices for one Wallet State. Hosts see the connector's chain IDs in
 * connector order, except a Raw External Provider, whose networks have no
 * public chain ID. In a picker, networks still needing an account come last.
 * A wallet on an unsupported network can still offer a way back.
 */
export const walletChoices = ({
  connection,
  ledger,
}: WalletState): WalletChoices => {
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
  const accountRequired =
    ledger.disabledChains.length === 0
      ? undefined
      : new Set(ledger.disabledChains.map(({ id }) => id));
  const chains =
    accountRequired === undefined
      ? connectorChains
      : [
          ...connectorChains.filter(({ id }) => !accountRequired.has(id)),
          ...ledger.disabledChains,
        ];
  return {
    host,
    chains,
    accountRequired,
    currentChain: connectorChains.find(({ id }) => id === chain?.id) ?? null,
    canDisconnect: connector !== null && canDisconnect(connector),
    walletName:
      connector !== null && !isHostExternalProvider(connector)
        ? connector.name
        : undefined,
    otherAccounts: otherAccounts(connection),
    addAccount: connection.isLedgerLiveAccountPlaceholder
      ? walletCommandIdentity(connection)
      : null,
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
