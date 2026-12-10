import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { TokenBalance } from "../../domain/finance/models.ts";
import { WalletScopeOwnerKey } from "../../domain/wallet/wallet-scope.ts";
import { LegacyResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { ApiReadError, WalletScopeOwnerArgs } from "../conventions.ts";

/**
 * The tokens a wallet holds on its network, scanned again every minute while
 * shown and whenever its balances are invalidated.
 */
export class TokenBalances extends Query.Service<TokenBalances>()(
  "@stakekit/widget-next/queries/TokenBalances",
  {
    args: WalletScopeOwnerArgs,
    success: Schema.Array(Schema.toType(TokenBalance)),
    error: ApiReadError,
    staleTime: "1 minute",
    refetchInterval: "1 minute",
    reactivityKeys: (owner) =>
      resourceInvalidationKeys.walletBalances(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* LegacyResourceSource;
      return ({ address, network }) =>
        source.scanTokenBalances({ address, network });
    })
  );
}
