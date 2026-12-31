import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  ActionId as BorrowActionId,
  IntegrationId as BorrowIntegrationId,
  MarketId as BorrowMarketId,
  TransactionId as BorrowTransactionId,
} from "../../../src/domain/borrow/ids.ts";
import {
  ActionId,
  TransactionId,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import type {
  SKBorrowSignatureResult,
  SKBorrowTx,
  SKBorrowTxResult,
  SKBorrowWallet,
  SKTransactionResult,
  SKTransactionStatus,
  SKTx,
  SKWallet,
} from "../../../src/public-api/types.ts";
import type { ExternalProviderSnapshot } from "../../../src/services/config/external-provider-snapshot.ts";
import {
  canTrackExternalRequests,
  ExternalProvider,
  ExternalProviderCancelled,
} from "../../../src/services/wallet/external-provider.ts";
import type {
  BorrowTransactionMeta,
  YieldTransactionMeta,
} from "../../../src/services/wallet/wallet-transactions.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);

const transaction = {
  type: "solana",
  tx: "01020304",
} satisfies SKTx;

const borrowTransaction = {
  type: "evm",
  tx: {
    chainId: "0x1",
    data: "0x1234",
    from: "0x0000000000000000000000000000000000000001",
    gas: "0x5208",
    gasPrice: "0x1",
    to: "0x0000000000000000000000000000000000000002",
    type: "0x0",
    value: undefined,
  },
} satisfies SKBorrowTx;

const typedData = {
  domain: { chainId: 1, name: "Borrow Authorization" },
  message: { owner: "0x0000000000000000000000000000000000000001" },
  primaryType: "Authorization",
  types: {
    Authorization: [{ name: "owner", type: "address" }],
  },
} as const;

const transactionMeta = {
  actionId: Schema.decodeSync(ActionId)("action-id"),
  actionType: "STAKE",
  address,
  amount: "1",
  amountRaw: "1000000000",
  annotatedTransaction: null,
  gasEstimate: undefined,
  inputToken: undefined,
  providersDetails: [],
  rawArguments: null,
  structuredTransaction: null,
  txId: Schema.decodeSync(TransactionId)("transaction-id"),
  txType: "STAKE",
  yieldId: Schema.decodeSync(YieldId)("solana-sol-native-staking"),
} satisfies YieldTransactionMeta;

const borrowTransactionMeta = {
  actionId: Schema.decodeSync(BorrowActionId)("borrow-action-id"),
  actionType: "borrow",
  address,
  integrationId: Schema.decodeSync(BorrowIntegrationId)("aave-v3"),
  rawArguments: {
    amount: "1",
    marketId: Schema.decodeSync(BorrowMarketId)("aave-v3-ethereum-usdc"),
  },
  txId: Schema.decodeSync(BorrowTransactionId)("borrow-transaction-id"),
  txType: "BORROW",
} satisfies BorrowTransactionMeta;

const makeProviderRef = (
  provider: Extract<ExternalProviderSnapshot, { borrow: false }>["provider"]
): { current: ExternalProviderSnapshot } => ({
  current: {
    type: "generic",
    currentAddress: "solana-address",
    currentChain: 501,
    supportedChainIds: [501],
    provider,
    borrow: false,
  },
});

const makeBorrowProviderRef = (
  provider: SKBorrowWallet
): { current: ExternalProviderSnapshot } => ({
  current: {
    type: "generic",
    currentAddress: "solana-address",
    currentChain: 501,
    supportedChainIds: [501],
    borrow: true,
    provider,
  },
});

describe("generic external provider callback contract", () => {
  it.effect("uses the live provider when a deferred operation starts", () =>
    Effect.gen(function* () {
      const oldWallet: SKBorrowWallet = {
        signMessage: async () => ({
          type: "success" as const,
          signature: "old-message",
        }),
        signTypedData: async () => ({
          type: "success",
          signature: "old-typed",
        }),
        switchChain: async () => undefined,
        sendTransaction: async () => ({
          type: "success" as const,
          txHash: "old-transaction",
        }),
        sendBorrowTransaction: async () => ({
          type: "success",
          txHash: "old-borrow",
        }),
      };
      const ref = makeBorrowProviderRef(oldWallet);
      const provider = new ExternalProvider(ref);
      const send = provider.sendTransaction(transaction, transactionMeta);
      const borrow = provider.sendBorrowTransaction(
        borrowTransaction,
        borrowTransactionMeta
      );
      const sign = provider.signTypedData(typedData, borrowTransactionMeta);
      ref.current = {
        ...ref.current,
        borrow: true,
        provider: {
          ...oldWallet,
          signTypedData: async () => ({
            type: "success",
            signature: "new-typed",
          }),
          sendTransaction: async () => ({
            type: "success" as const,
            txHash: "new-transaction",
          }),
          sendBorrowTransaction: async () => ({
            type: "success",
            txHash: "new-borrow",
          }),
        },
      };
      expect(yield* send).toBe("new-transaction");
      expect(yield* borrow).toBe("new-borrow");
      expect(yield* sign).toBe("new-typed");
    })
  );
  it.effect(
    "passes message, chain, transaction, and metadata through Promise callbacks",
    () =>
      Effect.gen(function* () {
        const signMessage = vi.fn(async () => ({
          type: "success" as const,
          signature: "signed-message",
        }));
        const switchChain = vi.fn(async () => undefined);
        const sendTransaction = vi.fn(async () => ({
          type: "success" as const,
          txHash: "broadcast-hash",
        }));
        const provider = new ExternalProvider(
          makeProviderRef({
            signMessage,
            switchChain,
            sendTransaction,
          })
        );

        expect(yield* provider.signMessage("message-hash")).toBe(
          "signed-message"
        );
        expect(yield* provider.switchChain({ chainId: 501 })).toBeUndefined();
        expect(
          yield* provider.sendTransaction(transaction, transactionMeta)
        ).toBe("broadcast-hash");

        expect(signMessage).toHaveBeenCalledWith("message-hash");
        expect(switchChain).toHaveBeenCalledWith(501);
        expect(sendTransaction).toHaveBeenCalledWith(
          transaction,
          transactionMeta
        );
      })
  );

  it.effect("preserves host error messages", () =>
    Effect.gen(function* () {
      const errorProvider = new ExternalProvider(
        makeProviderRef({
          signMessage: async () => ({
            type: "success" as const,
            signature: "signed-message",
          }),
          switchChain: async () => undefined,
          sendTransaction: async () => ({
            type: "error",
            error: "Transaction blocked by host policy",
          }),
        })
      );

      const error = yield* Effect.flip(
        errorProvider.sendTransaction(transaction, transactionMeta)
      );
      expect(error).toMatchObject({
        _tag: "ExternalProviderError",
        customMessage: "Transaction blocked by host policy",
      });
    })
  );

  it.effect(
    "tracks the hash of a transaction the host broadcast before failing",
    () =>
      Effect.gen(function* () {
        const provider = new ExternalProvider(
          makeProviderRef({
            signMessage: async () => ({
              type: "success" as const,
              signature: "signed-message",
            }),
            switchChain: async () => undefined,
            sendTransaction: async () => ({
              type: "error",
              error: "Receipt timed out",
              txHash: "broadcast-hash",
            }),
          })
        );

        expect(
          yield* provider.sendTransaction(transaction, transactionMeta)
        ).toBe("broadcast-hash");
      })
  );

  it.effect("calls the host's sendTransaction on the host provider", () =>
    Effect.gen(function* () {
      class HostWallet implements SKWallet {
        readonly hash = "host-transaction";
        signMessage = async () => ({
          type: "success" as const,
          signature: "signed-message",
        });
        switchChain = async () => undefined;
        async sendTransaction(this: HostWallet) {
          return { type: "success" as const, txHash: this.hash };
        }
      }
      const provider = new ExternalProvider(makeProviderRef(new HostWallet()));

      expect(
        yield* provider.sendTransaction(transaction, transactionMeta)
      ).toBe("host-transaction");
    })
  );

  it.effect("keeps the host error message when its txHash is undefined", () =>
    Effect.gen(function* () {
      const provider = new ExternalProvider(
        makeProviderRef({
          signMessage: async () => ({
            type: "success" as const,
            signature: "signed-message",
          }),
          switchChain: async () => undefined,
          // A host without exactOptionalPropertyTypes may spell "no hash" so.
          sendTransaction: async () =>
            ({
              type: "error",
              error: "Transaction blocked by host policy",
              txHash: undefined,
            }) as unknown as SKTransactionResult,
        })
      );

      const error = yield* Effect.flip(
        provider.sendTransaction(transaction, transactionMeta)
      );
      expect(error).toMatchObject({
        _tag: "ExternalProviderError",
        customMessage: "Transaction blocked by host policy",
      });
    })
  );

  it.effect("reports wallet cancellations from transactions and messages", () =>
    Effect.gen(function* () {
      const provider = new ExternalProvider(
        makeProviderRef({
          signMessage: async () => ({ type: "cancelled" }),
          switchChain: async () => undefined,
          sendTransaction: async () => ({ type: "cancelled" }),
        })
      );

      expect(
        yield* Effect.flip(
          provider.sendTransaction(transaction, transactionMeta)
        )
      ).toBeInstanceOf(ExternalProviderCancelled);
      expect(
        yield* Effect.flip(provider.signMessage("message-hash"))
      ).toBeInstanceOf(ExternalProviderCancelled);
    })
  );

  it.effect("accepts typed message signatures and host message errors", () =>
    Effect.gen(function* () {
      const signWith = (signMessage: SKWallet["signMessage"]) =>
        new ExternalProvider(
          makeProviderRef({
            signMessage,
            switchChain: async () => undefined,
            sendTransaction: async () => ({
              type: "success" as const,
              txHash: "hash",
            }),
          })
        ).signMessage("message-hash");

      expect(
        yield* signWith(async () => ({
          type: "success",
          signature: "typed-signature",
        }))
      ).toBe("typed-signature");
      expect(
        yield* Effect.flip(
          signWith(async () => ({ type: "error", error: "Wallet locked" }))
        )
      ).toMatchObject({
        _tag: "ExternalProviderError",
        customMessage: "Wallet locked",
      });
      expect(
        yield* Effect.flip(
          signWith(async () => ({ type: "success", signature: "" }))
        )
      ).toMatchObject({
        _tag: "ExternalProviderError",
        message: "Invalid external provider result",
      });
    })
  );

  it.effect(
    "sends Borrow transactions and typed data with Borrow metadata",
    () =>
      Effect.gen(function* () {
        const sendTransaction = vi.fn(async () => ({
          type: "success" as const,
          txHash: "yield-hash",
        }));
        const sendBorrowTransaction = vi.fn(
          async (): Promise<SKBorrowTxResult> => ({
            type: "success",
            txHash: "borrow-hash",
          })
        );
        const signTypedData = vi.fn(
          async (): Promise<SKBorrowSignatureResult> => ({
            type: "success",
            signature: "typed-signature",
          })
        );
        const wallet = {
          signMessage: async () => ({
            type: "success" as const,
            signature: "signed-message",
          }),
          signTypedData,
          switchChain: async () => undefined,
          sendBorrowTransaction,
          sendTransaction,
        } satisfies SKBorrowWallet;
        const provider = new ExternalProvider(makeBorrowProviderRef(wallet));

        expect(
          yield* provider.sendBorrowTransaction(
            borrowTransaction,
            borrowTransactionMeta
          )
        ).toBe("borrow-hash");
        expect(
          yield* provider.signTypedData(typedData, borrowTransactionMeta)
        ).toBe("typed-signature");

        expect(sendBorrowTransaction).toHaveBeenCalledWith(
          borrowTransaction,
          borrowTransactionMeta
        );
        expect(signTypedData).toHaveBeenCalledWith(
          typedData,
          borrowTransactionMeta
        );
        expect(sendTransaction).not.toHaveBeenCalled();
      })
  );

  it.effect(
    "rejects Borrow invocation when the live provider loses its Borrow capability",
    () =>
      Effect.gen(function* () {
        const wallet: SKBorrowWallet = {
          signMessage: async () => ({
            type: "success" as const,
            signature: "signed-message",
          }),
          signTypedData: async () => ({
            type: "success",
            signature: "typed-signature",
          }),
          switchChain: async () => undefined,
          sendTransaction: async () => ({
            type: "success" as const,
            txHash: "yield-hash",
          }),
          sendBorrowTransaction: vi.fn(async (): Promise<SKBorrowTxResult> => ({
            type: "success",
            txHash: "borrow-hash",
          })),
        };
        const ref = makeBorrowProviderRef(wallet);
        const provider = new ExternalProvider(ref);
        const pending = provider.sendBorrowTransaction(
          borrowTransaction,
          borrowTransactionMeta
        );
        ref.current = makeProviderRef(wallet).current;
        const error = yield* Effect.flip(pending);

        expect(error).toMatchObject({ _tag: "ExternalProviderError" });
        expect(wallet.sendBorrowTransaction).not.toHaveBeenCalled();
      })
  );

  it.effect(
    "fails Borrow sends on host rejection or a result without a hash",
    () =>
      Effect.gen(function* () {
        const wallet = (
          sendBorrowTransaction: SKBorrowWallet["sendBorrowTransaction"]
        ): SKBorrowWallet => ({
          signMessage: async () => ({
            type: "success" as const,
            signature: "signed-message",
          }),
          signTypedData: async () => ({
            type: "success",
            signature: "typed-signature",
          }),
          switchChain: async () => undefined,
          sendTransaction: async () => ({
            type: "success" as const,
            txHash: "yield-hash",
          }),
          sendBorrowTransaction,
        });
        const rejected = new ExternalProvider(
          makeBorrowProviderRef(
            wallet(async () => {
              throw new Error("Borrow blocked by host policy");
            })
          )
        );
        const malformed = new ExternalProvider(
          makeBorrowProviderRef(
            wallet(async () => ({ type: "success", txHash: "" }))
          )
        );

        const rejection = yield* Effect.flip(
          rejected.sendBorrowTransaction(
            borrowTransaction,
            borrowTransactionMeta
          )
        );
        expect(rejection).toMatchObject({
          _tag: "ExternalProviderError",
          customMessage: "Borrow blocked by host policy",
        });

        const invalid = yield* Effect.flip(
          malformed.sendBorrowTransaction(
            borrowTransaction,
            borrowTransactionMeta
          )
        );
        expect(invalid).toMatchObject({
          _tag: "ExternalProviderError",
          message: "Invalid external provider result",
        });
      })
  );
});

describe("External Transaction Request status lookup", () => {
  const statusOf = (getTransactionStatus?: SKWallet["getTransactionStatus"]) =>
    new ExternalProvider(
      makeProviderRef({
        signMessage: async () => ({ type: "cancelled" }),
        switchChain: async () => undefined,
        sendTransaction: async () => ({ type: "cancelled" }),
        ...(getTransactionStatus === undefined ? {} : { getTransactionStatus }),
      })
    );

  it.effect.each([
    { status: "pending" },
    {
      status: "approved",
      approvals: { received: 2, required: 3 },
      url: "https://host.example/requests/28",
    },
    { status: "broadcast", txHash: "0xhash" },
    { status: "rejected" },
    { status: "cancelled" },
    { status: "failed" },
    { status: "expired" },
    { status: "not_found" },
  ] satisfies ReadonlyArray<SKTransactionStatus>)(
    "answers the host's $status status",
    (status) =>
      Effect.gen(function* () {
        const getTransactionStatus = vi.fn(async () => status);
        const provider = statusOf(getTransactionStatus);

        expect(yield* provider.getTransactionStatus("request-28")).toEqual(
          status
        );
        expect(getTransactionStatus).toHaveBeenCalledWith("request-28");
      })
  );

  it.effect.each([
    {
      status: "approved",
      approvals: { received: 2, required: 3 },
      url: undefined,
    },
    { status: "pending", approvals: undefined, url: "https://host.example/28" },
  ])(
    "reads an undefined approval count or link of a $status status as absent",
    (answer) =>
      Effect.gen(function* () {
        // What a host without `exactOptionalPropertyTypes` may type-check.
        const status = yield* statusOf(
          async () => answer as never
        ).getTransactionStatus("request-28");

        expect(status).toEqual(answer);
      })
  );

  it.effect.each([
    { name: "a broadcast without a hash", answer: { status: "broadcast" } },
    {
      name: "an empty broadcast hash",
      answer: { status: "broadcast", txHash: "" },
    },
    {
      name: "a script link",
      answer: { status: "pending", url: "javascript:alert(1)" },
    },
    {
      name: "fractional approvals",
      answer: { status: "approved", approvals: { received: 0.5, required: 2 } },
    },
    {
      name: "no required approval",
      answer: { status: "approved", approvals: { received: 0, required: 0 } },
    },
    { name: "an unknown status", answer: { status: "confirmed" } },
    { name: "a bare string", answer: "pending" },
  ])("treats $name as an unavailable status, not an outcome", ({ answer }) =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        statusOf(async () => answer as never).getTransactionStatus("id")
      );

      expect(failure).toMatchObject({
        _tag: "ExternalProviderError",
        message: "Invalid external transaction status",
      });
    })
  );

  it.effect(
    "reports a rejected lookup as an error with the host's reason",
    () =>
      Effect.gen(function* () {
        const failure = yield* Effect.flip(
          statusOf(async () => {
            throw new Error("Access denied");
          }).getTransactionStatus("id")
        );

        expect(failure).toMatchObject({
          _tag: "ExternalProviderError",
          customMessage: "Access denied",
        });
      })
  );

  it.effect("asks the live host wallet when the lookup starts", () =>
    Effect.gen(function* () {
      const wallet: SKWallet = {
        signMessage: async () => ({ type: "cancelled" }),
        switchChain: async () => undefined,
        sendTransaction: async () => ({ type: "cancelled" }),
      };
      const ref = makeProviderRef(wallet);
      const provider = new ExternalProvider(ref);
      const lookup = provider.getTransactionStatus("id");
      expect(canTrackExternalRequests(ref.current)).toBe(false);

      ref.current = makeProviderRef({
        ...wallet,
        getTransactionStatus: async () => ({ status: "approved" }),
      }).current;

      expect(canTrackExternalRequests(ref.current)).toBe(true);
      expect(yield* lookup).toEqual({ status: "approved" });
    })
  );

  it.effect("fails a lookup on a wallet without the capability", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(statusOf().getTransactionStatus("id"));

      expect(failure).toMatchObject({
        _tag: "ExternalProviderError",
        message: "Transaction status capability is unavailable",
      });
    })
  );
});
