import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { EarnPosition } from "../../domain/earn/balance.ts";
import { YieldId } from "../../domain/identity/identifiers.ts";
import { WalletScopeOwnerKey } from "../../domain/wallet/wallet-scope.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { ApiReadError, WalletScopeOwnerArgs } from "../conventions.ts";

const WalletPositions = Schema.Struct({
  /** The positions read now. */
  items: Schema.Array(Schema.toType(EarnPosition)),
  /** Each Unchecked Yield's position as last read, for those read earlier. */
  kept: Schema.Array(Schema.toType(EarnPosition)),
  uncheckedYieldIds: Schema.Array(YieldId),
});

/**
 * Every position of a Wallet Scope Owner (make its args with
 * `walletScopeOwnerArgs`), read again every minute while shown and whenever
 * the owner's positions are invalidated. Earn and Portfolio share the one
 * read; `queries/earn-positions` combines it with the positions' Yields.
 *
 * An Unchecked Yield keeps the position last read this session in `kept`,
 * apart from `items`, so a reader that needs a current balance never takes
 * it for one. A read that succeeds without the position forgets it.
 */
export class YieldPositions extends Query.Service<YieldPositions>()(
  "@stakekit/widget/queries/YieldPositions",
  {
    args: WalletScopeOwnerArgs,
    success: WalletPositions,
    error: ApiReadError,
    // Read ahead: a function, so a failed prefetch is read again (conventions.ts).
    staleTime: () => "1 minute",
    refetchInterval: "1 minute",
    reactivityKeys: (owner) =>
      resourceInvalidationKeys.yieldPositions(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      // Per owner, for as long as the Widget Instance: the cache drops an
      // entry nothing watches after a few minutes.
      const lastRead = new Map<string, ReadonlyArray<EarnPosition>>();
      return ({ address, network }) =>
        source.getPositions({ queries: [{ address, network }] }).pipe(
          Effect.map(({ items, uncheckedYieldIds }) => {
            const owner = `${network}:${address}`;
            const unchecked = new Set(uncheckedYieldIds);
            const kept = (lastRead.get(owner) ?? []).filter(({ yieldId }) =>
              unchecked.has(yieldId)
            );
            lastRead.set(owner, [...items, ...kept]);
            return { items, kept, uncheckedYieldIds };
          })
        );
    })
  );
}
