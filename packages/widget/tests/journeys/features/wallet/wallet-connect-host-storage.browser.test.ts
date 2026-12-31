/**
 * Loading WalletConnect leaves the page's localStorage alone. The SDK's
 * default storage (`@walletconnect/keyvaluestorage`), on an origin whose
 * IndexedDB holds no `wc_storage_version`, moves every localStorage key that
 * names WalletConnect into its database and deletes it from localStorage: a
 * host's keys and the widget's own. AppKit and WalletConnect are the real
 * SDKs, offline against a stand-in relay (`wallet-connect-relay.ts`).
 */
import { page } from "vitest/browser";

import { mountWidget } from "../../support/mount-widget.ts";
import { expect, it } from "../../support/test-extend.ts";
import { serveWalletConnectOffline } from "../../support/wallet-connect-relay.ts";

const walletConnectDatabase = "WALLET_CONNECT_V2_INDEXED_DB";
const walletConnectStore = "keyvaluestorage";

/** The result of an IndexedDB request. */
const settled = <T>(request: IDBRequest<T>) => {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  return promise;
};

const walletConnectKeys = async () => {
  const open = indexedDB.open(walletConnectDatabase);
  open.onupgradeneeded = () =>
    open.result.createObjectStore(walletConnectStore);
  const db = await settled(open);
  const keys = await settled(
    db
      .transaction(walletConnectStore)
      .objectStore(walletConnectStore)
      .getAllKeys()
  );
  db.close();
  return keys.map(String);
};

// Keys a host, or another dapp on the origin, keeps in localStorage whose
// names the SDK's migration matches (`walletconnect`, `wallet_connect`,
// `wc@`, `wc_`, in any case).
const hostLocalStorage = {
  walletconnect: '{"connected":true}',
  "host:WalletConnect:lastWallet": '"host-wallet"',
  "wagmi.walletConnect.requestedChains": "[1]",
  "wc@2:client:0.3:session": "[]",
  "host:wallet_connect:theme": '"dark"',
  "host:wc_settings": "{}",
};
// The widget's own: the chains its EVM WalletConnect session was requested
// for, and the protocol's hint that it may hold sessions.
const widgetLocalStorage = {
  "sk-widget@1//wagmi.walletConnect.requestedChains": "[1]",
  "sk-widget@1//walletConnectSessions": "false",
};

it("keeps the page's localStorage keys naming WalletConnect when WalletConnect loads", async ({
  worker,
}) => {
  // An origin where no WalletConnect storage was migrated yet.
  await settled(indexedDB.deleteDatabase(walletConnectDatabase));
  const seeded = { ...hostLocalStorage, ...widgetLocalStorage };
  for (const [key, value] of Object.entries(seeded)) {
    localStorage.setItem(key, value);
  }

  try {
    serveWalletConnectOffline(worker);
    const app = await mountWidget();
    await app.getByRole("button", { name: "Connect wallet" }).first().click();
    await app.getByTestId("connect-wallet-evm-walletConnect").click();
    // AppKit presents the EVM provider's pairing.
    await expect
      .element(page.getByTestId("wui-qr-code"), { timeout: 10_000 })
      .toBeVisible();
    // The widget's client stored its state.
    await expect
      .poll(walletConnectKeys)
      .toEqual(
        expect.arrayContaining([
          expect.stringMatching(/:stakekit-evm-walletconnect:/),
        ])
      );

    expect(
      Object.fromEntries(
        Object.keys(seeded).map((key) => [key, localStorage.getItem(key)])
      )
    ).toEqual(seeded);
    // Nor are they copied into WalletConnect's database, or the origin
    // marked migrated, which would skip a host SDK's own migration.
    expect(
      (await walletConnectKeys()).filter(
        (key) => key in seeded || key === "wc_storage_version"
      )
    ).toEqual([]);
  } finally {
    await page.getByTestId("w3m-header-close").click();
    for (const key of Object.keys(seeded)) localStorage.removeItem(key);
    // The SDK keeps its connection open, which would block deleting the
    // database until the page closes.
    const open = await settled(indexedDB.open(walletConnectDatabase));
    await settled(
      open
        .transaction(walletConnectStore, "readwrite")
        .objectStore(walletConnectStore)
        .clear()
    );
    open.close();
  }
});
