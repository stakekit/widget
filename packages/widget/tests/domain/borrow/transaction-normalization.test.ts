import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Schema } from "effect";

import {
  decodeBorrowTransactionForWallet,
  decodeBorrowTypedDataForWallet,
  Transaction,
} from "../../../src/domain/borrow/transaction.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);

const transaction = (signablePayload: unknown) =>
  Schema.decodeUnknownSync(Transaction)({
    address,
    chainId: "8453",
    id: "tx-1",
    network: "base",
    signablePayload,
    signingFormat: "EVM_TRANSACTION",
    status: "WAITING_FOR_SIGNATURE",
    type: "BORROW",
  });

const typedDataTransaction = (chainId: unknown) =>
  Schema.decodeUnknownSync(Transaction)({
    address,
    chainId: "8453",
    id: "tx-typed-data",
    network: "base",
    signablePayload: {
      domain: { chainId, name: "Borrow Authorization" },
      message: { owner: address },
      primaryType: "Authorization",
      types: {
        Authorization: [{ name: "owner", type: "address" }],
      },
    },
    signingFormat: "EIP712_TYPED_DATA",
    status: "WAITING_FOR_SIGNATURE",
    type: "BORROW",
  });

describe("borrow transaction wallet normalization", () => {
  it.effect(
    "strictly decodes and serializes an EVM payload for the wallet",
    () =>
      Effect.gen(function* () {
        const { tx: serialized } = yield* decodeBorrowTransactionForWallet(
          transaction(
            JSON.stringify({
              data: "0xabcdef",
              from: address,
              gasLimit: "21000",
              to: "0x0000000000000000000000000000000000000002",
              value: "0",
            })
          )
        );

        expect(JSON.parse(serialized)).toEqual({
          chainId: 8453,
          data: "0xabcdef",
          from: address,
          gasLimit: "21000",
          to: "0x0000000000000000000000000000000000000002",
          type: 0,
          value: "0",
        });
      })
  );

  it.effect("drops a quoted nonce so the wallet selects it", () =>
    Effect.gen(function* () {
      const { tx: serialized } = yield* decodeBorrowTransactionForWallet(
        transaction(
          JSON.stringify({
            data: "0xabcdef",
            from: address,
            gasLimit: "21000",
            nonce: 0,
            to: "0x0000000000000000000000000000000000000002",
          })
        )
      );

      expect(JSON.parse(serialized)).not.toHaveProperty("nonce");
    })
  );

  it.effect("rejects malformed and unsafe EIP-712 chain IDs", () =>
    Effect.gen(function* () {
      for (const chainId of ["invalid", "9007199254740992"]) {
        const exit = yield* Effect.exit(
          decodeBorrowTypedDataForWallet(typedDataTransaction(chainId))
        );

        expect(Exit.isFailure(exit)).toBe(true);
      }
    })
  );

  it.effect("rejects missing, malformed, and non-hex payload fields", () =>
    Effect.gen(function* () {
      const valid = transaction(
        JSON.stringify({
          data: "0xabcdef",
          from: address,
          gasLimit: "21000",
          to: address,
        })
      );

      for (const payload of [
        undefined,
        "not-json",
        JSON.stringify({
          data: "invalid",
          from: address,
          gasLimit: "21000",
          to: address,
        }),
      ]) {
        const exit = yield* Effect.exit(
          decodeBorrowTransactionForWallet({
            ...valid,
            signablePayload: payload,
          } as Transaction)
        );

        expect(Exit.isFailure(exit)).toBe(true);
      }
    })
  );

  it.effect(
    "preserves a quoted Base Unit Amount beyond the JavaScript safe integer range",
    () =>
      Effect.gen(function* () {
        const { tx: serialized } = yield* decodeBorrowTransactionForWallet(
          transaction(
            JSON.stringify({
              data: "0xabcdef",
              from: address,
              gasLimit: "21000",
              to: "0x0000000000000000000000000000000000000002",
              value: "1000000000000000001",
            })
          )
        );

        expect(JSON.parse(serialized)).toMatchObject({
          gasLimit: "21000",
          value: "1000000000000000001",
        });
      })
  );

  it.effect("rejects an EVM payload with an unsupported transaction type", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        decodeBorrowTransactionForWallet(
          transaction(
            JSON.stringify({
              data: "0xabcdef",
              from: address,
              gasLimit: "21000",
              to: address,
              type: 1,
            })
          )
        )
      );

      expect(Exit.isFailure(exit)).toBe(true);
    })
  );
});
