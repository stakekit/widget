import type { Chain } from "viem";

import type {
  WalletConnectConnectorParameters,
  WalletConnectEvmProvider,
  WalletConnectEvmProviderEvents,
} from "../../src/services/wallet/internal/adapters/evm/wallet-connect-connector.ts";
import { createEvmWallets } from "../../src/services/wallet/internal/adapters/evm/wallets.ts";
import { acquireWagmiConfig } from "../../src/services/wallet/internal/platform/scoped-wagmi-config.ts";
import { connectorsForWallets } from "../../src/services/wallet/wallet-descriptors.ts";
import { runWalletEffect } from "./run-wallet-effect.ts";

type Events = WalletConnectEvmProviderEvents;
type Listeners = {
  [Event in keyof Events]: Set<(args: Events[Event]) => void>;
};

export type FakeEvmProvider = WalletConnectEvmProvider & {
  /** Calls the listeners of `event`, as the SDK does. */
  readonly emit: <Event extends keyof Events>(
    event: Event,
    args: Events[Event]
  ) => void;
  /** Every listener on the provider now. */
  readonly listeners: () => ReadonlyArray<unknown>;
};

/**
 * WalletConnect's EVM provider without a relay: `connect` runs `approve`
 * (which may emit `display_uri` and wait), then the session has `accounts`
 * on chain 1.
 */
export const makeFakeEvmProvider = ({
  accounts,
  approve = async () => {},
  onListen,
}: {
  readonly accounts: ReadonlyArray<string>;
  readonly approve?: (provider: FakeEvmProvider) => Promise<void>;
  /** Called after each listener is added. */
  readonly onListen?: (event: keyof Events) => void;
}): FakeEvmProvider => {
  const listeners: Listeners = {
    connect: new Set(),
    disconnect: new Set(),
    chainChanged: new Set(),
    accountsChanged: new Set(),
    session_delete: new Set(),
    display_uri: new Set(),
  };
  let session: WalletConnectEvmProvider["session"];
  const provider: FakeEvmProvider = {
    get accounts() {
      return session ? accounts : [];
    },
    chainId: 1,
    get session() {
      return session;
    },
    on: (event, listener) => {
      listeners[event].add(listener);
      onListen?.(event);
    },
    removeListener: (event, listener) => listeners[event].delete(listener),
    connect: async () => {
      await approve(provider);
      session = {
        namespaces: {
          eip155: {
            accounts: accounts.map((account) => `eip155:1:${account}`),
          },
        },
      };
    },
    enable: async () => provider.accounts,
    disconnect: async () => {
      session = undefined;
    },
    request: async () => null,
    emit: (event, args) => {
      // A snapshot: a listener may remove itself.
      for (const listener of Array.from(listeners[event])) listener(args);
    },
    listeners: () =>
      Object.values(listeners).flatMap((eventListeners) => [...eventListeners]),
  };
  return provider;
};

/** One Wallet Runtime's connectors over the page's WalletConnect provider. */
export const mountEvmWallets = (
  evmProvider: WalletConnectConnectorParameters["provider"],
  chains: readonly [Chain, ...Array<Chain>]
) => {
  const wallets = createEvmWallets({
    walletConnectPresentation: {
      connect: ({ connection }) => connection.effect,
    },
    runWalletEffect,
    walletConnectProvider: evmProvider,
  });
  return acquireWagmiConfig({
    chains,
    connectors: connectorsForWallets(
      [
        {
          groupName: "Ethereum",
          wallets: [
            wallets.metaMaskWallet,
            wallets.walletConnectWallet,
            wallets.ledgerWallet,
          ],
        },
      ],
      { appName: "StakeKit", projectId: "project-id" }
    ),
    storage: null,
  });
};
