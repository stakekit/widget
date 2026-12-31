import { describe, expect, it } from "@effect/vitest";
import {
  Address,
  beginCell,
  type CommonMessageInfoRelaxedInternal,
  internal,
  storeMessageRelaxed,
} from "@ton/core";
import { Effect, Schema } from "effect";
import { zeroAddress } from "viem";
import type { Connector } from "wagmi";

import {
  ActionId as BorrowActionId,
  IntegrationId as BorrowIntegrationId,
  MarketId as BorrowMarketId,
  TransactionId as BorrowTransactionId,
} from "../../../src/domain/borrow/ids";
import {
  decodeBorrowTransactionForWallet,
  Transaction,
} from "../../../src/domain/borrow/transaction";
import { WalletAddress } from "../../../src/domain/identity/identifiers";
import type {
  SKBorrowTxMeta,
  SKBorrowWallet,
  SKTransactionResult,
  SKTxMeta,
} from "../../../src/public-api/types";
import {
  ExternalProvider,
  ExternalProviderError,
} from "../../../src/services/wallet/external-provider";
import { makeExternalProviderWalletDriver } from "../../../src/services/wallet/internal/adapters/external-provider/driver";
import type { BorrowTransactionMeta } from "../../../src/services/wallet/wallet-transactions";

const tx = JSON.stringify({
  chainId: 1,
  data: "0x1234",
  from: zeroAddress,
  gasLimit: "21000",
  gasPrice: "1",
  nonce: 1,
  to: zeroAddress,
  type: 0,
});

type ExternalProviderTransactionInput = Parameters<
  ReturnType<typeof makeExternalProviderWalletDriver>["signTransaction"]
>[0];

const txMeta = {} as Extract<
  ExternalProviderTransactionInput,
  { readonly family: "yield" }
>["txMeta"];

const borrowTxMeta = {
  actionId: Schema.decodeSync(BorrowActionId)("borrow-action-id"),
  actionType: "borrow",
  address: Schema.decodeSync(WalletAddress)(zeroAddress),
  integrationId: Schema.decodeSync(BorrowIntegrationId)("aave-v3"),
  rawArguments: {
    amount: "1",
    marketId: Schema.decodeSync(BorrowMarketId)("aave-v3-ethereum-usdc"),
  },
  txId: Schema.decodeSync(BorrowTransactionId)("borrow-transaction-id"),
  txType: "BORROW",
} satisfies BorrowTransactionMeta;

