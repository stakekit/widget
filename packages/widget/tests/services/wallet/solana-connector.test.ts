import { describe, expect, it } from "@effect/vitest";
import type { Adapter } from "@solana/wallet-adapter-base";
import { Connection, Keypair } from "@solana/web3.js";
import { Effect } from "effect";

import {
  deserializeSolanaTransaction,
  makeSolanaSigner,
} from "../../../src/services/wallet/internal/adapters/solana/signer.ts";
import { decodeSolanaTransactionToBuffer } from "../../../src/services/wallet/internal/adapters/solana/transaction.ts";
import { solanaPayerSeed, solanaPayload } from "../../fixtures/payloads.ts";

describe("solana connector", () => {
  it("decodes padded base64 payloads before deserializing", () => {
    const bytes = Buffer.from([1, 2, 3, 4]);
    const decodedTx = decodeSolanaTransactionToBuffer(bytes.toString("base64"));

    expect(decodedTx.encoding).toBe("base64");
    expect(decodedTx.buffer.equals(bytes)).toBe(true);
  });

  it("decodes unpadded base64 payloads before deserializing", () => {
    const bytes = Buffer.from([1, 2, 3, 4]);
    const unpaddedBase64 = bytes.toString("base64").replace(/=+$/u, "");

    const decodedTx = decodeSolanaTransactionToBuffer(unpaddedBase64);

    expect(decodedTx.encoding).toBe("base64");
    expect(decodedTx.buffer.equals(bytes)).toBe(true);
  });

  it("supports hex payloads with 0x prefix", () => {
    const decodedTx = decodeSolanaTransactionToBuffer("0x01020304");

    expect(decodedTx.encoding).toBe("hex");
    expect(decodedTx.buffer.equals(Buffer.from([1, 2, 3, 4]))).toBe(true);
  });

  it.effect.each([
    ["words", "sent"],
    ["a shorter signature", Buffer.alloc(63, 7).toString("base64")],
  ])("reports %s for a sent transaction as an unknown outcome", ([, sent]) =>
    Effect.gen(function* () {
      const { publicKey } = Keypair.fromSeed(solanaPayerSeed);
      const signer = makeSolanaSigner({
        adapter: {
          connected: true,
          publicKey,
          on: () => {},
          off: () => {},
          sendTransaction: async () => sent,
        } as unknown as Adapter,
        connection: new Connection("https://api.mainnet-beta.solana.com"),
      });

      const failure = yield* Effect.flip(
        signer.signTransaction?.({
          owner: { address: publicKey.toBase58(), network: "solana" },
          tx: solanaPayload,
        } as never) ?? Effect.die("Solana signs no transactions")
      );

      expect(failure).toMatchObject({ _tag: "WalletOutcomeUnknownError" });
    })
  );

  it("throws when a payload is neither a versioned nor a legacy transaction", () => {
    expect(() => deserializeSolanaTransaction("not-a-valid-tx")).toThrow(
      "Failed to deserialize Solana transaction"
    );
  });
});
