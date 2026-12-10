/**
 * The storage the widget's wallet integrations own (`docs/wallet.md`,
 * "Persisted state"). Each SDK that lets the widget name its storage writes
 * under a widget namespace, so a host or another dapp on the page that uses
 * the same SDK keeps its own: wagmi under `wagmiStorageKey` (with every
 * family connector's markers, and TonConnect's session), and each
 * WalletConnect client under its `walletConnectStoragePrefixes` entry, its
 * provider records included (`namespacedWalletConnectStorage`).
 */
import { createStorage, noopStorage, type Storage } from "@wagmi/core";
import type { IKeyValueStorage } from "@walletconnect/keyvaluestorage";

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

// WalletConnect's storage (`@walletconnect/keyvaluestorage`) keeps every
// client of the origin in one store and writes a client's key as
// `wc@2:<module>:<version>:<customStoragePrefix>:<name>` (each `/` turned
// into `:`). Its UniversalProvider and EthereumProvider write their records
// as `wc@2:universal_provider:<name>` and `wc@2:ethereum_provider:<name>`,
// without the prefix: every provider on the origin shares them, and a
// UniversalProvider whose client holds no session deletes every
// `wc@2:universal_provider:*` record. The widget's providers keep theirs as
// `wc@2:<provider module>:<customStoragePrefix>:<name>`.
const providerRecord = /^(wc@2:(?:universal_provider|ethereum_provider):)(.*)$/;

/** Whether `key` is an entry of the widget's WalletConnect client `prefix`. */
export const ownsWalletConnectKey =
  (prefix: string) =>
  (key: IDBValidKey): boolean => {
    if (typeof key !== "string" || !key.startsWith("wc@2:")) return false;
    const segments = key.split(":");
    return providerRecord.test(key)
      ? segments[2] === prefix
      : segments[3] === prefix;
  };

/**
 * `storage` for the WalletConnect client `prefix`: the providers' records go
 * under the prefix, and other clients' records are out of their sight, so
 * neither reads, overwrites nor deletes another's.
 */
export const namespacedWalletConnectStorage = (
  prefix: string,
  storage: IKeyValueStorage
): IKeyValueStorage => {
  const stored = (key: string) => key.replace(providerRecord, `$1${prefix}:$2`);
  const own = `${prefix}:`;
  /** The key the SDK knows `key` by, or `undefined` for another client's. */
  const known = (key: string): string | undefined => {
    const record = providerRecord.exec(key);
    if (record === null) return key;
    const [, module = "", name = ""] = record;
    return name.startsWith(own) ? module + name.slice(own.length) : undefined;
  };
  return {
    getKeys: async () =>
      (await storage.getKeys()).flatMap((key) => known(key) ?? []),
    getEntries: async <T>() =>
      (await storage.getEntries<T>()).flatMap(
        ([key, value]): Array<[string, T]> => {
          const name = known(key);
          return name === undefined ? [] : [[name, value]];
        }
      ),
    getItem: (key) => storage.getItem(stored(key)),
    setItem: (key, value) => storage.setItem(stored(key), value),
    removeItem: (key) => storage.removeItem(stored(key)),
  };
};
