import { Effect, Option, Schema } from "effect";
import { Query } from "effect/ui";

import {
  type CampaignPayout,
  CampaignPayoutPage,
  WalletCampaignRewardsPage,
} from "#legacy/domain/earn/campaign-rewards.ts";
import { CampaignId } from "#legacy/domain/identity/identifiers.ts";
import { WalletScopeOwnerKey } from "#legacy/domain/wallet/wallet-scope.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import { getNextPageOffset } from "../../shared/pagination.ts";
import { ApiReadError, WalletScopeOwnerArgs } from "../conventions.ts";

/** The API caches a wallet's rewards for a minute and accrues them hourly. */
const staleTime = "1 minute";

/**
 * A wallet's rewards in every Campaign it accrued in, one read per Wallet
 * Scope Owner for all its positions.
 */
export class WalletCampaignRewards extends Query.Service<WalletCampaignRewards>()(
  "@stakekit/widget-next/queries/WalletCampaignRewards",
  {
    args: WalletScopeOwnerArgs,
    success: Schema.toType(WalletCampaignRewardsPage),
    error: ApiReadError,
    staleTime,
    // Deposits and withdrawals change what the wallet qualifies for.
    reactivityKeys: (owner) =>
      resourceInvalidationKeys.yieldPositions(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ address }) => source.listWalletCampaignRewards({ address });
    })
  );
}

const PAYOUTS_PAGE_SIZE = 20;

/**
 * A payout and its place in the list. Payouts carry no id, so their place
 * tells them apart: two pending payouts of one amount are two payouts.
 */
type ListedPayout = {
  readonly position: number;
  readonly payout: CampaignPayout;
};

const PayoutsPage = Schema.toType(CampaignPayoutPage);

/**
 * A wallet's payouts in one Campaign, pending ones first, then newest
 * first, a page at a time; showing more keeps the earlier pages.
 */
export class CampaignPayouts extends Query.InfiniteService<CampaignPayouts>()(
  "@stakekit/widget-next/queries/CampaignPayouts",
  {
    args: { owner: WalletScopeOwnerArgs, campaignId: CampaignId },
    page: PayoutsPage,
    items: (page): ReadonlyArray<ListedPayout> =>
      (page.items ?? []).map((payout, index) => ({
        position: page.offset + index,
        payout,
      })),
    key: (listed) => String(listed.position),
    error: ApiReadError,
    cursor: Schema.Number,
    next: (lastPage) => getNextPageOffset(lastPage),
    staleTime,
    reactivityKeys: ({ owner }) =>
      resourceInvalidationKeys.yieldPositions(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ owner, campaignId }, cursor) =>
        source.listCampaignPayouts({
          address: owner.address,
          campaignId,
          limit: PAYOUTS_PAGE_SIZE,
          offset: Option.getOrElse(cursor, () => 0),
        });
    })
  );
}

/**
 * The payouts the loaded pages hold, and every payout the wallet has in the
 * Campaign (pending ones included), as the last page counts them.
 */
export const campaignPayouts = (
  pages: ReadonlyArray<typeof PayoutsPage.Type>
): {
  readonly items: ReadonlyArray<CampaignPayout>;
  readonly total: number | null;
} => ({
  items: CampaignPayouts.items(pages).map(({ payout }) => payout),
  total: pages.at(-1)?.total ?? null,
});
