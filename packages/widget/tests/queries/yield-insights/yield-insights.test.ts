import { describe, expect, it, vi } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";

import {
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  YieldKycStatus,
  YieldRewardRateHistory,
  YieldTvlHistory,
} from "../../../src/queries/yield-insights/yield-insights.ts";
import {
  advance,
  queryTestLayer,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const yieldId = YieldId.make("ethereum-eth-lido-staking");
const address = WalletAddress.make(
  "0x00000000000000000000000000000000000000a1"
);
const from = DateTime.makeUnsafe("2026-11-09T00:00:00.000Z");
const to = DateTime.makeUnsafe("2026-12-09T00:00:00.000Z");

describe("Yield insights", () => {
  it.effect(
    "read each Yield's KYC status and histories per args, fresh for two minutes",
    () => {
      const getKycStatus = vi.fn(() =>
        Effect.succeed({ kycStatus: "approved" as const })
      );
      const getRewardRateHistory = vi.fn(() =>
        Effect.succeed({ from, to, yieldId, items: [] })
      );
      const getTvlHistory = vi.fn(() =>
        Effect.succeed({ from, to, yieldId, items: [] })
      );
      return Effect.gen(function* () {
        const history = { interval: "day", period: "30d", yieldId } as const;
        yield* YieldKycStatus.get({ address, yieldId });
        yield* YieldRewardRateHistory.get(history);
        yield* YieldRewardRateHistory.get({ ...history, period: "1y" });
        yield* YieldTvlHistory.get(history);

        yield* advance("119 seconds");
        yield* YieldKycStatus.get({ address, yieldId });
        yield* YieldRewardRateHistory.get(history);
        yield* YieldTvlHistory.get(history);
        expect(getKycStatus.mock.calls).toEqual([[{ address, yieldId }]]);
        expect(getRewardRateHistory.mock.calls).toEqual([
          [history],
          [{ ...history, period: "1y" }],
        ]);
        expect(getTvlHistory).toHaveBeenCalledTimes(1);

        yield* advance("1 second");
        yield* YieldKycStatus.get({ address, yieldId });
        expect(getKycStatus).toHaveBeenCalledTimes(2);
      }).pipe(
        Effect.provide(
          queryTestLayer(
            Layer.mergeAll(
              YieldKycStatus.layer,
              YieldRewardRateHistory.layer,
              YieldTvlHistory.layer
            ).pipe(
              Layer.provide(
                yieldResourceSourceLayer({
                  getKycStatus,
                  getRewardRateHistory,
                  getTvlHistory,
                })
              )
            )
          )
        )
      );
    }
  );
});
