import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  type Address,
  BaseError,
  ChainMismatchError,
  createWalletClient,
  custom,
  zeroAddress,
} from "viem";
import { mainnet } from "viem/chains";

import {
  decodeBorrowEvmTransaction,
  decodeEvmTransaction,
  makeWagmiSigner,
} from "../../../src/services/wallet/internal/adapters/evm/signer.ts";
import { WalletBroadcastError } from "../../../src/services/wallet/wallet-errors.ts";
import { decodeWalletBroadcastResult } from "../../../src/services/wallet/wallet-transactions.ts";
import { ownedTransaction } from "../../support/connector-signer.ts";

const transaction = (fees: object) =>
  JSON.stringify({
    chainId: 1,
    data: "0x1234",
    from: zeroAddress,
    gasLimit: "21000",
    nonce: 1,
    to: zeroAddress,
    type: 2,
    value: "12",
    ...fees,
  });

const borrowTransaction = JSON.stringify({
  chainId: 1,
  data: "0x1234",
  from: zeroAddress,
  gasLimit: "21000",
  gasPrice: "7",
  to: zeroAddress,
  type: 0,
  value: "12",
});

/** What viem rejects with when a wallet's provider answers a send so. */
const sendRejection = (answer: () => Promise<unknown>) =>
  Effect.promise(() =>
    createWalletClient({
      account: zeroAddress,
      chain: mainnet,
      transport: custom({
        request: ({ method }: { method: string }) =>
          method === "eth_chainId" ? Promise.resolve("0x1") : answer(),
      }),
    })
      .sendTransaction({ to: zeroAddress, value: 1n })
      .then(
        () => new Error("sent"),
        (cause: unknown) => cause
      )
  );

const rejecting = (code: number | null, message: string) =>
  sendRejection(() =>
    Promise.reject(
      Object.assign(new Error(message), code === null ? {} : { code })
    )
  );

/** How the signer fails a send wagmi rejected with `cause`. */
const failureOf = (cause: unknown) =>
  Effect.flip(
    makeWagmiSigner({
      sendEvmTransaction: () =>
        Effect.fail(new WalletBroadcastError({ cause, customMessage: null })),
      signMessage: () => Effect.die("unused"),
      signTypedData: () => Effect.die("unused"),
    }).signTransaction(
      ownedTransaction({
        address: zeroAddress as Address,
        network: "ethereum",
        tx: transaction({ gasPrice: "7" }),
      })
    )
  );

describe("EVM wallet signer", () => {
  it.effect(
    "preserves a quoted Base Unit Amount beyond the JavaScript safe integer range",
    () =>
      Effect.gen(function* () {
        const value = "1000000000000000001";
        const decoded = yield* decodeEvmTransaction(
          transaction({ gasPrice: "7", value })
        );

        expect(decoded.value).toBe(1000000000000000001n);
      })
  );

  it.effect("decodes hex-quoted quantities as Base Unit Amounts", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeEvmTransaction(
        transaction({ gasLimit: "0x0193e0", maxFeePerGas: "0xbfa6de" })
      );

      expect(decoded.gas).toBe(103_392n);
      expect(decoded).toMatchObject({ maxFeePerGas: 12_560_094n });
    })
  );

  it.effect("prepares a legacy request and preserves its gas price", () =>
    Effect.gen(function* () {
      expect(
        yield* decodeEvmTransaction(transaction({ gasPrice: "7" }))
      ).toEqual({
        chainId: 1,
        data: "0x1234",
        gas: 21_000n,
        gasPrice: 7n,
        to: zeroAddress,
        type: "legacy",
        value: 12n,
      });
    })
  );

  it.effect("leaves the gas limit of Borrow transactions to the wallet", () =>
    Effect.gen(function* () {
      expect(yield* decodeBorrowEvmTransaction(borrowTransaction)).toEqual({
        chainId: 1,
        data: "0x1234",
        gasPrice: 7n,
        to: zeroAddress,
        type: "legacy",
        value: 12n,
      });
    })
  );

  it.effect("prepares an EIP-1559 request and preserves both fee fields", () =>
    Effect.gen(function* () {
      expect(
        yield* decodeEvmTransaction(
          transaction({ maxFeePerGas: "9", maxPriorityFeePerGas: "2" })
        )
      ).toEqual({
        chainId: 1,
        data: "0x1234",
        gas: 21_000n,
        maxFeePerGas: 9n,
        maxPriorityFeePerGas: 2n,
        to: zeroAddress,
        type: "eip1559",
        value: 12n,
      });
    })
  );

  it.effect.each([
    [
      "the wallet is on another chain",
      Effect.succeed(
        new BaseError("Transaction failed.", {
          cause: new ChainMismatchError({
            chain: mainnet,
            currentChainId: 10,
          }),
        })
      ),
    ],
    [
      "the balance can't pay",
      rejecting(-32_000, "insufficient funds for gas * price + value"),
    ],
    [
      "the wallet hides that the balance can't pay",
      rejecting(-32_603, "err: insufficient funds for transfer"),
    ],
    ["its parameters are invalid", rejecting(-32_602, "Invalid params")],
    ["it would revert", rejecting(3, "execution reverted: paused")],
    ["the account isn't authorized", rejecting(4100, "Unauthorized")],
    [
      "the WalletConnect session is gone",
      rejecting(
        null,
        "No matching key. session topic doesn't exist: 0123456789"
      ),
    ],
  ] as const)("may send again when %s", ([, rejected]) =>
    Effect.gen(function* () {
      expect(yield* failureOf(yield* rejected)).toMatchObject({
        _tag: "WalletBroadcastError",
      });
    })
  );

  it.effect.each([
    ["the provider timed out", rejecting(null, "Request timed out")],
    ["the wallet failed inside", rejecting(-32_603, "Internal error")],
    ["the wallet disconnected", rejecting(4900, "Disconnected")],
    ["the node already knows it", rejecting(-32_000, "already known")],
  ] as const)("never asks again after %s", ([, rejected]) =>
    Effect.gen(function* () {
      expect(yield* failureOf(yield* rejected)).toMatchObject({
        _tag: "WalletOutcomeUnknownError",
      });
    })
  );

  it.effect("cannot say what a broadcast without a hash came to", () =>
    Effect.gen(function* () {
      expect(yield* Effect.flip(decodeWalletBroadcastResult(""))).toMatchObject(
        { _tag: "WalletOutcomeUnknownError" }
      );
    })
  );

  it.effect("fails to decode a payload before asking the wallet", () =>
    Effect.gen(function* () {
      const signer = makeWagmiSigner({
        sendEvmTransaction: () => Effect.die("unused"),
        signMessage: () => Effect.die("unused"),
        signTypedData: () => Effect.die("unused"),
      });

      const decodeFailure = yield* Effect.flip(
        signer.signTransaction(
          ownedTransaction({
            address: zeroAddress,
            network: "ethereum",
            tx: "not-json",
          })
        )
      );

      expect(decodeFailure._tag).toBe("WalletDecodeError");
    })
  );
});