describe("external-provider wallet driver", () => {
  it.effect("maps host custom errors to the broadcast failure", () =>
    Effect.gen(function* () {
      const connector = {
        id: "externalProviderConnector",
        sendTransaction: () =>
          Effect.fail(
            new ExternalProviderError({
              customMessage: "Open your host wallet",
              message: "Open your host wallet",
            })
          ),
      } as unknown as Connector;
      const failure = yield* Effect.flip(
        makeExternalProviderWalletDriver({ connector }).signTransaction({
          address: zeroAddress,
          family: "yield",
          network: "ethereum",
          tx,
          txMeta,
        })
      );

      expect(failure._tag).toBe("WalletBroadcastError");
      if (failure._tag === "WalletBroadcastError") {
        expect(failure.customMessage).toBe("Open your host wallet");
      }
    })
  );

  it.effect("never passes a quoted nonce to the host wallet", () =>
    Effect.gen(function* () {
      const received: Array<unknown> = [];
      const connector = {
        id: "externalProviderConnector",
        sendBorrowTransaction: (input: unknown) => {
          received.push(input);
          return Effect.succeed("borrow-hash");
        },
        sendTransaction: (input: unknown) => {
          received.push(input);
          return Effect.succeed("yield-hash");
        },
      } as unknown as Connector;
      const driver = makeExternalProviderWalletDriver({ connector });

      yield* driver.signTransaction({
        address: zeroAddress,
        family: "yield",
        network: "ethereum",
        tx,
        txMeta,
      });
      yield* driver.signTransaction({
        address: zeroAddress,
        family: "borrow",
        network: "ethereum",
        tx,
        txMeta: borrowTxMeta,
      });

      expect(received).toEqual([
        {
          type: "evm",
          tx: {
            chainId: "0x1",
            data: "0x1234",
            from: zeroAddress,
            gas: "0x5208",
            gasPrice: "0x1",
            to: zeroAddress,
            type: "0x1",
            value: undefined,
          },
        },
        {
          type: "evm",
          tx: {
            chainId: "0x1",
            data: "0x1234",
            from: zeroAddress,
            gas: "0x5208",
            gasPrice: "0x1",
            to: zeroAddress,
            type: "0x0",
            value: undefined,
          },
        },
      ]);
    })
  );

  const borrowApiTransaction = (signablePayload: Record<string, unknown>) =>
    Schema.decodeSync(Transaction)({
      address: zeroAddress,
      chainId: "8453",
      id: "borrow-transaction-id",
      network: "base",
      signablePayload: JSON.stringify({
        data: "0x1234",
        from: zeroAddress,
        gasLimit: "21000",
        to: zeroAddress,
        ...signablePayload,
      }),
      signingFormat: "EVM_TRANSACTION",
      status: "WAITING_FOR_SIGNATURE",
      type: "BORROW",
    });

  it.effect.each([
    {
      expected: {
        maxFeePerGas: "0x9",
        maxPriorityFeePerGas: "0x2",
        type: "0x2",
      },
      name: "an EIP-1559 payload with its fees",
      payload: { maxFeePerGas: "9", maxPriorityFeePerGas: "2", type: 2 },
    },
    {
      expected: {
        maxFeePerGas: undefined,
        maxPriorityFeePerGas: undefined,
        type: "0x2",
      },
      name: "an EIP-1559 payload without fees",
      payload: { type: 2 },
    },
    {
      expected: { gasPrice: "0x7", type: "0x0" },
      name: "a legacy payload with its gas price",
      payload: { gasPrice: "7", type: 0 },
    },
    {
      expected: { gasPrice: undefined, type: "0x0" },
      name: "an untyped payload as legacy",
      payload: {},
    },
  ])("hands the host $name", ({ expected, payload }) =>
    Effect.gen(function* () {
      let received: unknown;
      const connector = {
        id: "externalProviderConnector",
        sendBorrowTransaction: (input: unknown) => {
          received = input;
          return Effect.succeed("borrow-hash");
        },
      } as unknown as Connector;
      const walletPayload = yield* decodeBorrowTransactionForWallet(
        borrowApiTransaction(payload)
      );

      yield* makeExternalProviderWalletDriver({ connector }).signTransaction({
        address: zeroAddress,
        family: "borrow",
        network: "base",
        tx: walletPayload,
        txMeta: borrowTxMeta,
      });

      expect(received).toEqual({
        type: "evm",
        tx: {
          chainId: "0x2105",
          data: "0x1234",
          from: zeroAddress,
          gas: "0x5208",
          to: zeroAddress,
          ...expected,
        },
      });
    })
  );

  const tonMessage = internal({
    to: Address.parseRaw(
      "0:0000000000000000000000000000000000000000000000000000000000000000"
    ),
    value: 123n,
    body: "Deposit",
  });
  const tonMessageInfo = tonMessage.info as CommonMessageInfoRelaxedInternal;
  const rawTonTransaction = [
    {
      address: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
      amount: "123",
      payload: "te6cckEBAQEAAgAAAA==",
    },
  ];

  it.effect.each([
    {
      name: "a base64 Solana transaction as hex",
      network: "solana",
      tx: "AQIDBA==",
      expected: { type: "solana", tx: "01020304" },
    },
    {
      name: "a hex Solana transaction in lowercase hex",
      network: "solana",
      tx: "0xA1B2",
      expected: { type: "solana", tx: "a1b2" },
    },
    {
      name: "a TON message as its raw transfer",
      network: "ton",
      tx: JSON.stringify({
        seqno: 0,
        message: beginCell()
          .store(storeMessageRelaxed(tonMessage))
          .endCell()
          .toBoc()
          .toString("base64"),
      }),
      expected: {
        type: "ton",
        tx: [
          {
            address: tonMessageInfo.dest.toString(),
            amount: tonMessageInfo.value.coins.toString(),
            payload: tonMessage.body.toBoc().toString("base64"),
          },
        ],
      },
    },
    {
      name: "a raw TON transfer unchanged",
      network: "ton",
      tx: JSON.stringify(rawTonTransaction),
      expected: { type: "ton", tx: rawTonTransaction },
    },
  ] as const)("hands the host $name", ({ network, tx, expected }) =>
    Effect.gen(function* () {
      const received: Array<unknown> = [];
      const connector = {
        id: "externalProviderConnector",
        sendTransaction: (input: unknown, meta: unknown) => {
          received.push(input, meta);
          return Effect.succeed("hash");
        },
      } as unknown as Connector;

      expect(
        yield* makeExternalProviderWalletDriver({ connector }).signTransaction({
          address: "host-address",
          family: "yield",
          network,
          tx,
          txMeta,
        })
      ).toEqual({ broadcasted: true, signedTx: "hash" });
      expect(received).toEqual([expected, txMeta]);
    })
  );

  it.effect(
    "fails invalid host transaction payloads before invoking the callback",
    () =>
      Effect.gen(function* () {
        let calls = 0;
        const connector = {
          id: "externalProviderConnector",
          sendTransaction: () => {
            calls += 1;
            return Effect.succeed("hash");
          },
        } as unknown as Connector;
        const failure = yield* Effect.flip(
          makeExternalProviderWalletDriver({ connector }).signTransaction({
            address: zeroAddress,
            family: "yield",
            network: "ethereum",
            tx: JSON.stringify({ ...JSON.parse(tx), to: undefined }),
            txMeta,
          })
        );

        expect(failure._tag).toBe("WalletDecodeError");
        expect(calls).toBe(0);
      })
  );
});

