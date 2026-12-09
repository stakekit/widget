/**
 * Each wallet family's lazily loaded connector code runs in a browser
 * without Node's `buffer`, `crypto` and `stream`, which the old package
 * polyfilled (spec §4): every case loads the family's modules as the wallet
 * services do, then runs one call path through its wallet dependencies.
 * WalletConnect and AppKit run in the `wallet-modal-steps-aside` journey.
 * The imports are dynamic on purpose: the wallet services load these modules
 * lazily, and loading them is what the cases check.
 */
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import type { WalletConnectProtocol } from "#legacy/services/wallet/internal/platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "#legacy/services/wallet/internal/runtime/effect-runner.ts";

/** Connector factories take these, and call them only once a wallet connects. */
const runWalletEffect = (() => {
  throw new Error("not connecting");
}) as unknown as RunWalletEffect;
const walletConnectProtocol = {} as WalletConnectProtocol;

const evmTransaction = JSON.stringify({
  data: "0xa9059cbb",
  to: "0x0000000000000000000000000000000000000001",
  from: "0x0000000000000000000000000000000000000002",
  gasLimit: "21000",
  value: "1",
  type: 2,
  maxFeePerGas: "3",
  maxPriorityFeePerGas: "2",
  chainId: 1,
});

/** A bag of cells holding one empty cell, and that cell's hash. */
const emptyCellBoc = "te6cckEBAQEAAgAAAEysuc0=";
const emptyCellHash =
  "96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7";

describe("wallet families without Node polyfills", () => {
  it("decodes a Solana transaction from hex and base64", async () => {
    await import("#legacy/services/wallet/internal/adapters/solana/solana-connector.ts");
    const { normalizeSolanaTransactionToHex } =
      await import("#legacy/services/wallet/internal/adapters/solana/transaction.ts");

    expect(normalizeSolanaTransactionToHex("0x0aff")).toBe("0aff");
    expect(normalizeSolanaTransactionToHex("AQI=")).toBe("0102");
  });

  it("hashes a TON bag of cells", async () => {
    await import("#legacy/services/wallet/internal/adapters/ton/ton-connector.ts");
    const { tonCellHash } =
      await import("#legacy/services/wallet/internal/adapters/ton/transaction.ts");

    expect(await Effect.runPromise(tonCellHash(emptyCellBoc))).toBe(
      emptyCellHash
    );
  });

  it("prepares an EVM transaction for Ledger Live", async () => {
    await import("#legacy/services/wallet/internal/adapters/ledger/ledger-connector.ts");
    const { makePrepareLedgerLiveTransaction } =
      await import("#legacy/services/wallet/internal/adapters/ledger/prepare-ledger-live-transaction.ts");

    const prepare = await Effect.runPromise(makePrepareLedgerLiveTransaction);
    const prepared = await Effect.runPromise(
      prepare({
        family: "yield",
        network: "ethereum",
        tx: evmTransaction,
        txMeta: undefined,
      } as Parameters<typeof prepare>[0])
    );

    expect(prepared).toMatchObject({
      family: "ethereum",
      data: "a9059cbb",
      recipient: "0x0000000000000000000000000000000000000001",
    });
  });

  it("lists the Tron extension wallets", async () => {
    const { getTronConnectors } =
      await import("#legacy/services/wallet/internal/adapters/tron/tron-connector.ts");
    const group = getTronConnectors({ walletConnectProtocol, runWalletEffect });

    // Listing a wallet creates its adapter.
    expect(group.wallets.map((wallet) => wallet().id)).not.toHaveLength(0);
  });

  it("lists the Cardano wallets", async () => {
    const { getCardanoConnectors } =
      await import("#legacy/services/wallet/internal/adapters/cardano/cardano-connector.ts");

    expect(
      getCardanoConnectors({ runWalletEffect }).wallets.map(
        (wallet) => wallet().id
      )
    ).not.toHaveLength(0);
  });

  it("loads the Stellar wallet modules", async () => {
    await import("#legacy/services/wallet/internal/adapters/stellar/stellar-connector.ts");
    const { StellarWalletsKitPlatform } =
      await import("#legacy/services/wallet/internal/platform/stellar-wallets-kit-platform.ts");

    const clients = await Effect.runPromise(
      StellarWalletsKitPlatform.use((platform) =>
        platform.load(walletConnectProtocol)
      ).pipe(Effect.scoped, Effect.provide(StellarWalletsKitPlatform.layer))
    );

    expect(clients.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["freighter", "albedo", "xbull", "lobstr"])
    );
  });

  it("loads the Cosmos, Substrate and Safe connectors", async () => {
    const [cosmos, substrate, safe] = await Promise.all([
      import("#legacy/services/wallet/internal/adapters/cosmos/cosmos-wallets.ts"),
      import("#legacy/services/wallet/internal/adapters/substrate/substrate-connector.ts"),
      import("#legacy/services/wallet/internal/adapters/safe/safe-connector.ts"),
    ]);

    expect(cosmos.getCosmosConnectors).toEqual(expect.any(Function));
    expect(substrate).toBeDefined();
    expect(safe.safeConnector().wallets).not.toHaveLength(0);
  });
});
