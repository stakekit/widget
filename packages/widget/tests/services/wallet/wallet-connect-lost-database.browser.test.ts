import { expect, it, onTestFinished, vi } from "vitest";

import { walletConnectStorage } from "../../../src/services/wallet/internal/platform/wallet-storage.ts";
import { failPageDatabases } from "../../support/blocked-storage.ts";

// In a file of its own: the page's storage is chosen once.
const storage = walletConnectStorage("lost-database");
const sessionKey = "wc@2:client:0.3:lost-database//session";
const messagesKey = "wc@2:core:0.3:lost-database//messages";

/** The connection the page's storage uses now. */
const currentConnection = async () => {
  const transactions = vi.spyOn(IDBDatabase.prototype, "transaction");
  try {
    await storage.getKeys();
    const connection: unknown = transactions.mock.contexts.at(-1);
    if (!(connection instanceof IDBDatabase))
      throw new Error("The storage used no database");
    return connection;
  } finally {
    transactions.mockRestore();
  }
};

it.each<[string, (connection: IDBDatabase) => void]>([
  [
    "reported",
    (connection) => {
      Object.defineProperty(connection, "transaction", {
        value: () => {
          throw new DOMException(
            "Connection to Indexed Database server lost",
            "UnknownError"
          );
        },
      });
      connection.dispatchEvent(new Event("close"));
    },
  ],
  ["did not report", (connection) => connection.close()],
])(
  "stores WalletConnect's records after a close the browser %s",
  async (_name, close) => {
    await storage.setItem(sessionKey, [{ topic: "before" }]);
    close(await currentConnection());

    // At once, as a client stores a message and what it changed.
    await Promise.all([
      storage.setItem(messagesKey, { topic: "after" }),
      storage.setItem("wc@2:core:0.3:lost-database//version", "0.3"),
    ]);

    expect(await storage.getItem(messagesKey)).toEqual({ topic: "after" });
    expect(await storage.getItem(sessionKey)).toEqual([{ topic: "before" }]);
  }
);

it("fails a use while the lost database cannot be opened, and has its records after", async () => {
  await storage.setItem(sessionKey, [{ topic: "kept" }]);
  (await currentConnection()).close();
  const allowDatabases = failPageDatabases();
  onTestFinished(allowDatabases);

  await expect(storage.getItem(sessionKey)).rejects.toBeInstanceOf(
    DOMException
  );
  allowDatabases();

  expect(await storage.getItem(sessionKey)).toEqual([{ topic: "kept" }]);
});
