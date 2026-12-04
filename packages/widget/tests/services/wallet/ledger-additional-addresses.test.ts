import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

import { getLedgerAdditionalAddresses } from "../../../src/services/wallet/internal/adapters/ledger/ledger-additional-addresses";

const edpk = "edpkuBknW28nW72KG6RoHtYW7p12T6GKc7nAbwYX5m8Wd9sDVC9yav";

describe("Ledger Live Additional Addresses", () => {
  it.effect("sends a Cosmos key Ledger Live returns in hex as base64", () =>
    Effect.gen(function* () {
      expect(
        yield* getLedgerAdditionalAddresses({
          network: "cosmos",
          publicKey: Effect.succeed(
            "034f04181eeba35391b858633a765c4a0c189697b40d216354d50890d350c70290"
          ),
        })
      ).toEqual({
        cosmosPubKey: "A08EGB7ro1ORuFhjOnZcSgwYlpe0DSFjVNUIkNNQxwKQ",
      });
    })
  );

  it.effect(
    "sends nothing for a Cosmos key that is not a compressed secp256k1 key",
    () =>
      Effect.gen(function* () {
        for (const publicKey of [
          "not-hex",
          "044f04181eeba35391b858633a765c4a0c189697b40d216354d50890d350c70290",
        ]) {
          expect(
            yield* getLedgerAdditionalAddresses({
              network: "osmosis",
              publicKey: Effect.succeed(publicKey),
            })
          ).toBeNull();
        }
      })
  );

  it.effect("sends an Ed25519 Tezos key as Ledger Live returns it", () =>
    Effect.gen(function* () {
      expect(
        yield* getLedgerAdditionalAddresses({
          network: "tezos",
          publicKey: Effect.succeed(edpk),
        })
      ).toEqual({ tezosPubKey: edpk });
    })
  );

  it.effect(
    "sends nothing for a secp256k1 or P-256 Tezos key, which the Yield API refuses",
    () =>
      Effect.gen(function* () {
        for (const publicKey of [
          "sppk7bMuoa8w2LSKz3XEuPsKx1WavsMLCWgbWG9CZNAsJg9eTmkXRPd",
          "p2pk67K1dwkDFPB63RZU5H3SoMCvmJdKZDZszc7U4FiGKN2YypKdDCB",
        ]) {
          expect(
            yield* getLedgerAdditionalAddresses({
              network: "tezos",
              publicKey: Effect.succeed(publicKey),
            })
          ).toBeNull();
        }
      })
  );

  it.effect("sends nothing when Ledger Live fails to return the key", () =>
    Effect.gen(function* () {
      expect(
        yield* getLedgerAdditionalAddresses({
          network: "cosmos",
          publicKey: Effect.fail("rejected"),
        })
      ).toBeNull();
    })
  );

  it.effect(
    "sends nothing when Ledger Live does not answer within 5 seconds",
    () =>
      Effect.gen(function* () {
        const asking = yield* getLedgerAdditionalAddresses({
          network: "cosmos",
          publicKey: Effect.never,
        }).pipe(Effect.forkChild({ startImmediately: true }));
        yield* TestClock.adjust("5 seconds");

        expect(yield* Fiber.join(asking)).toBeNull();
      })
  );

  it.effect("asks nothing for an EVM account", () =>
    Effect.gen(function* () {
      expect(
        yield* getLedgerAdditionalAddresses({
          network: "ethereum",
          publicKey: Effect.die("asked Ledger Live for a key"),
        })
      ).toBeNull();
    })
  );
});
