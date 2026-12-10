import { describe, expect, it } from "@effect/vitest";
import { Effect, HashMap, Option, Schema } from "effect";

import { ConfidentialTokenBalanceKey } from "../../src/domain/earn/confidential-balance.ts";
import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import { RevealedBalances } from "../../src/services/zama/revealed-balances.ts";
import { confidentialYieldFixture } from "../fixtures/index.ts";

const token = confidentialYieldFixture().inputTokens[0]!;
const decodeWalletAddress = Schema.decodeSync(WalletAddress);
const checksummed = "0xAbCd000000000000000000000000000000000001";

describe("RevealedBalances", () => {
  it.effect(
    "finds and forgets a token balance however its owner address is cased",
    () =>
      Effect.gen(function* () {
        const values = yield* RevealedBalances;
        yield* values.addTokenBalance(
          new ConfidentialTokenBalanceKey({
            owner: decodeWalletAddress(checksummed),
            token,
          }),
          9n
        );
        const lowercased = new ConfidentialTokenBalanceKey({
          owner: decodeWalletAddress(checksummed.toLowerCase()),
          token,
        });
        const found = HashMap.get(
          (yield* values.current).tokenBalances,
          lowercased
        );

        yield* values.forgetTokenBalance(lowercased);

        expect(Option.getOrNull(found)).toBe(9n);
        expect(HashMap.size((yield* values.current).tokenBalances)).toBe(0);
      }).pipe(Effect.provide(RevealedBalances.layer))
  );
});
