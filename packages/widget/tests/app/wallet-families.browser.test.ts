/**
 * Each wallet family's lazily loaded connector code runs in a browser
 * without Node's `buffer`, `crypto` and `stream`, which the old package
 * polyfilled (spec §4): every case loads the family's modules as the wallet
 * services do, then runs one call path through its wallet dependencies.
 * WalletConnect and AppKit run in the `wallet-modal-steps-aside` journey.
 * The imports are dynamic on purpose: the wallet services load these modules
 * lazily, and loading them is what the cases check.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import type { WalletConnectProtocol } from "../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "../../src/services/wallet/internal/runtime/effect-runner.ts";
import { stubWalletModal } from "../support/wallet-modal.ts";

/** Connector factories take these, and call them only once a wallet connects. */
const runWalletEffect = (() => {
  throw new Error("not connecting");
}) as unknown as RunWalletEffect;
const walletConnectProtocol = {} as WalletConnectProtocol;
const walletOptions = { appName: "Yield", projectId: "test" };

/** Loads `module` as the wallet services do: lazily. */
const load = <A>(module: () => Promise<A>) => Effect.promise(module);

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
  it.effect("decodes a Solana transaction from hex and base64", () =>
    Effect.gen(function* () {
      yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/solana/solana-connector.ts")
      );
      const { normalizeSolanaTransactionToHex } = yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/solana/transaction.ts")
      );

      expect(normalizeSolanaTransactionToHex("0x0aff")).toBe("0aff");
      expect(normalizeSolanaTransactionToHex("AQI=")).toBe("0102");
    })
  );

  it.effect("hashes a TON bag of cells", () =>
    Effect.gen(function* () {
      yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/ton/ton-connector.ts")
      );
      const { tonCellHash } = yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/ton/transaction.ts")
      );

      expect(yield* tonCellHash(emptyCellBoc)).toBe(emptyCellHash);
    })
  );

  it.effect("prepares an EVM transaction for Ledger Live", () =>
    Effect.gen(function* () {
      yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/ledger/ledger-connector.ts")
      );
      const { makePrepareLedgerLiveTransaction } = yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/ledger/prepare-ledger-live-transaction.ts")
      );

      const prepare = yield* makePrepareLedgerLiveTransaction;
      const prepared = yield* prepare({
        family: "yield",
        network: "ethereum",
        tx: evmTransaction,
      });

      expect(prepared).toMatchObject({
        family: "ethereum",
        data: "a9059cbb",
        recipient: "0x0000000000000000000000000000000000000001",
      });
    })
  );

  it.effect("lists the Tron extension wallets", () =>
    Effect.gen(function* () {
      const { getTronConnectors } = yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/tron/tron-connector.ts")
      );
      const group = getTronConnectors({
        walletConnectProtocol,
        runWalletEffect,
        walletModal: stubWalletModal(),
      });

      // Listing a wallet creates its adapter.
      expect(
        group.wallets.map((wallet) => wallet(walletOptions).id)
      ).not.toHaveLength(0);
    })
  );

  it.effect("lists the Cardano wallets", () =>
    Effect.gen(function* () {
      const { getCardanoConnectors } = yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/cardano/cardano-connector.ts")
      );

      expect(
        getCardanoConnectors({ runWalletEffect }).wallets.map(
          (wallet) => wallet(walletOptions).id
        )
      ).not.toHaveLength(0);
    })
  );

  it.effect("loads the Stellar wallet modules", () =>
    Effect.gen(function* () {
      yield* load(
        () =>
          import("../../src/services/wallet/internal/adapters/stellar/stellar-connector.ts")
      );
      const { StellarWalletsKitPlatform } = yield* load(
        () =>
          import("../../src/services/wallet/internal/platform/stellar-wallets-kit-platform.ts")
      );

      const clients = yield* StellarWalletsKitPlatform.use((platform) =>
        platform.load(walletConnectProtocol)
      ).pipe(Effect.scoped, Effect.provide(StellarWalletsKitPlatform.layer));

      expect(clients.map(({ id }) => id)).toEqual(
        expect.arrayContaining(["freighter", "albedo", "xbull", "lobstr"])
      );
    })
  );

  it.effect("loads the Cosmos, Substrate and Safe connectors", () =>
    Effect.gen(function* () {
      const [cosmos, substrate, safe] = yield* Effect.all([
        load(
          () =>
            import("../../src/services/wallet/internal/adapters/cosmos/cosmos-wallets.ts")
        ),
        load(
          () =>
            import("../../src/services/wallet/internal/adapters/substrate/substrate-connector.ts")
        ),
        load(
          () =>
            import("../../src/services/wallet/internal/adapters/safe/safe-connector.ts")
        ),
      ]);

      expect(cosmos.getCosmosConnectors).toEqual(expect.any(Function));
      expect(substrate).toBeDefined();
      expect(safe.safeConnector().wallets).not.toHaveLength(0);
    })
  );
});
