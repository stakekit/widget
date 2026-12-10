import * as chains from "viem/chains";
import { page } from "vitest/browser";

import { setup } from "../../external-provider/setup.ts";
import { mockWalletListFactory } from "../../support/mock-connector.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import { expect, it } from "../../support/test-extend.ts";
import { serveWalletConnectOffline } from "../../support/wallet-connect-relay.ts";

// The database and store every WalletConnect client on the origin shares
// (`@walletconnect/keyvaluestorage`), and the host's own database.
const walletConnectDatabase = "WALLET_CONNECT_V2_INDEXED_DB";
const walletConnectStore = "keyvaluestorage";
const hostDatabase = "host-app";
const hostStore = "records";

/** The result of an IndexedDB request. */
const settled = <T>(request: IDBRequest<T>) => {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  return promise;
};

/** Opens `name`, creating `store` in it when the database is new. */
const openDatabase = (name: string, store: string) => {
  const open = indexedDB.open(name);
  open.onupgradeneeded = () => open.result.createObjectStore(store);
  return settled(open);
};

const writeDatabase = async (
  name: string,
  store: string,
  entries: Readonly<Record<string, string>>
) => {
  const db = await openDatabase(name, store);
  const tx = db.transaction(store, "readwrite");
  for (const [key, value] of Object.entries(entries)) {
    tx.objectStore(store).put(value, key);
  }
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  await promise;
  db.close();
};

const databaseKeys = async (name: string, store: string) => {
  const db = await openDatabase(name, store);
  const keys = await settled(
    db.transaction(store).objectStore(store).getAllKeys()
  );
  db.close();
  return keys.map(String).toSorted();
};

const session = JSON.stringify([{ topic: "live-topic" }]);

// WalletConnect keys as its storage writes them: `wc@2:<module>:<version>`,
// then `:<customStoragePrefix>` when the client has one, then `:<store>`; the
// widget's provider records as `wc@2:<provider module>:<prefix>:<name>`.
const hostWalletConnect = {
  // A host client without a storage prefix.
  "wc@2:core:0.3:keychain": "host",
  "wc@2:client:0.3:session": session,
  "wc@2:universal_provider:namespaces": "host",
  // A host client with RainbowKit's prefix, which the widget once shared.
  "wc@2:core:0.3:clientTwo:keychain": "host",
  "wc@2:client:0.3:clientTwo:session": "[]",
  // A host prefix that merely starts like the widget's.
  "wc@2:core:0.3:stakekit-walletconnect-host:keychain": "host",
};
const idleWidgetWalletConnect = {
  "wc@2:core:0.3:stakekit-evm-walletconnect:keychain": "widget",
  "wc@2:core:0.3:stakekit-evm-walletconnect:pairing": "[]",
  "wc@2:client:0.3:stakekit-evm-walletconnect:session": "[]",
  "wc@2:core:0.3:stakekit-appkit-presentation:keychain": "widget",
  "wc@2:universal_provider:stakekit-evm-walletconnect:namespaces": "{}",
  "wc@2:ethereum_provider:stakekit-evm-walletconnect:chainId": "1",
};
// A widget client that still holds a session, e.g. in another tab.
const liveWidgetWalletConnect = {
  "wc@2:core:0.3:stakekit-walletconnect:keychain": "widget",
  "wc@2:client:0.3:stakekit-walletconnect:session": session,
  "wc@2:universal_provider:stakekit-walletconnect:namespaces": "{}",
};

const hostLocalStorage = {
  "wagmi.recentConnectorId": "host-wallet",
  "wagmi.store": '{"state":{"current":"host"}}',
  "@appkit/recent_wallets": "[]",
  "ton-connect-storage_bridge-connection": "{}",
  "@StellarWalletsKit/activeAddress": "G-host",
};
const widgetWagmiKey = "sk-widget@1//wagmi";
// The wallet the widget connected on an earlier visit.
const widgetRecentConnectorKey = `${widgetWagmiKey}.recentConnectorId`;

it("clears only the widget's wallet storage when the wallet disconnects", async ({
  worker,
}) => {
  // Other test files on this origin may have loaded WalletConnect.
  await settled(indexedDB.deleteDatabase(walletConnectDatabase));
  await writeDatabase(walletConnectDatabase, walletConnectStore, {
    ...hostWalletConnect,
    ...idleWidgetWalletConnect,
    ...liveWidgetWalletConnect,
  });
  await writeDatabase(hostDatabase, hostStore, { user: "host" });
  for (const [key, value] of Object.entries(hostLocalStorage)) {
    localStorage.setItem(key, value);
  }
  localStorage.setItem(widgetRecentConnectorKey, '"mock-wallet"');

  try {
    setup(worker);
    const app = await mountWidget(
      {},
      {
        wallets: mockWalletListFactory({
          accounts: ["0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7"],
        }),
      }
    );
    const trigger = app.getByRole("button", { name: "0xB6…B2F7", exact: true });
    await expect.element(trigger).toBeVisible();
    // The widget keeps its wagmi state under its own key.
    await expect
      .poll(() => localStorage.getItem(`${widgetWagmiKey}.store`))
      .not.toBeNull();

    await trigger.click();
    await page.getByTestId("wallet-account-disconnect").click();
    await expect.element(trigger).not.toBeInTheDocument();

    await expect
      .poll(() => localStorage.getItem(widgetRecentConnectorKey))
      .toBeNull();
    const walletConnectKeys = await databaseKeys(
      walletConnectDatabase,
      walletConnectStore
    );
    expect(walletConnectKeys).toEqual(
      expect.arrayContaining(
        Object.keys({ ...hostWalletConnect, ...liveWidgetWalletConnect })
      )
    );
    expect(
      walletConnectKeys.filter((key) => key in idleWidgetWalletConnect)
    ).toEqual([]);
    expect(await databaseKeys(hostDatabase, hostStore)).toEqual(["user"]);
    expect(
      Object.fromEntries(
        Object.keys(hostLocalStorage).map((key) => [
          key,
          localStorage.getItem(key),
        ])
      )
    ).toEqual(hostLocalStorage);
  } finally {
    for (const key of Object.keys(localStorage)) {
      if (key in hostLocalStorage || key.startsWith(widgetWagmiKey)) {
        localStorage.removeItem(key);
      }
    }
    await settled(indexedDB.deleteDatabase(walletConnectDatabase));
    await settled(indexedDB.deleteDatabase(hostDatabase));
  }
});

