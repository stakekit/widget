import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { EarnPositionsResponse } from "#legacy/domain/earn/responses.ts";
import { WalletScopeOwnerKey } from "#legacy/domain/wallet/wallet-scope.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import { ApiReadError, WalletScopeOwnerArgs } from "../conventions.ts";

/**
 * Every position of a Wallet Scope Owner (make its args with
 * `walletScopeOwnerArgs`), read again every minute while shown and whenever
 * the owner's positions are invalidated. Earn and Portfolio share the one
 * read; `#legacy/domain/portfolio/positions.ts` selects from it, and
 * `withRevealedBalances` shows the balances the user revealed.
 */
export class YieldPositions extends Query.Service<YieldPositions>()(
  "@stakekit/widget-next/queries/YieldPositions",
  {
    args: WalletScopeOwnerArgs,
    success: Schema.toType(EarnPositionsResponse),
    error: ApiReadError,
    staleTime: "1 minute",
    refetchInterval: "1 minute",
    reactivityKeys: (owner) =>
      resourceInvalidationKeys.yieldPositions(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ address, network }) =>
        source.getPositions({ queries: [{ address, network }] });
    })
  );
}
