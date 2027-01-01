import type { Config } from "@wagmi/core";
import type { Chain } from "viem";

import type {
  WalletConnectConnectorParameters,
  WalletConnectEvmProvider,
  WalletConnectEvmProviderEvents,
} from "../../src/services/wallet/internal/adapters/evm/wallet-connect-connector.ts";
import { createEvmWallets } from "../../src/services/wallet/internal/adapters/evm/wallets.ts";
import { acquireWagmiConfig } from "../../src/services/wallet/internal/platform/scoped-wagmi-config.ts";
import type { WalletConnectPresentation } from "../../src/services/wallet/internal/platform/wallet-connect-presentation.ts";
import type { RunWalletEffect } from "../../src/services/wallet/internal/runtime/effect-runner.ts";
import { connectorsForWallets } from "../../src/services/wallet/wallet-descriptors.ts";
import { runWalletEffect } from "./run-wallet-effect.ts";
import { stubWalletModal } from "./wallet-modal.ts";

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
 * (which may emit `display_uri` and wait), then the session has the `approved`
 * accounts and is on the first one's chain. As the SDK, it switches to an
 * approved chain by itself; the wallet refuses any other.
 */
export const makeFakeEvmProvider = ({
  accounts = [],
  approved = accounts.map((account) => `eip155:1:${account}`),
  approve = async () => {},
  acknowledgeEnd = async () => {},
  onListen,
}: {
  /** The accounts approved on chain 1. */
  readonly accounts?: ReadonlyArray<string>;
  /** Every approved account as `eip155:<chain>:<address>`, in wallet order. */
  readonly approved?: ReadonlyArray<string>;
  readonly approve?: (provider: FakeEvmProvider) => Promise<void>;
  /** The relay's answer to a disconnect, which ends the session. */
  readonly acknowledgeEnd?: () => Promise<void>;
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
  let chainId = 1;
  const chainOf = (account: string) => Number(account.split(":")[1]);
  const provider: FakeEvmProvider = {
    get accounts() {
      return session
        ? approved
            .filter((account) => chainOf(account) === chainId)
            .map((account) => account.split(":")[2] ?? "")
        : [];
    },
    get chainId() {
      return chainId;
    },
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
      session = { namespaces: { eip155: { accounts: approved } } };
      chainId = approved.map(chainOf)[0] ?? 1;
    },
    enable: async () => provider.accounts,
    disconnect: async () => {
      await acknowledgeEnd();
      session = undefined;
      chainId = 1;
    },
    request: async ({ method, params: [parameter] }) => {
      const requested =
        parameter && "chainId" in parameter ? Number(parameter.chainId) : 0;
      if (
        method !== "wallet_switchEthereumChain" ||
        !approved.map(chainOf).includes(requested)
      )
        throw Object.assign(new Error("Unsupported chains"), { code: 5100 });
      chainId = requested;
      provider.emit("chainChanged", `0x${requested.toString(16)}`);
      return null;
    },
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
  chains: readonly [Chain, ...Array<Chain>],
  options: {
    readonly storage?: Config["storage"];
    readonly runWalletEffect?: RunWalletEffect;
    /** Presents nothing by default. */
    readonly presentation?: WalletConnectPresentation;
  } = {}
) => {
  const wallets = createEvmWallets({
    walletConnectPresentation: options.presentation ?? {
      connect: ({ connection }) => connection.effect,
    },
    runWalletEffect: options.runWalletEffect ?? runWalletEffect,
    walletConnectProvider: evmProvider,
    walletModal: stubWalletModal(),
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
    storage: options.storage ?? null,
  });
};