describe("external-provider wallet driver: External Transaction Requests", () => {
  const evmMeta = { txId: "yield-transaction-id" } as unknown as typeof txMeta;

  const driverFor = (wallet: SKBorrowWallet) => {
    const provider = new ExternalProvider({
      current: {
        type: "generic",
        currentAddress: zeroAddress,
        currentChain: 1,
        borrow: true,
        provider: wallet,
      },
    });
    return makeExternalProviderWalletDriver({
      connector: {
        id: "externalProviderConnector",
        sendBorrowTransaction: provider.sendBorrowTransaction.bind(provider),
        sendTransaction: provider.sendTransaction.bind(provider),
      } as unknown as Connector,
    });
  };

  const hostWallet = (result: SKTransactionResult) => {
    const metas: Array<SKTxMeta | SKBorrowTxMeta> = [];
    const wallet: SKBorrowWallet = {
      signMessage: async () => ({ type: "cancelled" }),
      switchChain: async () => undefined,
      sendTransaction: async (_tx, meta) => {
        metas.push(meta);
        return result;
      },
      sendBorrowTransaction: async (_tx, meta) => {
        metas.push(meta);
        return { type: "success", txHash: "borrow-hash" };
      },
      signTypedData: async () => ({ type: "cancelled" }),
      getTransactionStatus: async () => ({ status: "pending" }),
    };
    return { metas, wallet };
  };

  it.effect(
    "answers an accepted request's ID when the Yield transaction opts in",
    () =>
      Effect.gen(function* () {
        const { metas, wallet } = hostWallet({
          type: "pending",
          externalId: "workspace:request-28",
        });

        expect(
          yield* driverFor(wallet).signTransaction({
            address: zeroAddress,
            externalRequest: true,
            family: "yield",
            network: "ethereum",
            tx,
            txMeta: evmMeta,
          })
        ).toMatchObject({ externalId: "workspace:request-28" });
        expect(metas).toEqual([{ ...evmMeta, externalRequest: true }]);
      })
  );

  it.effect("still broadcasts immediately when an opted-in host does", () =>
    Effect.gen(function* () {
      const { wallet } = hostWallet({ type: "success", txHash: "hash" });

      expect(
        yield* driverFor(wallet).signTransaction({
          address: zeroAddress,
          externalRequest: true,
          family: "yield",
          network: "ethereum",
          tx,
          txMeta: evmMeta,
        })
      ).toEqual({ broadcasted: true, signedTx: "hash" });
    })
  );

  it.effect(
    "keeps metadata unchanged and refuses a pending result without the opt-in",
    () =>
      Effect.gen(function* () {
        const { metas, wallet } = hostWallet({
          type: "pending",
          externalId: "workspace:request-28",
        });
        const driver = driverFor(wallet);

        // A Direct Transaction: no Yield transaction to register against.
        const failure = yield* Effect.flip(
          driver.signTransaction({
            address: zeroAddress,
            family: "yield",
            network: "ethereum",
            tx,
            txMeta: evmMeta,
          })
        );
        yield* driver.signTransaction({
          address: zeroAddress,
          family: "borrow",
          network: "ethereum",
          tx,
          txMeta: borrowTxMeta,
        });

        expect(failure._tag).toBe("WalletBroadcastError");
        expect(metas).toEqual([evmMeta, borrowTxMeta]);
        expect(metas.some((meta) => "externalRequest" in meta)).toBe(false);
      })
  );

  it.effect("never opts in a wallet that cannot look up request statuses", () =>
    Effect.gen(function* () {
      const { metas, wallet } = hostWallet({
        type: "pending",
        externalId: "workspace:request-28",
      });
      const { getTransactionStatus: _, ...immediateWallet } = wallet;

      const failure = yield* Effect.flip(
        driverFor(immediateWallet).signTransaction({
          address: zeroAddress,
          externalRequest: true,
          family: "yield",
          network: "ethereum",
          tx,
          txMeta: evmMeta,
        })
      );

      expect(failure._tag).toBe("WalletBroadcastError");
      expect(metas).toEqual([evmMeta]);
    })
  );

  it.effect("accepts an ID of 255 characters outside the Basic Plane", () =>
    Effect.gen(function* () {
      const externalId = "😀".repeat(255);
      const { wallet } = hostWallet({ type: "pending", externalId });

      expect(
        yield* driverFor(wallet).signTransaction({
          address: zeroAddress,
          externalRequest: true,
          family: "yield",
          network: "ethereum",
          tx,
          txMeta: evmMeta,
        })
      ).toMatchObject({ externalId });
    })
  );

  it.effect.each(["", "x".repeat(256), "😀".repeat(256)])(
    "refuses an External Request ID outside 1 to 255 characters (%#)",
    (externalId) =>
      Effect.gen(function* () {
        const { wallet } = hostWallet({ type: "pending", externalId });

        const failure = yield* Effect.flip(
          driverFor(wallet).signTransaction({
            address: zeroAddress,
            externalRequest: true,
            family: "yield",
            network: "ethereum",
            tx,
            txMeta: evmMeta,
          })
        );

        expect(failure._tag).toBe("WalletBroadcastError");
      })
  );
});
