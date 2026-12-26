import { describe, expect, it, vi } from "@effect/vitest";
import type { Connector } from "@wagmi/core";
import { Effect, Schema } from "effect";

import { getStellarConnectors } from "../../../src/services/wallet/internal/adapters/stellar/stellar-connector.ts";
import type {
  StellarConnection,
  StellarWalletClient,
} from "../../../src/services/wallet/internal/platform/stellar-wallets-kit-platform.ts";
import { WalletConnectTopic } from "../../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import { signWithConnector } from "../../support/connector-signer.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";

const address = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const topic = Schema.decodeSync(WalletConnectTopic)("session-topic");

const makeClient = (id: StellarWalletClient["id"]): StellarWalletClient => ({
  availability: { _tag: "Remote" },
  connect: Effect.succeed({ address }),
  disconnect: Effect.void,
  iconUrl: `https://example.com/${id}.png`,
  id,
  name: id,
  reconnect: () => Effect.succeed({ address }),
  signTransaction: () => Effect.succeed({ signedTxXdr: "signed-xdr" }),
  subscribe: () => () => {},
});

const clients = [
  makeClient("freighter"),
  makeClient("albedo"),
  makeClient("xbull"),
  makeClient("lobstr"),
  makeClient("stellar-wallet-connect"),
] as const;

const createConnectorForTest = ({
  client = clients[0],
  items = {},
}: {
  client?: StellarWalletClient;
  /** What is stored; share it between connectors of one page or a reload. */
  items?: Record<string, unknown>;
} = {}) => {
  const group = getStellarConnectors({
    clients: [client],
    runWalletEffect,
  });
  const wallet = group.wallets[0];
  if (!wallet) throw new Error("Stellar wallet missing");
  const factory = wallet({} as never).createConnector({} as never);
  const storage = {
    getItem: vi.fn(async (key: string) => items[key]),
    removeItem: vi.fn(async (key: string) => {
      delete items[key];
    }),
    setItem: vi.fn(async (key: string, value: unknown) => {
      items[key] = value;
    }),
  };
  const emitter = { emit: vi.fn() };
  const connector = factory({
    emitter,
    storage,
  } as never) as unknown as Connector & {
    connect: (input?: { isReconnecting?: boolean }) => Promise<{
      accounts: readonly [string, ...string[]];
      chainId: number;
    }>;
    getAccounts: () => Promise<readonly string[]>;
  };
  return { connector, emitter, storage };
};

describe("Stellar connector", () => {
  it("validates a saved connection through the selected wallet client", async () => {
    const reconnect = vi.fn(() => Effect.succeed({ address }));
    const client = { ...clients[0], reconnect };
    const { connector } = createConnectorForTest({
      client,
      items: { "stellar.reconnect.freighter": { address } },
    });

    await expect(
      connector.connect({ isReconnecting: true })
    ).resolves.toMatchObject({ accounts: [address] });
    expect(reconnect).toHaveBeenCalledWith(
      expect.objectContaining({ address })
    );
  });

  it("restores the WalletConnect session it last connected", async () => {
    const reconnect = vi.fn(() => Effect.succeed({ address, topic }));
    const client = {
      ...clients[4],
      connect: Effect.succeed({ address, topic }),
      reconnect,
    };
    const items = {};
    const { connector } = createConnectorForTest({ client, items });
    await connector.connect();

    const reloaded = createConnectorForTest({ client, items });
    await reloaded.connector.connect({ isReconnecting: true });

    expect(reconnect).toHaveBeenCalledWith(
      expect.objectContaining({ address, topic })
    );
  });

  it("keeps the connected wallet restorable when an abandoned connect is approved later", async () => {
    const items = {};
    const approval = Promise.withResolvers<void>();
    const freighter = createConnectorForTest({
      client: {
        ...clients[0],
        connect: Effect.promise(() => approval.promise).pipe(
          Effect.as({ address })
        ),
      },
      items,
    });
    const abandoned = freighter.connector.connect();
    const walletConnect = createConnectorForTest({ client: clients[4], items });
    await walletConnect.connector.connect();

    approval.resolve();
    await abandoned;

    await expect(walletConnect.connector.isAuthorized()).resolves.toBe(true);
  });

  it("clears saved connection state when live validation fails", async () => {
    const client = {
      ...clients[0],
      reconnect: () => Effect.fail(new Error("session expired") as never),
    };
    const { connector } = createConnectorForTest({
      client,
      items: { "stellar.reconnect.freighter": { address } },
    });
    await expect(connector.isAuthorized()).resolves.toBe(true);

    await expect(connector.connect({ isReconnecting: true })).rejects.toThrow(
      "session expired"
    );
    await expect(connector.isAuthorized()).resolves.toBe(false);
  });

  it("rolls back a connection when persistence fails", async () => {
    const disconnect = vi.fn();
    const client = { ...clients[0], disconnect: Effect.sync(disconnect) };
    const { connector, storage } = createConnectorForTest({ client });
    storage.setItem.mockRejectedValueOnce(new Error("storage unavailable"));

    await expect(connector.connect()).rejects.toThrow("storage unavailable");
    await expect(connector.getAccounts()).resolves.toEqual([]);
    expect(disconnect).toHaveBeenCalledOnce();
    await expect(connector.isAuthorized()).resolves.toBe(false);
  });

  it.effect("keeps the connection when signing fails", () =>
    Effect.gen(function* () {
      const client = {
        ...clients[0],
        signTransaction: () =>
          Effect.fail(new Error("wallet operation failed") as never),
      };
      const { connector, emitter, storage } = createConnectorForTest({
        client,
      });
      yield* Effect.promise(() => connector.connect());

      expect(
        yield* Effect.flip(
          signWithConnector(connector, {
            address,
            network: "stellar",
            tx: "unsigned-xdr",
          })
        )
      ).toMatchObject({
        _tag: "WalletSigningError",
        cause: { message: "wallet operation failed" },
      });

      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        address,
      ]);
      expect(storage.removeItem).not.toHaveBeenCalled();
      expect(emitter.emit).not.toHaveBeenCalledWith("disconnect");
    })
  );

  it.effect("saves the account the wallet switched to for the reload", () =>
    Effect.gen(function* () {
      const switched =
        "GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6";
      let report: (next: StellarConnection | null) => void = () => {};
      const { connector, storage } = createConnectorForTest({
        client: {
          ...clients[4],
          subscribe: (listener) => {
            report = listener;
            return () => {};
          },
        },
      });
      yield* Effect.promise(() => connector.connect());

      report({ address: switched, topic });

      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        switched,
      ]);
      expect(storage.setItem).toHaveBeenLastCalledWith(
        "stellar.reconnect.stellar-wallet-connect",
        { address: switched, topic }
      );
    })
  );
});
