import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

import { getLedgerAdditionalAddresses } from "../../../src/services/wallet/internal/adapters/ledger/ledger-additional-addresses";

const cosmosKey =
  "034f04181eeba35391b858633a765c4a0c189697b40d216354d50890d350c70290";
const cosmosKeyBase64 = "A08EGB7ro1ORuFhjOnZcSgwYlpe0DSFjVNUIkNNQxwKQ";
const edpk = "edpkuBknW28nW72KG6RoHtYW7p12T6GKc7nAbwYX5m8Wd9sDVC9yav";

const account = (
  id: string,
  currency: string,
  address: string,
  parentAccountId?: string
) => ({
  address,
  currency,
  id,
  ...(parentAccountId === undefined ? {} : { parentAccountId }),
});

const cosmosAccount = account("cosmos-1", "cosmos", "cosmos1old");
const otherCosmosAccount = account("cosmos-2", "cosmos", "cosmos1new");
const tezosAccount = account("tezos-1", "tezos", "tz1abc");
const ethereumAccount = account("ethereum-1", "ethereum", "0xabc");

/** Asks for `address` among `accounts`, Ledger Live answering `key`. */
const ask = (
  address: string,
  key: Effect.Effect<string, unknown>,
  accounts: ReadonlyArray<ReturnType<typeof account>> = [
    cosmosAccount,
    otherCosmosAccount,
    tezosAccount,
    ethereumAccount,
  ]
) =>
  getLedgerAdditionalAddresses({
    accounts,
    address,
    getPublicKey: () => key,
  });

describe("Ledger Live Additional Addresses", () => {
  it.effect(
    "asks Ledger Live for the key of the account with the requested address",
    () =>
      Effect.gen(function* () {
        const asked: Array<string> = [];
        const result = yield* getLedgerAdditionalAddresses({
          accounts: [cosmosAccount, otherCosmosAccount],
          address: "cosmos1old",
          getPublicKey: (accountId) => {
            asked.push(accountId);
            return Effect.succeed(cosmosKey);
          },
        });

        expect(asked).toEqual(["cosmos-1"]);
        expect(result).toEqual({ cosmosPubKey: cosmosKeyBase64 });
      })
  );

  it.effect("asks for a token account's parent account", () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];
      yield* getLedgerAdditionalAddresses({
        accounts: [
          account("token-1", "cosmos/token", "cosmos1old", "cosmos-1"),
          cosmosAccount,
        ],
        address: "cosmos1old",
        getPublicKey: (accountId) => {
          asked.push(accountId);
          return Effect.succeed(cosmosKey);
        },
      });

      expect(asked).toEqual(["cosmos-1"]);
    })
  );

  it.effect("sends nothing for an address no Ledger Live account has", () =>
    Effect.gen(function* () {
      expect(
        yield* ask("cosmos1gone", Effect.die("asked Ledger Live for a key"))
      ).toBeNull();
    })
  );

  it.effect(
    "sends nothing for a Cosmos key that is not a compressed secp256k1 key",
    () =>
      Effect.gen(function* () {
        for (const key of [
          "not-hex",
          "044f04181eeba35391b858633a765c4a0c189697b40d216354d50890d350c70290",
        ]) {
          expect(yield* ask("cosmos1old", Effect.succeed(key))).toBeNull();
        }
      })
  );

  it.effect("sends an Ed25519 Tezos key as Ledger Live returns it", () =>
    Effect.gen(function* () {
      expect(yield* ask("tz1abc", Effect.succeed(edpk))).toEqual({
        tezosPubKey: edpk,
      });
    })
  );

  it.effect(
    "sends nothing for a secp256k1 or P-256 Tezos key, which the Yield API refuses",
    () =>
      Effect.gen(function* () {
        for (const key of [
          "sppk7bMuoa8w2LSKz3XEuPsKx1WavsMLCWgbWG9CZNAsJg9eTmkXRPd",
          "p2pk67K1dwkDFPB63RZU5H3SoMCvmJdKZDZszc7U4FiGKN2YypKdDCB",
        ]) {
          expect(yield* ask("tz1abc", Effect.succeed(key))).toBeNull();
        }
      })
  );

  it.effect("sends nothing when Ledger Live fails to return the key", () =>
    Effect.gen(function* () {
      expect(yield* ask("cosmos1old", Effect.fail("rejected"))).toBeNull();
    })
  );

  it.effect(
    "sends nothing when Ledger Live does not answer within 5 seconds",
    () =>
      Effect.gen(function* () {
        const asking = yield* ask("cosmos1old", Effect.never).pipe(
          Effect.forkChild({ startImmediately: true })
        );
        yield* TestClock.adjust("5 seconds");

        expect(yield* Fiber.join(asking)).toBeNull();
      })
  );

  it.effect("asks nothing for an EVM account", () =>
    Effect.gen(function* () {
      expect(
        yield* ask("0xabc", Effect.die("asked Ledger Live for a key"))
      ).toBeNull();
    })
  );
});
