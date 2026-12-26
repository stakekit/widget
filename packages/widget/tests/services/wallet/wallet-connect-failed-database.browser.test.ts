import { expect, it, onTestFinished } from "vitest";

import { walletConnectStorage } from "../../../src/services/wallet/internal/platform/wallet-storage.ts";
import { failPageDatabases } from "../../support/blocked-storage.ts";

// In a file of its own: the page's storage is chosen once.
it("keeps WalletConnect's records in memory where opening a database fails", async () => {
  onTestFinished(failPageDatabases());
  const storage = walletConnectStorage("widget");
  const pairings = [{ topic: "a" }];

  // Asked for at once, as a client starting up does.
  await Promise.all([
    storage.setItem("wc@2:core:0.3:widget//pairing", pairings),
    storage.setItem("wc@2:core:0.3:widget//version", "0.3"),
  ]);

  expect(await storage.getItem("wc@2:core:0.3:widget//pairing")).toEqual(
    pairings
  );
  expect(await storage.getKeys()).toHaveLength(2);
});
