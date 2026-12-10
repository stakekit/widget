import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";

import {
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { YieldRewardsSummary } from "../../../src/queries/yield-rewards-summary/yield-rewards-summary.ts";
import type { YieldResourceSource } from "../../../src/services/api/resource-sources.ts";
import {
  advance,
  queryTestLayer,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

type GetRewardsSummary = YieldResourceSource["Service"]["getRewardsSummary"];

const address = WalletAddress.make(
  "0x00000000000000000000000000000000000000a1"
);
const yieldId = YieldId.make("ethereum-eth-native-staking");

describe("YieldRewardsSummary", () => {
  it.effect(
    "reads none for an untracked Yield and keeps it fresh for 10 minutes",
    () => {
      const getRewardsSummary = vi.fn<GetRewardsSummary>(
        () => Effect.succeedNone
      );
      return Effect.gen(function* () {
        expect(yield* YieldRewardsSummary.get({ address, yieldId })).toBeNull();
        // Shown, so the entry stays cached.
        yield* watch(YieldRewardsSummary.changes({ address, yieldId }));

        yield* advance("9 minutes");
        yield* YieldRewardsSummary.get({ address, yieldId });
        expect(getRewardsSummary).toHaveBeenCalledOnce();

        yield* advance("1 minute");
        yield* YieldRewardsSummary.get({ address, yieldId });
        expect(getRewardsSummary).toHaveBeenCalledTimes(2);
        expect(getRewardsSummary).toHaveBeenCalledWith({ address, yieldId });
      }).pipe(
        Effect.provide(
          queryTestLayer(
            YieldRewardsSummary.layer.pipe(
              Layer.provide(yieldResourceSourceLayer({ getRewardsSummary }))
            )
          )
        )
      );
    }
  );
});
