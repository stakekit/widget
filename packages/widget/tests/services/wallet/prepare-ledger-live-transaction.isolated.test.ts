import { describe, expect, it } from "@effect/vitest";
import type { RawTransaction } from "@ledgerhq/wallet-api-core";
import { Effect, Result } from "effect";
import { vi } from "vitest";

import type { Network } from "../../../src/domain/network/network";
import { makePrepareLedgerLiveTransaction } from "../../../src/services/wallet/internal/adapters/ledger/prepare-ledger-live-transaction";

/**
 * The TON converter loads lazily. Its module fails to load once (a dropped
 * chunk request), then loads: a failed load must not stay cached.
 */
const tonLoads = vi.hoisted(() => ({ failNext: false }));

vi.mock(
  "../../../src/services/wallet/internal/adapters/ledger/ton-ledger-transaction",
  () => ({
    get convertTonLedgerTransaction() {
      if (tonLoads.failNext) {
        tonLoads.failNext = false;
        throw new Error("Failed to fetch dynamically imported module");
      }
      return () => Result.succeed({ family: "ton" } as RawTransaction);
    },
  })
);

// Yield API payloads, as the family converters' own tests build them.
const ethereumDeposit =
  '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x01d4c0","to":"0x9D39A5DE30e57443BfF2A8307A4256c8797A3497","data":"0x6e553f650000000000000000000000000000000000000000000000056bc75e2d631000000000000000000000000000008ba1f109551bd432803012645ac136ddd64dba72","nonce":7,"type":2,"maxFeePerGas":"0x06fc23ac00","maxPriorityFeePerGas":"0x59682f00","chainId":1}';
// The same deposit on Harmony: a valid EVM payload for its own chain.
const harmonyDeposit = ethereumDeposit.replace(
  '"chainId":1}',
  '"chainId":1666600000}'
);
const celoLock =
  '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0186a0","value":"0x4563918244f40000","to":"0x6cC083Aed9e3ebe302A6336dBC7c921C9f03349E","data":"0xf83d08ba","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}';
// A CELO token transfer: valid EVM, but no Ledger Live celo mode.
const celoTransfer =
  '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0186a0","to":"0x471EcE3750Da237f93B8E339c536989b8978a438","data":"0xa9059cbb00000000000000000000000081cef0668e15639d0b101bdc3067699309d73bed0000000000000000000000000000000000000000000000004563918244f40000","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}';

type PrepareParams = {
  readonly family: "borrow" | "yield";
  readonly network: Network;
  readonly tx: string;
};

const prepare = (params: PrepareParams) =>
  makePrepareLedgerLiveTransaction.pipe(
    Effect.flatMap((prepareTransaction) => prepareTransaction(params))
  );

const refusal = (params: PrepareParams) =>
  Effect.flip(prepare(params)).pipe(Effect.map((error) => error._tag));

describe("prepareLedgerLiveTransaction", () => {
  it.effect("routes a Yield EVM payload to the ethereum family", () =>
    Effect.gen(function* () {
      const prepared = yield* prepare({
        family: "yield",
        network: "ethereum",
        tx: ethereumDeposit,
      });

      expect(prepared.family).toBe("ethereum");
    })
  );

  it.effect("routes celo to the celo family, not the EVM converter", () =>
    Effect.gen(function* () {
      const prepared = yield* prepare({
        family: "yield",
        network: "celo",
        tx: celoLock,
      });

      expect(prepared).toMatchObject({ family: "celo", mode: "lock" });
    })
  );

  it.effect("refuses a payload its network's converter cannot map", () =>
    Effect.gen(function* () {
      expect(
        yield* refusal({ family: "yield", network: "celo", tx: celoTransfer })
      ).toBe("LedgerLiveTransactionRefusedError");
    })
  );

  it.effect("signs Borrow on an EVM network with the EVM converter", () =>
    Effect.gen(function* () {
      const prepared = yield* prepare({
        family: "borrow",
        network: "ethereum",
        tx: ethereumDeposit,
      });

      expect(prepared.family).toBe("ethereum");
    })
  );

  it.effect.each(["solana", "celo"] as const)(
    "refuses Borrow on %s",
    (network) =>
      Effect.gen(function* () {
        expect(
          yield* refusal({ family: "borrow", network, tx: celoLock })
        ).toBe("LedgerLiveTransactionRefusedError");
      })
  );

  it.effect("loads a lazy converter again after a failed load", () =>
    Effect.gen(function* () {
      const prepareTransaction = yield* makePrepareLedgerLiveTransaction;
      const ton = { family: "yield", network: "ton", tx: "te6cc" } as const;
      tonLoads.failNext = true;

      const failure = yield* Effect.flip(prepareTransaction(ton));
      const prepared = yield* prepareTransaction(ton);

      expect(failure._tag).toBe("LedgerLiveConverterLoadError");
      expect(prepared.family).toBe("ton");
    })
  );

  it.effect.each(["yield", "borrow"] as const)(
    "refuses %s on an EVM network Ledger Live is not offered on",
    (family) =>
      Effect.gen(function* () {
        expect(
          yield* refusal({ family, network: "harmony", tx: harmonyDeposit })
        ).toBe("LedgerLiveTransactionRefusedError");
      })
  );

  it.effect("refuses a network without a Ledger Live converter", () =>
    Effect.gen(function* () {
      expect(
        yield* refusal({ family: "yield", network: "cardano", tx: "84a4" })
      ).toBe("LedgerLiveTransactionRefusedError");
    })
  );
});
