import { Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { BorrowAccountSnapshot } from "../../domain/borrow/borrow-account-snapshot.ts";
import {
  type BorrowPositions,
  deriveBorrowPositions,
} from "../../domain/borrow/borrow-positions.ts";
import { Integration } from "../../domain/borrow/integration.ts";
import {
  type BorrowNetwork,
  isBorrowNetwork,
} from "../../domain/borrow/network.ts";
import {
  type WalletScopeKey,
  WalletScopeOwnerKey,
  walletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope.ts";
import { BorrowResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { BorrowIntegrations } from "../borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../borrow-markets/borrow-markets.ts";
import { BorrowReadError, borrowRead } from "../borrow-resource-error.ts";
import { WalletScopeOwnerArgs } from "../conventions.ts";

/** A Wallet Scope Owner on a Borrow network, as Borrow's query args. */
export type BorrowOwner = Readonly<{
  address: WalletScopeKey["address"];
  network: BorrowNetwork;
}>;

/**
 * Whose Borrow positions a page reads: the wallet's owner while Borrow is on
 * and the wallet is on a Borrow network; nobody's otherwise.
 */
export const borrowOwnerOf = ({
  borrowEnabled,
  scope,
}: {
  readonly borrowEnabled: boolean;
  readonly scope: Pick<WalletScopeKey, "address" | "network"> | null;
}): BorrowOwner | undefined => {
  if (!borrowEnabled || scope === null) return undefined;
  const { address, network } = walletScopeOwnerKey(scope);
  return isBorrowNetwork(network) ? { address, network } : undefined;
};

const IntegrationPosition = Schema.Struct({
  integration: Schema.toType(Integration),
  position: Schema.toType(BorrowAccountSnapshot),
});

/**
 * A Wallet Scope Owner's account in each Borrow integration on its network,
 * read again every minute while shown and whenever its Borrow positions are
 * invalidated. None on a network without Borrow, or when Borrow is off.
 */
export class BorrowPositionData extends Query.Service<BorrowPositionData>()(
  "@stakekit/widget/queries/BorrowPositionData",
  {
    args: WalletScopeOwnerArgs,
    success: Schema.Array(IntegrationPosition),
    error: BorrowReadError,
    staleTime: "1 minute",
    refetchInterval: "1 minute",
    reactivityKeys: (owner) =>
      resourceInvalidationKeys.borrowPositions(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* BorrowResourceSource;
      return ({ address, network }) => {
        if (!isBorrowNetwork(network)) return Effect.succeed([]);
        return BorrowIntegrations.get({}).pipe(
          Effect.flatMap((all) =>
            source
              .getPositionData({
                address,
                integrations: all.filter((integration) =>
                  integration.networks.includes(network)
                ),
                network,
              })
              .pipe(borrowRead([]))
          )
        );
      };
    })
  );
}

/**
 * The markets a Wallet Scope Owner's Borrow positions resolve against:
 * every market of its network, so a holding stays manageable when the host
 * lists only the project's enabled markets for new borrows.
 */
const positionMarketsArgs = (network: BorrowNetwork) => ({
  network,
  scope: "all" as const,
});

/**
 * Both resources of one owner's Borrow Positions. Keep a previous result
 * through a refetch, never across a switch of owner or network.
 */
export const borrowPositionsQueries = <I, M = never>(
  ownerOf: (input: I) => WalletScopeOwnerArgs | undefined,
  onChange?: () => M
) => ({
  positionData: {
    query: BorrowPositionData,
    args: (input: I) => {
      const owner = ownerOf(input);
      return owner && isBorrowNetwork(owner.network) ? owner : undefined;
    },
    dropPrevious: true,
    onChange,
  },
  positionMarkets: {
    query: BorrowMarkets,
    args: (input: I) => {
      const owner = ownerOf(input);
      return owner && isBorrowNetwork(owner.network)
        ? positionMarketsArgs(owner.network)
        : undefined;
    },
    dropPrevious: true,
    onChange,
  },
});

export type BorrowPositionsResults = Readonly<{
  positionData: Query.Result<typeof BorrowPositionData>;
  positionMarkets: Query.Result<typeof BorrowMarkets>;
}>;

/** The integrations read by the account can themselves have failed. */
export const retryBorrowPositions = (
  owner: WalletScopeOwnerArgs
): ReadonlyArray<Query.Target> =>
  isBorrowNetwork(owner.network)
    ? [
        BorrowIntegrations,
        BorrowPositionData.entry(owner),
        BorrowMarkets.entry(positionMarketsArgs(owner.network)),
      ]
    : [];

/** Either read can fail while the other is still loading. */
export const borrowPositionsFailed = ({
  positionData,
  positionMarkets,
}: BorrowPositionsResults) =>
  (AsyncResult.isFailure(positionData) && !positionData.waiting) ||
  (AsyncResult.isFailure(positionMarkets) && !positionMarkets.waiting);

const positionsFrom = (
  snapshots: Query.Success<typeof BorrowPositionData>,
  { items, rejected }: Query.Success<typeof BorrowMarkets>
) =>
  deriveBorrowPositions({
    integrationAccountSnapshots: snapshots.map(({ integration, position }) => ({
      accountSnapshot: position,
      integration,
    })),
    markets: items,
    unreadableMarketIds: rejected,
  });

/** A failed refetch keeps the last usable positions. */
export const borrowPositionsOf = ({
  positionData,
  positionMarkets,
}: BorrowPositionsResults): AsyncResult.AsyncResult<
  BorrowPositions,
  BorrowReadError
> =>
  AsyncResult.map(
    AsyncResult.all({ positionData, positionMarkets }),
    ({ positionData, positionMarkets }) =>
      positionsFrom(positionData, positionMarkets)
  );

/** Both reads succeeded and none is under way. */
export const borrowPositionsAreFresh = ({
  positionData,
  positionMarkets,
}: BorrowPositionsResults) =>
  AsyncResult.isSuccess(positionData) &&
  !positionData.waiting &&
  AsyncResult.isSuccess(positionMarkets) &&
  !positionMarkets.waiting;

/** The last positions read, through a refetch or a failed one, and markets. */
export const lastBorrowPositionsOf = (results: BorrowPositionsResults) =>
  Option.getOrNull(
    Option.all({
      positions: AsyncResult.value(borrowPositionsOf(results)),
      markets: AsyncResult.value(results.positionMarkets).pipe(
        Option.map(({ items }) => items)
      ),
    })
  );
