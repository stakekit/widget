import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { BorrowAccountSnapshot } from "#legacy/domain/borrow/borrow-account-snapshot.ts";
import {
  type BorrowPositions,
  deriveBorrowPositions,
} from "#legacy/domain/borrow/borrow-positions.ts";
import { Integration } from "#legacy/domain/borrow/integration.ts";
import type { Market } from "#legacy/domain/borrow/market.ts";
import {
  type BorrowNetwork,
  isBorrowNetwork,
} from "#legacy/domain/borrow/network.ts";
import { WalletScopeOwnerKey } from "#legacy/domain/wallet/wallet-scope.ts";
import { BorrowResourceSource } from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import { BorrowIntegrations } from "../borrow-integrations/borrow-integrations.ts";
import { BorrowReadError, borrowRead } from "../borrow-resource-error.ts";
import { WalletScopeOwnerArgs } from "../conventions.ts";

const IntegrationPosition = Schema.Struct({
  integration: Schema.toType(Integration),
  position: Schema.toType(BorrowAccountSnapshot),
});
type IntegrationPosition = typeof IntegrationPosition.Type;

/**
 * A Wallet Scope Owner's account in each Borrow integration on its network,
 * read again whenever its Borrow positions are invalidated. None on a
 * network without Borrow, or when Borrow is off.
 */
export class BorrowPositionData extends Query.Service<BorrowPositionData>()(
  "@stakekit/widget-next/queries/BorrowPositionData",
  {
    args: WalletScopeOwnerArgs,
    success: Schema.Array(IntegrationPosition),
    error: BorrowReadError,
    staleTime: "1 minute",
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
export const positionMarketsArgs = (network: BorrowNetwork) => ({
  network,
  scope: "all" as const,
});

/**
 * A Wallet Scope Owner's Borrow positions, from its `BorrowPositionData`
 * and its network's `BorrowMarkets` at `positionMarketsArgs`. A refetch that
 * fails keeps the positions shown.
 */
export const borrowPositionsOf = (
  positionData: AsyncResult.AsyncResult<
    ReadonlyArray<IntegrationPosition>,
    BorrowReadError
  >,
  markets: AsyncResult.AsyncResult<ReadonlyArray<Market>, BorrowReadError>
): AsyncResult.AsyncResult<BorrowPositions, BorrowReadError> =>
  AsyncResult.all({ positionData, markets }).pipe(
    AsyncResult.map(({ positionData: snapshots, markets: listed }) =>
      deriveBorrowPositions({
        integrationAccountSnapshots: snapshots.map(
          ({ integration, position }) => ({
            accountSnapshot: position,
            integration,
          })
        ),
        markets: listed,
      })
    )
  );