// The provider records WalletConnect's UniversalProvider and EthereumProvider
// write without a client prefix (`wc@2:universal_provider:/namespaces`, stored
// with `/` as `:`), as a host's own provider leaves them.
const hostProviderRecords = {
  "wc@2:universal_provider:namespaces": '{"eip155":{"chains":["eip155:10"]}}',
  "wc@2:universal_provider:optionalNamespaces": "{}",
  "wc@2:universal_provider:sessionProperties": "{}",
  "wc@2:ethereum_provider:chainId": "1",
};

const widgetEvmPrefix = "stakekit-evm-walletconnect";
const widgetEvmSessionsKey = `wc@2:client:0.3:${widgetEvmPrefix}:session`;

/** A session the widget's EVM WalletConnect client restores on load. */
const widgetEvmSession = (account: string) => {
  const topic = "a".repeat(64);
  const metadata = {
    name: "Wallet",
    description: "Wallet",
    url: "https://wallet.example",
    icons: [],
  };
  const session = {
    topic,
    pairingTopic: "b".repeat(64),
    relay: { protocol: "irn" },
    // 2100-01-01, in seconds.
    expiry: 4_102_444_800,
    acknowledged: true,
    controller: "c".repeat(64),
    namespaces: {
      eip155: {
        chains: ["eip155:1"],
        accounts: [`eip155:1:${account}`],
        methods: ["eth_sendTransaction", "personal_sign"],
        events: ["chainChanged", "accountsChanged"],
      },
    },
    requiredNamespaces: {},
    optionalNamespaces: {},
    self: { publicKey: "d".repeat(64), metadata },
    peer: { publicKey: "c".repeat(64), metadata },
  };
  return {
    [widgetEvmSessionsKey]: JSON.stringify([session]),
    // The session's symmetric key, which its disconnect encrypts with.
    [`wc@2:core:0.3:${widgetEvmPrefix}:keychain`]: JSON.stringify({
      [topic]: "e".repeat(64),
    }),
  };
};

const databaseValue = async (name: string, store: string, key: string) => {
  const db = await openDatabase(name, store);
  const value: unknown = await settled(
    db.transaction(store).objectStore(store).get(key)
  );
  db.close();
  return value;
};

const clearDatabase = async (name: string, store: string) => {
  const db = await openDatabase(name, store);
  await settled(db.transaction(store, "readwrite").objectStore(store).clear());
  db.close();
};

// The real EVM WalletConnect provider restores the session (as MetaMask,
// which connects through it without the extension) and disconnects it
// through the stand-in relay.
it("keeps the host's WalletConnect provider records when an EVM WalletConnect wallet disconnects", async ({
  worker,
}) => {
  const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";
  await settled(indexedDB.deleteDatabase(walletConnectDatabase));
  await writeDatabase(walletConnectDatabase, walletConnectStore, {
    ...hostProviderRecords,
    // The origin's storage was migrated already: a first WalletConnect load
    // moves every localStorage key naming WalletConnect into the database.
    wc_storage_version: "1",
    ...widgetEvmSession(account),
  });
  // Every chain the session was requested for, so it is not stale.
  localStorage.setItem(
    `${widgetWagmiKey}.walletConnect.requestedChains`,
    JSON.stringify(Object.values(chains).map((chain) => chain.id))
  );

  try {
    setup(worker);
    serveWalletConnectOffline(worker);
    const app = await mountWidget();
    const trigger = app.getByRole("button", { name: "0xB6…B2F7", exact: true });
    await expect.element(trigger, { timeout: 10_000 }).toBeVisible();

    await trigger.click();
    await page.getByTestId("wallet-account-disconnect").click();
    await expect.element(trigger).not.toBeInTheDocument();

    // The widget's client ended its session.
    await expect
      .poll(() =>
        databaseValue(
          walletConnectDatabase,
          walletConnectStore,
          widgetEvmSessionsKey
        )
      )
      .toBeOneOf([undefined, "[]"]);
    // The host's records are neither deleted nor overwritten.
    const hostRecordsAfter: Record<string, unknown> = {};
    for (const key of Object.keys(hostProviderRecords)) {
      hostRecordsAfter[key] = await databaseValue(
        walletConnectDatabase,
        walletConnectStore,
        key
      );
    }
    expect(hostRecordsAfter).toEqual(hostProviderRecords);
  } finally {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(widgetWagmiKey)) localStorage.removeItem(key);
    }
    // The SDK keeps its connection open, which would block deleting the
    // database until the page closes.
    await clearDatabase(walletConnectDatabase, walletConnectStore);
  }
});
