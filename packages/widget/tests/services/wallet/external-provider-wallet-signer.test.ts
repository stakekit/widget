import { describe, expect, it } from "@effect/vitest";
import type { CommonMessageInfoRelaxedInternal } from "@ton/core";
import { Effect, Fiber, Schema } from "effect";
import { zeroAddress } from "viem";

import {
  ActionId as BorrowActionId,
  IntegrationId as BorrowIntegrationId,
  MarketId as BorrowMarketId,
  TransactionId as BorrowTransactionId,
} from "../../../src/domain/borrow/ids.ts";
import {
  decodeBorrowTransactionForWallet,
  Transaction,
} from "../../../src/domain/borrow/transaction.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import type { WalletNetwork } from "../../../src/domain/wallet/network.ts";
import type {
  SKBorrowTxMeta,
  SKBorrowWallet,
  SKTransactionResult,
  SKTxMeta,
} from "../../../src/public-api/types.ts";
import {
  ExternalProvider,
  ExternalProviderError,
} from "../../../src/services/wallet/external-provider.ts";
import { makeExternalProviderSigner } from "../../../src/services/wallet/internal/adapters/external-provider/signer.ts";
import type {
  BorrowTransactionMeta,
  YieldTransactionMeta,
} from "../../../src/services/wallet/wallet-transactions.ts";
import {
  tonMessage,
  tonMessageTransaction,
} from "../../support/ton-message.ts";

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

const txMeta = {} as YieldTransactionMeta;

type HostWalletNow = ReturnType<
  Parameters<typeof makeExternalProviderSigner>[1]
>;

/** Signs with the methods of a host's provider, its wallet being `current`. */
const signerFor = (
  provider: object,
  current: () => HostWalletNow = () => ({ currentAddress: zeroAddress })
) =>
  makeExternalProviderSigner(
    provider instanceof ExternalProvider
      ? provider
      : ({
          takesUnsignedPayloads: () => false,
          ...provider,
        } as unknown as ExternalProvider),
    current
  );

/** The command fields the host never sees. */
const signingAs = (address: string, network: WalletNetwork = "ethereum") => ({
  execution: Symbol("Execution"),
  ledgerHwAppId: null,
  network,
  owner: { address: Schema.decodeSync(WalletAddress)(address), network },
});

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

