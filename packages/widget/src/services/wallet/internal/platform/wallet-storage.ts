/**
 * The storage the widget's wallet integrations own (`docs/wallet.md`,
 * "Persisted state"). Each SDK that lets the widget name its storage writes
 * under a widget namespace, so a host or another dapp on the page that uses
 * the same SDK keeps its own: wagmi under `wagmiStorageKey` (with every
 * family connector's markers, and TonConnect's session), and each
 * WalletConnect client under its `walletConnectStoragePrefixes` entry.
 */
import { createStorage, noopStorage, type Storage } from "@wagmi/core";

import { config } from "../../../../shared/config/widget-defaults.ts";

/** The key wagmi stores each item under, as `<key>.<item>`. */
export const wagmiStorageKey = `${config.appPrefix}@1//wagmi`;

/**
 * wagmi's storage for the widget: the page's localStorage under
 * `wagmiStorageKey`, with wagmi's default handling of a missing or full one.
 */
export const makeWagmiStorage = (): Storage => {
  const storage =
    typeof window === "undefined"
      ? undefined
      : // oxlint-disable-next-line widget/no-local-storage -- wagmi hydrates from a synchronous Web Storage; the persistence service's store is effectful
        window.localStorage;
  if (storage === undefined) {
    return createStorage({ key: wagmiStorageKey, storage: noopStorage });
  }
  return createStorage({
    key: wagmiStorageKey,
    storage: {
      getItem: (key) => storage.getItem(key),
      removeItem: (key) => storage.removeItem(key),
      setItem: (key, value) => {
        try {
          storage.setItem(key, value);
        } catch {
          // As wagmi's default storage: a full or blocked storage keeps the
          // state in memory only.
        }
      },
    },
  });
};

/** The `customStoragePrefix` of each WalletConnect client the widget creates. */
export const walletConnectStoragePrefixes = {
  /** The non-EVM protocol's SignClient. */
  protocol: "stakekit-walletconnect",
  /** AppKit's inert provider, which only presents pairings. */
  presentation: "stakekit-appkit-presentation",
  /** The EVM connector's EthereumProvider. */
  evm: "stakekit-evm-walletconnect",
} as const;
