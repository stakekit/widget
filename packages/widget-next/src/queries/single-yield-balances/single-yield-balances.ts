import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { EarnYieldBalancesResponse } from "../../domain/earn/responses.ts";
import { YieldId } from "../../domain/identity/identifiers.ts";
import { WalletScopeOwnerKey } from "../../domain/wallet/wallet-scope.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { ApiReadError, WalletScopeOwnerArgs } from "../conventions.ts";

/**
 * One Yield's balances of a Wallet Scope Owner (make its `owner` with
 * `walletScopeOwnerArgs`), read again whenever they are invalidated.
 */
export class SingleYieldBalances extends Query.Service<SingleYieldBalances>()(
  "@stakekit/widget-next/queries/SingleYieldBalances",
  {
    args: { owner: WalletScopeOwnerArgs, yieldId: YieldId },
    success: Schema.toType(EarnYieldBalancesResponse),
    error: ApiReadError,
    staleTime: "1 minute",
    reactivityKeys: ({ owner }) =>
      resourceInvalidationKeys.singleYieldBalances(
        new WalletScopeOwnerKey(owner)
      ),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ owner, yieldId }) =>
        source.getSingleYieldBalances({ address: owner.address, yieldId });
    })
  );
}
