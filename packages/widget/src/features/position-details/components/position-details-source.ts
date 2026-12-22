/**
 * What a position's page reads, in both Layouts: its Yield with its provider
 * and live campaign rate, the wallet's balances in it (revealed balances in
 * place), their prices, the wallet's
 * earnings in the Yield, the confidential balances being cancelled and,
 * while the Yield shows a campaign, the wallet's standing in it. A page
 * declares `positionDetailsQueries` and derives its view with
 * `positionDetailsSources`.
 */
import type BigNumber from "bignumber.js";
import { type DateTime, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";

import {
  type ConfidentialHandle,
  type EarnBalance,
  getVisibleShares,
} from "../../../domain/earn/balance.ts";
import { getYieldCampaignRewards } from "../../../domain/earn/campaign-rewards.ts";
import { getDisplayedCampaign } from "../../../domain/earn/campaign.ts";
import { getConfidentialRevealState } from "../../../domain/earn/confidential-vault.ts";
import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import {
  getPositionRate,
  type PositionRate,
} from "../../../domain/earn/position-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type { YieldRewardsSummary as Summary } from "../../../domain/portfolio/models.ts";
import {
  type BalanceDataKey,
  getHeldValidators,
  getPositionBalances,
  getPositionData,
  type PositionBalancesByType,
  toPositionBalancesByType,
  toPositionsData,
} from "../../../domain/portfolio/positions.ts";
import { type TokenString, tokenString } from "../../../domain/token/token.ts";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import { WalletCampaignRewards } from "../../../queries/campaign-rewards/campaign-rewards.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import {
  earnPositionOf,
  earnPositionQueries,
  type EarnPositionResults,
  heldEarnPositions,
} from "../../../queries/earn-positions/earn-positions.ts";
import { InFlightCancels } from "../../../queries/in-flight-cancels/in-flight-cancels.ts";
import {
  earningCampaigns,
  liveCampaignRate,
  loadedCampaignsByYield,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../queries/token-prices/token-prices.ts";
import { YieldRewardsSummary } from "../../../queries/yield-rewards-summary/yield-rewards-summary.ts";
import { walletScopeFromState } from "../../../services/wallet/wallet-scope-adapter.ts";
import {
  type Presentable,
  presentedValue,
  toPresentable,
} from "../../../shared/effect/async-result.ts";
import {
  yieldCampaignView,
  type YieldCampaignView,
} from "../../campaigns/index.ts";
import type { WalletShare } from "../../wallet/index.ts";
import {
  resolveYieldSummaryView,
  type YieldSummaryProvider,
} from "../../yield-summary/index.ts";
import {
  type PositionDetailsPageState,
  resolvePositionDetailsPageState,
} from "../model/page-state.ts";

/** A position: its Yield and which of its balances. */
export type PositionParams = Readonly<{
  integrationId: YieldId;
  balanceId: BalanceDataKey;
}>;

/** The Wallet Scope whose position shows; none until the wallets started. */
export const walletScope = (wallet: WalletShare): WalletScopeKey | null =>
  wallet.ready ? walletScopeFromState(wallet.connection) : null;

type Current = Readonly<{
  props: PositionParams;
  model: Readonly<{ now: DateTime.Utc | null }>;
  reads: Readonly<{ wallet: WalletShare }>;
}>;

type QueryResults = EarnPositionResults &
  Readonly<{
    campaigns: Query.Result<typeof ProjectCampaigns>;
    cancels: Query.Result<typeof InFlightCancels>;
    rewardsSummary: Query.Result<typeof YieldRewardsSummary>;
    campaignRewards: Query.Result<typeof WalletCampaignRewards>;
  }>;

/** The Campaign the Yield shows now; none until the clock ticked. */
const shownCampaign = (
  campaigns: QueryResults["campaigns"],
  yieldId: YieldId,
  now: DateTime.Utc | null
) =>
  now === null
    ? null
    : (getDisplayedCampaign(
        Option.getOrElse(AsyncResult.value(campaigns), () => []).filter(
          (campaign) => campaign.yieldId === yieldId
        ),
        now
      )?.campaign ?? null);

/** The position's balances as loaded, before revealed balances fill in. */
const loadedBalances = (
  positions: QueryResults["positions"],
  { integrationId, balanceId }: PositionParams
) =>
  getPositionBalances(
    getPositionData(
      toPositionsData(heldEarnPositions(positions)),
      integrationId
    ),
    balanceId
  );

const ownerArgs = ({ reads }: Current) => {
  const scope = walletScope(reads.wallet);
  return scope === null ? undefined : walletScopeOwnerArgs(scope);
};

/**
 * The queries a position's page declares. Prices wait for the Yield and the
 * position, cancels for a confidential Yield's pending balances, and the
 * wallet's campaign rewards for a campaign the Yield shows.
 */
export const positionDetailsQueries = {
  ...earnPositionQueries(
    ownerArgs,
    ({ props }: Current) => props.integrationId
  ),
  campaigns: { query: ProjectCampaigns, args: () => ({}) },
  prices: {
    query: TokenPrices,
    args: ({
      props,
      queries,
    }: Current & {
      queries: Pick<QueryResults, "opportunity" | "positions">;
    }) => {
      const integration = Option.getOrNull(
        AsyncResult.value(queries.opportunity)
      );
      const position = loadedBalances(queries.positions, props);
      return integration === null || position === null
        ? undefined
        : tokenPricesArgs({
            currency: "USD",
            tokenList: [
              integration.token,
              // Values the exit's estimated network fee.
              integration.mechanics.gasFeeToken,
              ...position.balances.map((balance) => balance.token),
            ],
          });
    },
  },
  cancels: {
    query: InFlightCancels,
    args: ({
      props,
      reads,
      queries,
    }: Current & {
      queries: Pick<QueryResults, "opportunity" | "positions">;
    }) => {
      const scope = walletScope(reads.wallet);
      const integration = Option.getOrNull(
        AsyncResult.value(queries.opportunity)
      );
      // Only a confidential vault's pending balances can be mid-cancel.
      return scope !== null &&
        integration !== null &&
        isConfidentialYield(integration) &&
        (loadedBalances(queries.positions, props)?.balances ?? []).some(
          (balance) => balance.type === "entering" || balance.type === "exiting"
        )
        ? { owner: walletScopeOwnerArgs(scope), yieldId: integration.id }
        : undefined;
    },
  },
  rewardsSummary: {
    query: YieldRewardsSummary,
    args: ({ props, reads }: Current) =>
      reads.wallet.ready && reads.wallet.connection.status === "connected"
        ? {
            address: reads.wallet.connection.address,
            yieldId: props.integrationId,
          }
        : undefined,
  },
  campaignRewards: {
    query: WalletCampaignRewards,
    dropPrevious: true,
    args: ({
      props,
      model,
      reads,
      queries,
    }: Current & { queries: Pick<QueryResults, "campaigns"> }) => {
      const scope = walletScope(reads.wallet);
      return scope !== null &&
        shownCampaign(queries.campaigns, props.integrationId, model.now) !==
          null
        ? walletScopeOwnerArgs(scope)
        : undefined;
    },
  },
};

/** One Value Token's worth of a Share, for the position's Details. */
type ShareConversion = Readonly<{
  rate: BigNumber;
  shareSymbol: string | undefined;
  symbol: string;
}>;

/** What the page resolves for actions. Entry counts holdings across the whole
 * Yield, not just the selected balance, when calculating campaign standing. */
export type PositionActionFacts = Readonly<{
  now: DateTime.Utc | null;
  balances: ReadonlyArray<EarnBalance>;
  prices: Query.Success<typeof TokenPrices> | null;
  campaign: YieldCampaignView | null;
  entryReads: Pick<QueryResults, "positions" | "campaignRewards">;
  impact: "unavailable" | "refreshing" | "ready";
  /** False when the position is as last read, its yield unchecked since. */
  upToDate: boolean;
  page: PositionDetailsPageState;
  integration: EarnYieldWithProvider | null;
  balancesByType: PositionBalancesByType | null;
  /** The validators the position is held through; null for a yield's. */
  providers: ReadonlyArray<YieldSummaryProvider> | null;
  rate: PositionRate | null;
  pricesStatus: Presentable<unknown, unknown>["_tag"];
  /** Whether the position has encrypted balances to reveal, or revealed ones. */
  revealState: "hidden" | "revealed" | null;
}>;

/** What a position's page shows, derived from its queries. */
export type PositionDetailsSources = PositionActionFacts &
  Readonly<{
    /** Whether the position's balances are held through validators. */
    validatorSource: boolean;
    cancellingHandles: ReadonlySet<ConfidentialHandle>;
    rewardsSummary: Presentable<Option.Option<Summary>, unknown>;
    shareConversions: ReadonlyMap<TokenString, ShareConversion>;
  }>;

/** Never project an action against a stale balance after a failed refresh. */
const impactStatus = (
  positions: QueryResults["positions"],
  upToDate: boolean
) => {
  if (!AsyncResult.isSuccess(positions) || !upToDate) return "unavailable";
  return positions.waiting ? "refreshing" : "ready";
};

const shareConversionsOf = (balancesByType: PositionBalancesByType | null) => {
  const conversions = new Map<TokenString, ShareConversion>();
  for (const balances of balancesByType?.values() ?? []) {
    for (const balance of balances) {
      const shareAmount = getVisibleShares(balance)?.amount;
      if (!shareAmount || balance.token.isPoints) continue;
      conversions.set(tokenString(balance.token), {
        rate: shareAmount.dividedBy(balance.amount),
        shareSymbol: balance.shareToken?.symbol,
        symbol: balance.token.symbol,
      });
    }
  }
  return conversions;
};

/**
 * A position's page sources from its queries' results, `now` being its
 * presentation clock (null until it first ticked). It reads no shared value,
 * so the page's subscriptions derive it too.
 */
export const positionDetailsSources = ({
  props,
  queries,
  now,
}: Readonly<{
  props: PositionParams;
  queries: QueryResults;
  now: DateTime.Utc | null;
}>): PositionDetailsSources => {
  // The Yield has its provider and, once the clock ticked, campaign rate.
  const earn = earnPositionOf(
    queries,
    props.integrationId,
    now === null
      ? undefined
      : liveCampaignRate(earningCampaigns(queries.campaigns, now))
  );
  const yieldResult = toPresentable(earn.yield);
  const integration = presentedValue(yieldResult);
  const prices = Option.getOrNull(AsyncResult.value(queries.prices));
  const checked = AsyncResult.getOrElse(
    AsyncResult.map(earn.held, (held) => held.checked),
    () => true
  );
  const position = toPresentable(
    AsyncResult.map(earn.held, (held) =>
      held.position === null
        ? null
        : getPositionBalances(
            getPositionData(
              toPositionsData([held.position]),
              props.integrationId
            ),
            props.balanceId
          )
    )
  );
  const balances = presentedValue(position);
  const balancesByType = balances
    ? toPositionBalancesByType(balances.balances)
    : null;
  const flatBalances = [...(balancesByType?.values() ?? [])].flat();
  const campaign =
    now === null
      ? null
      : yieldCampaignView(
          loadedCampaignsByYield(queries.campaigns),
          props.integrationId,
          now
        );
  const rate =
    integration === null
      ? null
      : getPositionRate({
          balanceRewardRate: balances?.rewardRate ?? null,
          getShownCampaign: () => campaign?.campaign ?? null,
          canEarnCampaign: () => {
            const status = Option.getOrNull(
              Option.map(AsyncResult.value(queries.campaignRewards), (page) =>
                getYieldCampaignRewards(page.items ?? [], integration.id)
              )
            )?.qualification?.status;
            return status !== "not_eligible" && status !== "below_threshold";
          },
          validators:
            balances?.type === "validators"
              ? getHeldValidators(balances.balances)
              : null,
          yieldRewardRate: integration.rewardRate,
        });

  return {
    now,
    balances: flatBalances,
    prices,
    campaign,
    entryReads: {
      positions: queries.positions,
      // What the wallet holds in an Unchecked Yield is unknown, and so is
      // where a deposit would leave it in a campaign.
      campaignRewards: checked
        ? queries.campaignRewards
        : AsyncResult.initial(),
    },
    impact: impactStatus(queries.positions, checked),
    upToDate: checked,
    page: resolvePositionDetailsPageState({
      checked,
      position,
      // The exit's validators (23) are not read by the overview.
      validatorsLoading: false,
      yieldOpportunity: yieldResult,
    }),
    integration,
    balancesByType,
    validatorSource: balances?.type === "validators",
    providers: resolveYieldSummaryView({
      validators: balances?.type === "validators" ? balances.validators : null,
      yield: integration,
    }).providers,
    rate,
    // Read locally: a failed lookup, even after an earlier success, just
    // leaves the balances looking pending.
    cancellingHandles: AsyncResult.isSuccess(queries.cancels)
      ? queries.cancels.value
      : new Set(),
    rewardsSummary: toPresentable(
      AsyncResult.map(queries.rewardsSummary, Option.fromNullishOr)
    ),
    pricesStatus: toPresentable(queries.prices)._tag,
    revealState: getConfidentialRevealState(integration, flatBalances),
    shareConversions: shareConversionsOf(balancesByType),
  };
};
