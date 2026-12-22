import { expect, it, onTestFinished } from "vitest";

import { walletConnectStorage } from "../../../src/services/wallet/internal/platform/wallet-storage.ts";
import { blockPageStorage } from "../../support/blocked-storage.ts";

it("keeps WalletConnect's records in memory where the page may not open a database", async () => {
  onTestFinished(blockPageStorage());
  const storage = walletConnectStorage("widget");
  const sessions = [{ topic: "a" }];

  await storage.setItem("wc@2:client:0.3:widget//session", sessions);
  await storage.setItem("wc@2:universal_provider:/namespaces", "{}");
  await storage.setItem("wc@2:core:0.3:widget//version", "0.3");

  // Each record reads back as the SDK's own storage gives it.
  expect(await storage.getItem("wc@2:client:0.3:widget//session")).toEqual(
    sessions
  );
  expect(await storage.getEntries()).toEqual(
    expect.arrayContaining([
      ["wc@2:client:0.3:widget:session", sessions],
      ["wc@2:core:0.3:widget:version", 0.3],
    ])
  );
  expect(await storage.getKeys()).toHaveLength(3);

  await storage.removeItem("wc@2:client:0.3:widget//session");
  expect(
    await storage.getItem("wc@2:client:0.3:widget//session")
  ).toBeUndefined();
});
