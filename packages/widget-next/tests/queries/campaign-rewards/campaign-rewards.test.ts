import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Reactivity } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import {
  CampaignPayoutPage,
  WalletCampaignRewardsPage,
} from "../../../src/domain/earn/campaign-rewards.ts";
import {
  CampaignId,
  WalletAddress,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  CampaignPayouts,
  campaignPayouts,
  WalletCampaignRewards,
} from "../../../src/queries/campaign-rewards/campaign-rewards.ts";
import { walletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import type {
  CampaignPayoutsRequest,
  YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  yieldApiCampaignPayoutDtoFixture,
  yieldApiCampaignRewardsDtoFixture,
} from "../../fixtures/index.ts";
import {
  flush,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const checksumAddress = Schema.decodeSync(WalletAddress)(
  "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"
);
const campaignId = Schema.decodeSync(CampaignId)(
  "8f4f5c3a-1d2b-4c3e-9f00-2a7b6c5d4e01"
);
const scope = (address: WalletAddress) =>
  new WalletScopeKey({ address, network: "ethereum" });
const owner = walletScopeOwnerArgs(scope(checksumAddress));

const rewardsPage = Schema.decodeSync(WalletCampaignRewardsPage)({
  items: [yieldApiCampaignRewardsDtoFixture()],
});

/** One pending payout of the same amount per page: alike, yet each its own. */
const payoutsPage = (offset: number) =>
  Schema.decodeSync(CampaignPayoutPage)({
    items: [yieldApiCampaignPayoutDtoFixture()],
    limit: 20,
    offset,
    total: 45,
  });

const provideRewards = (sources: Partial<YieldResourceSource["Service"]>) =>
  Effect.provide(
    queryTestLayer(
      Layer.mergeAll(WalletCampaignRewards.layer, CampaignPayouts.layer).pipe(
        Layer.provide(yieldResourceSourceLayer(sources))
      )
    )
  );

describe("WalletCampaignRewards", () => {
  it.effect(
    "reads a wallet's rewards across every campaign in one request per owner",
    () => {
      const listWalletCampaignRewards = vi.fn(() =>
        Effect.succeed(rewardsPage)
      );
      return Effect.gen(function* () {
        const rewards = yield* WalletCampaignRewards.get(owner);
        yield* WalletCampaignRewards.get(
          walletScopeOwnerArgs(
            scope(WalletAddress.make(checksumAddress.toLowerCase()))
          )
        );

        expect(rewards.items).toHaveLength(1);
        expect(listWalletCampaignRewards).toHaveBeenCalledExactlyOnceWith({
          address: checksumAddress.toLowerCase(),
        });
      }).pipe(provideRewards({ listWalletCampaignRewards }));
    }
  );

  it.effect("reads again when the owner's positions are invalidated", () => {
    const listWalletCampaignRewards = vi.fn(() => Effect.succeed(rewardsPage));
    return Effect.gen(function* () {
      yield* watch(WalletCampaignRewards.changes(owner));

      yield* Reactivity.invalidate(
        resourceInvalidationKeys.yieldPositions(scope(checksumAddress))
      );
      yield* flush;

      expect(listWalletCampaignRewards).toHaveBeenCalledTimes(2);
    }).pipe(provideRewards({ listWalletCampaignRewards }));
  });
});

describe("CampaignPayouts", () => {
  const args = { owner, campaignId };

  it.effect(
    "keeps earlier pages when showing more, and knows when there are none left",
    () => {
      const listCampaignPayouts = vi.fn((request: CampaignPayoutsRequest) =>
        Effect.succeed(payoutsPage(request.offset))
      );
      return Effect.gen(function* () {
        const first = campaignPayouts(yield* CampaignPayouts.get(args));
        expect(first).toMatchObject({ total: 45 });
        expect(
          (yield* TestQuery.entry(CampaignPayouts, args))?.more?._tag
        ).toBe("Available");

        const second = yield* CampaignPayouts.loadMore(args);
        expect(campaignPayouts(second.pages).items).toHaveLength(2);

        // 45 payouts in pages of 20: the third page is the last.
        const third = yield* CampaignPayouts.loadMore(args);
        expect(third.hasMore).toBe(false);
        expect(campaignPayouts(third.pages).items).toHaveLength(3);

        expect(
          listCampaignPayouts.mock.calls.map(([request]) => request)
        ).toEqual(
          [0, 20, 40].map((offset) => ({
            address: checksumAddress.toLowerCase(),
            campaignId,
            limit: 20,
            offset,
          }))
        );
      }).pipe(provideRewards({ listCampaignPayouts }));
    }
  );

  it.effect(
    "keeps the loaded payouts when the next page fails, and loads it on retry",
    () => {
      let failSecondPage = true;
      const listCampaignPayouts = vi.fn((request: CampaignPayoutsRequest) =>
        request.offset > 0 && failSecondPage
          ? Effect.fail(unreachable("campaign-payouts"))
          : Effect.succeed(payoutsPage(request.offset))
      );
      return Effect.gen(function* () {
        yield* CampaignPayouts.get(args);
        yield* CampaignPayouts.loadMore(args).pipe(Effect.ignore);
        const entry = yield* TestQuery.entry(CampaignPayouts, args);
        expect(entry?.more?._tag).toBe("Failed");

        failSecondPage = false;
        const retried = yield* CampaignPayouts.loadMore(args);
        expect(campaignPayouts(retried.pages).items).toHaveLength(2);
      }).pipe(provideRewards({ listCampaignPayouts }));
    }
  );
});
