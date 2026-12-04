import { describe, expect, it } from "@effect/vitest";
import { Effect, Ref } from "effect";

import { checkLedgerLiveUpdateRequired } from "../../../src/services/wallet/internal/adapters/ledger/ledger-live-admission";

/** A `wallet.info` stand-in answering each ask in turn. */
const makeReader = (answers: ReadonlyArray<string | null>) =>
  Ref.make(0).pipe(
    Effect.map((asks) =>
      Ref.getAndUpdate(asks, (count) => count + 1).pipe(
        Effect.flatMap((index) => {
          const answer = answers[index] ?? null;
          return answer === null
            ? Effect.fail("Ledger Live did not answer")
            : Effect.succeed(answer);
        })
      )
    )
  );

describe("Ledger Live update check", () => {
  it.effect("blocks a Ledger Live older than 4.24.0", () =>
    Effect.gen(function* () {
      const read = yield* makeReader(["4.23.1"]);

      expect(yield* checkLedgerLiveUpdateRequired(read)).toBe(true);
    })
  );

  it.effect("admits a supported Ledger Live", () =>
    Effect.gen(function* () {
      const read = yield* makeReader(["4.31.0"]);

      expect(yield* checkLedgerLiveUpdateRequired(read)).toBe(false);
    })
  );

  it.effect("retries a failed ask once before reading the version", () =>
    Effect.gen(function* () {
      const read = yield* makeReader([null, "4.23.1"]);

      expect(yield* checkLedgerLiveUpdateRequired(read)).toBe(true);
    })
  );

  it.effect("does not block when Ledger Live keeps failing", () =>
    Effect.gen(function* () {
      const read = yield* makeReader([null, null, "4.23.1"]);

      expect(yield* checkLedgerLiveUpdateRequired(read)).toBe(false);
    })
  );
});