describe("external-provider wallet signer", () => {
  it.effect("maps host custom errors to the broadcast failure", () =>
    Effect.gen(function* () {
      const provider = {
        sendTransaction: () =>
          Effect.fail(
            new ExternalProviderError({
              customMessage: "Request rejected by host policy",
              message: "Request rejected by host policy",
            })
          ),
      };
      const failure = yield* Effect.flip(
        signerFor(provider).signTransaction({
          ...signingAs(zeroAddress),
          family: "yield",
          tx,
          txMeta,
        })
      );

      expect(failure._tag).toBe("WalletBroadcastError");
      if (failure._tag === "WalletBroadcastError") {
        expect(failure.customMessage).toBe("Request rejected by host policy");
      }
    })
  );

  it.effect.each([
    {
      name: "another account",
      current: { currentAddress: "0x1111111111111111111111111111111111111111" },
      reason: "account-changed",
    },
    {
      name: "no account",
      current: { currentAddress: "" },
      reason: "disconnected",
    },
    {
      name: "a chain the widget does not know",
      current: { currentAddress: zeroAddress, currentChain: 324 },
      reason: "network-changed",
    },
    {
      name: "another chain the widget knows",
      current: { currentAddress: zeroAddress, currentChain: 10 },
      reason: "network-changed",
    },
    {
      name: "a chain it no longer supports",
      current: {
        currentAddress: zeroAddress,
        currentChain: 1,
        supportedChainIds: [10],
      },
      reason: "network-changed",
    },
    {
      name: "no chain it reports, and none it supports",
      current: { currentAddress: zeroAddress, supportedChainIds: [] },
      reason: "network-changed",
    },
  ])(
    "asks the host nothing once its wallet is on $name",
    ({ current, reason }) =>
      Effect.gen(function* () {
        const provider = {
          canSignZamaPermit: () => true,
          sendBorrowTransaction: () => Effect.die("asked"),
          sendTransaction: () => Effect.die("asked"),
          signMessage: () => Effect.die("asked"),
          signTypedData: () => Effect.die("asked"),
          signZamaPermit: () => Effect.die("asked"),
        };
        const signer = signerFor(provider, () => current);
        const owned = signingAs(zeroAddress);
        const commands: ReadonlyArray<Effect.Effect<unknown, unknown>> = [
          signer.signTransaction({ ...owned, family: "yield", tx, txMeta }),
          signer.signTransaction({
            ...owned,
            family: "borrow",
            tx,
            txMeta: borrowTxMeta,
          }),
          signer.signMessage!({ message: "hello", owner: owned.owner }),
          signer.signTypedData!({ owner: owned.owner } as never),
          signer.signPermit!({ owner: owned.owner } as never),
        ];

        for (const command of commands) {
          expect(yield* Effect.flip(command)).toMatchObject({
            _tag: "WalletOwnerMismatchError",
            reason,
          });
        }
      })
  );

  it.effect("never passes a quoted nonce to the host wallet", () =>
    Effect.gen(function* () {
      const received: Array<unknown> = [];
      const provider = {
        sendBorrowTransaction: (input: unknown) => {
          received.push(input);
          return Effect.succeed("borrow-hash");
        },
        sendTransaction: (input: unknown) => {
          received.push(input);
          return Effect.succeed("yield-hash");
        },
      };
      const signer = signerFor(provider);

      yield* signer.signTransaction({
        ...signingAs(zeroAddress),
        family: "yield",
        tx,
        txMeta,
      });
      yield* signer.signTransaction({
        ...signingAs(zeroAddress),
        family: "borrow",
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
      const provider = {
        sendBorrowTransaction: (input: unknown) => {
          received = input;
          return Effect.succeed("borrow-hash");
        },
      };
      const { tx: walletPayload } = yield* decodeBorrowTransactionForWallet(
        borrowApiTransaction(payload)
      );

      yield* signerFor(provider).signTransaction({
        ...signingAs(zeroAddress, "base"),
        family: "borrow",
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
      tx: tonMessageTransaction,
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
      const provider = {
        sendTransaction: (input: unknown, meta: unknown) => {
          received.push(input, meta);
          return Effect.succeed("hash");
        },
      };

      expect(
        yield* signerFor(provider, () => ({
          currentAddress: "host-address",
        })).signTransaction({
          ...signingAs("host-address", network),
          family: "yield",
          tx,
          txMeta,
        })
      ).toEqual({ broadcasted: true, signedTx: "hash" });
      expect(received).toEqual([expected, txMeta]);
    })
  );

  it.effect(
    "asks the host nothing when its wallet changes chain while a TON transaction is decoded",
    () =>
      Effect.gen(function* () {
        const host = { currentAddress: "host-address", currentChain: 3412 };
        const asked: Array<unknown> = [];
        const signer = signerFor(
          {
            sendTransaction: (input: unknown) => {
              asked.push(input);
              return Effect.succeed("hash");
            },
          },
          () => host
        );

        const signing = yield* signer
          .signTransaction({
            ...signingAs("host-address", "ton"),
            family: "yield",
            tx: tonMessageTransaction,
            txMeta,
          })
          .pipe(Effect.flip, Effect.forkChild({ startImmediately: true }));
        host.currentChain = 324;

        expect(yield* Fiber.join(signing)).toMatchObject({
          _tag: "WalletOwnerMismatchError",
          reason: "network-changed",
        });
        expect(asked).toEqual([]);
      })
  );

  it.effect(
    "fails invalid host transaction payloads before invoking the callback",
    () =>
      Effect.gen(function* () {
        let calls = 0;
        const provider = {
          sendTransaction: () => {
            calls += 1;
            return Effect.succeed("hash");
          },
        };
        const failure = yield* Effect.flip(
          signerFor(provider).signTransaction({
            ...signingAs(zeroAddress),
            family: "yield",
            tx: JSON.stringify({ ...JSON.parse(tx), to: undefined }),
            txMeta,
          })
        );

        expect(failure._tag).toBe("WalletDecodeError");
        expect(calls).toBe(0);
      })
  );
});

describe("external-provider wallet signer: host results", () => {
  const evmMeta = { txId: "yield-transaction-id" } as unknown as typeof txMeta;

  const hostSigner = (wallet: SKBorrowWallet) => {
    const provider = new ExternalProvider({
      current: {
        type: "generic",
        currentAddress: zeroAddress,
        currentChain: 1,
        borrow: true,
        provider: wallet,
      },
    });
    return signerFor(provider);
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

  /** How the signer fails both kinds of transaction when the host answers so. */
  const failuresOf = Effect.fn("failuresOf")(function* (
    answer: () => Promise<unknown>
  ) {
    const answered = answer as () => Promise<never>;
    const signer = hostSigner({
      ...hostWallet({ type: "cancelled" }).wallet,
      sendTransaction: answered,
      sendBorrowTransaction: answered,
    });
    const owned = signingAs(zeroAddress);
    return yield* Effect.all([
      Effect.flip(
        signer.signTransaction({
          ...owned,
          family: "yield",
          tx,
          txMeta: evmMeta,
        })
      ),
      Effect.flip(
        signer.signTransaction({
          ...owned,
          family: "borrow",
          tx,
          txMeta: borrowTxMeta,
        })
      ),
    ]);
  });

  it.effect.each([
    ["a success with an empty hash", { type: "success", txHash: "" }],
    ["a success without a hash", { type: "success" }],
    ["a pending request it can't follow", { type: "pending", externalId: "1" }],
    [
      "an error with an empty hash",
      { type: "error", error: "Receipt timed out", txHash: "" },
    ],
    ["nothing", undefined],
  ] as const)("never asks the host again after %s", ([, answer]) =>
    Effect.gen(function* () {
      const unknown = { _tag: "WalletOutcomeUnknownError" };

      expect(yield* failuresOf(async () => answer)).toMatchObject([
        unknown,
        unknown,
      ]);
    })
  );

  it.effect.each([
    ["an error", async () => ({ type: "error", error: "Not enough ETH" })],
    [
      "an error whose hash is null",
      async () => ({ type: "error", error: "Not enough ETH", txHash: null }),
    ],
    [
      "an error that is no text",
      async () => ({ type: "error", error: new Error("Not enough ETH") }),
    ],
    ["a rejection", () => Promise.reject(new Error("Not enough ETH"))],
  ] as const)("may ask the host again after %s", ([, answer]) =>
    Effect.gen(function* () {
      const unsent = { _tag: "WalletBroadcastError" };

      expect(yield* failuresOf(answer)).toMatchObject([unsent, unsent]);
    })
  );

  it.effect(
    "answers an accepted request's ID when the Yield transaction opts in",
    () =>
      Effect.gen(function* () {
        const { metas, wallet } = hostWallet({
          type: "pending",
          externalId: "workspace:request-28",
        });

        expect(
          yield* hostSigner(wallet).signTransaction({
            ...signingAs(zeroAddress),
            externalRequest: true,
            family: "yield",
            tx,
            txMeta: evmMeta,
          })
        ).toEqual({ externalId: "workspace:request-28" });
        expect(metas).toEqual([{ ...evmMeta, externalRequest: true }]);
      })
  );

  it.effect("still broadcasts immediately when an opted-in host does", () =>
    Effect.gen(function* () {
      const { wallet } = hostWallet({ type: "success", txHash: "hash" });

      expect(
        yield* hostSigner(wallet).signTransaction({
          ...signingAs(zeroAddress),
          externalRequest: true,
          family: "yield",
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
        const signer = hostSigner(wallet);

        // A Direct Transaction: no Yield transaction to register against.
        const failure = yield* Effect.flip(
          signer.signTransaction({
            ...signingAs(zeroAddress),
            family: "yield",
            tx,
            txMeta: evmMeta,
          })
        );
        yield* signer.signTransaction({
          ...signingAs(zeroAddress),
          family: "borrow",
          tx,
          txMeta: borrowTxMeta,
        });

        expect(failure._tag).toBe("WalletOutcomeUnknownError");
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
        hostSigner(immediateWallet).signTransaction({
          ...signingAs(zeroAddress),
          externalRequest: true,
          family: "yield",
          tx,
          txMeta: evmMeta,
        })
      );

      expect(failure._tag).toBe("WalletOutcomeUnknownError");
      expect(metas).toEqual([evmMeta]);
    })
  );

  it.effect.each(["", "x".repeat(256)])(
    "refuses an External Request ID outside 1 to 255 characters (%#)",
    (externalId) =>
      Effect.gen(function* () {
        const { wallet } = hostWallet({ type: "pending", externalId });

        const failure = yield* Effect.flip(
          hostSigner(wallet).signTransaction({
            ...signingAs(zeroAddress),
            externalRequest: true,
            family: "yield",
            tx,
            txMeta: evmMeta,
          })
        );

        expect(failure._tag).toBe("WalletOutcomeUnknownError");
      })
  );
});
