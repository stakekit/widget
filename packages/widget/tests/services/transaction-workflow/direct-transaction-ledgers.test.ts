import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import type { WalletScopeOwner } from "../../../src/domain/wallet/wallet-scope.ts";
import { DirectTransactionLedgers } from "../../../src/services/transaction-workflow/direct-transaction-ledgers.ts";

const owner = (address: string): WalletScopeOwner => ({
  address: WalletAddress.make(address),
  network: "ethereum",
});
const first = owner("0xAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCd");
const second = owner("0x0000000000000000000000000000000000000002");

describe("DirectTransactionLedgers", () => {
  it.effect("gives a Review's Ledger back only to the wallet it is of", () =>
    Effect.gen(function* () {
      const ledgers = yield* DirectTransactionLedgers;
      const review = {};
      const ledger = ledgers.of(review, first);

      expect(ledgers.of(review, second)).not.toBe(ledger);
      expect(ledgers.of(review, { ...first, network: "base" })).not.toBe(
        ledger
      );
      expect(ledgers.of({}, first)).not.toBe(ledger);
      // The same account, reconnected in another letter case.
      expect(ledgers.of(review, owner(first.address.toLowerCase()))).toBe(
        ledger
      );
    }).pipe(Effect.provide(DirectTransactionLedgers.layer))
  );
});
