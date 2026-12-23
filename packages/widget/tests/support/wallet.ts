import { mock } from "@wagmi/connectors";
import { type Connector, createConfig, http } from "@wagmi/core";
import { Schema } from "effect";
import { mainnet } from "viem/chains";

import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import type { WalletRoutingId } from "../../src/domain/wallet/network.ts";
import type { WalletShare } from "../../src/features/wallet/index.ts";
import { walletChoices } from "../../src/services/wallet/wallet-choices.ts";
import type { Chain } from "../../src/services/wallet/wallet-descriptors.ts";
import {
  disconnectedLedgerConnectorState,
  disconnectedNormalizedWalletState,
  type NormalizedWalletState,
} from "../../src/services/wallet/wallet-state.ts";

const walletAddress = "0x1111111111111111111111111111111111111111";

const config = createConfig({
  chains: [mainnet],
  connectors: [mock({ accounts: [walletAddress] })],
  transports: { [mainnet.id]: http() },
  storage: null,
  multiInjectedProviderDiscovery: false,
});

/** A wagmi mock connector, as the Widget's own wallets are. */
export const mockConnector = config.connectors[0]!;

/** A Raw External Provider's connector, as far as Wallet State readers see it. */
export const rawConnector = {
  ...mockConnector,
  isRawExternalProvider: () => true,
  hostChainFor: (chain: WalletRoutingId | undefined) => chain,
} as Connector;

/** A wallet connected to `chain` through the mock connector. */
export const connectedWallet = ({
  address = walletAddress,
  chain = mainnet,
  connectorChains = [mainnet],
}: Readonly<{
  address?: string;
  chain?: Chain;
  connectorChains?: Array<Chain>;
}> = {}): Extract<NormalizedWalletState, { status: "connected" }> => ({
  status: "connected",
  address: Schema.decodeSync(WalletAddress)(address),
  additionalAddresses: null,
  chain,
  connector: mockConnector,
  connectorChains,
  network: "ethereum",
  isLedgerLive: false,
  isLedgerLiveAccountPlaceholder: false,
  ledgerAccounts: [],
});

/** A wallet connected through `connector` on a chain the Widget does not know. */
export const unsupportedWallet = ({
  connector = mockConnector,
  connectorChains = [mainnet],
}: Readonly<{
  connector?: NormalizedWalletState["connector"];
  connectorChains?: Array<Chain>;
}> = {}): Extract<NormalizedWalletState, { status: "unsupported" }> => ({
  ...disconnectedNormalizedWalletState,
  status: "unsupported",
  address: Schema.decodeSync(WalletAddress)(walletAddress),
  connector,
  connectorChains,
});

/** What the wallet scope's owner shares for `connection`. */
export const walletShare = (
  connection: NormalizedWalletState = disconnectedNormalizedWalletState
): WalletShare => ({
  ready: true,
  unavailable: false,
  connection,
  choices: walletChoices({
    connection,
    ledger: disconnectedLedgerConnectorState,
  }),
  noEnabledNetworks: false,
  externalProviderChainsEnabled: true,
});
