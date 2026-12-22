import { describe, expect, it, vi } from "@effect/vitest";
import { TransactionStatus } from "@safe-global/safe-apps-sdk";
import { Effect, Schedule } from "effect";
import { zeroAddress } from "viem";

import {
  makeSafeSigner,
  type SafeTransactions,
} from "../../../src/services/wallet/internal/adapters/safe/signer.ts";
import { ownedTransaction } from "../../support/connector-signer.ts";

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

const input = ownedTransaction({
  address: zeroAddress,
  network: "ethereum",
  tx,
});

const makeSigner = (getBySafeTxHash: SafeTransactions["getBySafeTxHash"]) =>
  makeSafeSigner({
    confirmationRetries: 2,
    confirmationSchedule: Schedule.spaced("1 millis"),
    getProvider: () => Promise.reject(new Error("unused")),
    transactions: {
      getBySafeTxHash,
      send: async () => ({ safeTxHash: "safe-hash" }),
    },
  });

describe("Safe wallet signer", () => {
  it.live("submits and polls until the Safe transaction succeeds", () =>
    Effect.gen(function* () {
      let attempts = 0;
      const signer = makeSigner(async () => {
        attempts += 1;
        return attempts === 1
          ? { txStatus: TransactionStatus.AWAITING_CONFIRMATIONS }
          : { txHash: "0xsafe-hash", txStatus: TransactionStatus.SUCCESS };
      });

      expect(yield* signer.signTransaction(input)).toEqual({
        broadcasted: true,
        signedTx: "0xsafe-hash",
      });
      expect(attempts).toBe(2);
    })
  );

  it.effect("does not retry a terminal Safe failure", () =>
    Effect.gen(function* () {
      const getBySafeTxHash = vi.fn(async () => ({
        txStatus: TransactionStatus.FAILED,
      }));
      const failure = yield* Effect.flip(
        makeSigner(getBySafeTxHash).signTransaction(input)
      );

      expect(failure._tag).toBe("WalletBroadcastError");
      expect(getBySafeTxHash).toHaveBeenCalledTimes(1);
    })
  );
});
