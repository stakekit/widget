import { createStorage, noopStorage } from "@wagmi/core";
import { expect, it, onTestFinished, vi } from "vitest";

import { getTonConnectors } from "../../../src/services/wallet/internal/adapters/ton/ton-connector.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";
import { stubWalletModal } from "../../support/wallet-modal.ts";

/** Where every TON Connect UI on the page keeps the wallet it opens. */
const walletInfoKey = "ton-connect-ui_wallet-info";

// Over the real SDK, whose UI would delete the record.
it("leaves the wallet record of a host's TON Connect UI in place", async () => {
  const hostRecord = JSON.stringify({
    name: "Tonkeeper",
    openMethod: "universal-link",
  });
  localStorage.setItem(walletInfoKey, hostRecord);
  onTestFinished(() => localStorage.removeItem(walletInfoKey));
  const wallet = getTonConnectors({
    runWalletEffect,
    tonConnectManifestUrl: undefined,
    walletModal: stubWalletModal(),
  }).wallets[0];
  if (!wallet) throw new Error("TonConnect wallet missing");

  const connector = wallet({} as never).createConnector({} as never)({
    emitter: { emit: vi.fn() },
    storage: createStorage({ storage: noopStorage }),
  } as never);

  // Answers once the widget looked for a session of its own.
  expect(await connector.isAuthorized()).toBe(false);
  expect(localStorage.getItem(walletInfoKey)).toBe(hostRecord);
});
