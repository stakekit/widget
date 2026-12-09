import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { YieldCategory } from "#legacy/domain/earn/contract.ts";
import {
  getApiYieldTypesForYieldCategory,
  getDisplayOnlyYieldTypes,
  withDisplayOnlyYields,
} from "#legacy/domain/earn/yield.ts";
import { YieldId } from "#legacy/domain/identity/identifiers.ts";
import { Network } from "#legacy/domain/network/network.ts";
import { Token } from "#legacy/domain/token/token.ts";
import { LegacyResourceSource } from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import { ApiReadError } from "../conventions.ts";

const EarnTokenOption = Schema.Struct({
  token: Schema.toType(Token),
  availableYields: Schema.Array(YieldId),
});

/**
 * The tokens that earn on a network and in a Yield category (both optional),
 * each with the Yields open to deposits plus the display-only Yields the
 * project offers.
 */
export class EarnTokenCatalog extends Query.Service<EarnTokenCatalog>()(
  "@stakekit/widget-next/queries/EarnTokenCatalog",
  {
    args: {
      network: Schema.NullOr(Network),
      category: Schema.NullOr(
        Schema.Literals([
          YieldCategory.RWA,
          YieldCategory.DeFi,
          YieldCategory.Stake,
        ])
      ),
    },
    success: Schema.Array(EarnTokenOption),
    error: ApiReadError,
    staleTime: "5 minutes",
    reactivityKeys: () => resourceInvalidationKeys.yieldCatalog(),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* LegacyResourceSource;
      return ({ network, category }) => {
        const scope = {
          ...(network === null ? {} : { network }),
          ...(category === null
            ? {}
            : { yieldTypes: getApiYieldTypesForYieldCategory(category) }),
        };
        const displayOnlyYieldTypes = getDisplayOnlyYieldTypes(scope);
        // The display-only request is supplemental: its failure must not hide
        // the enterable yields, so it degrades to no display-only yields.
        const offered =
          displayOnlyYieldTypes.length === 0
            ? Effect.succeed([])
            : source
                .getTokenOptions({
                  ...scope,
                  yieldTypes: displayOnlyYieldTypes,
                })
                .pipe(
                  Effect.catch((cause) =>
                    Effect.logWarning("Display-only yields unavailable").pipe(
                      Effect.annotateLogs({
                        cause,
                        event: "earn_display_only_yields_degraded",
                      }),
                      Effect.as([])
                    )
                  )
                );
        return Effect.all(
          [source.getTokenOptions({ enter: true, ...scope }), offered],
          { concurrency: "unbounded" }
        ).pipe(
          Effect.map(([enterable, offeredTokens]) =>
            withDisplayOnlyYields(enterable, offeredTokens)
          )
        );
      };
    })
  );
}
