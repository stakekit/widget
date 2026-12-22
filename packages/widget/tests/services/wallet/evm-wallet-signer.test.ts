import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { zeroAddress } from "viem";

import {
  decodeBorrowEvmTransaction,
  decodeEvmTransaction,
  makeWagmiSigner,
} from "../../../src/services/wallet/internal/adapters/evm/signer.ts";
import { WalletBroadcastError } from "../../../src/services/wallet/wallet-errors.ts";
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

  it.effect("keeps decoding and broadcasting failures distinct", () =>
    Effect.gen(function* () {
      const cause = new Error("provider rejected");
      const signer = makeWagmiSigner({
        sendEvmTransaction: () =>
          Effect.fail(new WalletBroadcastError({ cause, customMessage: null })),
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
      const broadcastFailure = yield* Effect.flip(
        signer.signTransaction(
          ownedTransaction({
            address: zeroAddress,
            network: "ethereum",
            tx: transaction({ gasPrice: "7" }),
          })
        )
      );

      expect(decodeFailure._tag).toBe("WalletDecodeError");
      expect(broadcastFailure).toEqual(
        new WalletBroadcastError({ cause, customMessage: null })
      );
    })
  );
});
