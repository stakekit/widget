import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { YieldCategory } from "../../domain/earn/contract.ts";
import {
  getApiYieldTypesForYieldCategory,
  getDisplayOnlyYieldTypes,
  withDisplayOnlyYields,
} from "../../domain/earn/yield.ts";
import { YieldId } from "../../domain/identity/identifiers.ts";
import { Network } from "../../domain/network/network.ts";
import { Token } from "../../domain/token/token.ts";
import { LegacyResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { identityMemo } from "../../shared/identity-memo.ts";
import { ApiReadError } from "../conventions.ts";

const EarnTokenOptions = Schema.Array(
  Schema.Struct({
    token: Schema.toType(Token),
    availableYields: Schema.Array(YieldId),
  })
);

type Options = typeof EarnTokenOptions.Type;

const CatalogArgs = Schema.Struct({
  network: Schema.NullOr(Network),
  category: Schema.NullOr(
    Schema.Literals([
      YieldCategory.RWA,
      YieldCategory.DeFi,
      YieldCategory.Stake,
    ])
  ),
});

const catalog = {
  args: CatalogArgs,
  success: EarnTokenOptions,
  staleTime: "5 minutes",
  reactivityKeys: () => resourceInvalidationKeys.yieldCatalog(),
} as const;

const catalogScope = ({ network, category }: typeof CatalogArgs.Type) => ({
  ...(network === null ? {} : { network }),
  ...(category === null
    ? {}
    : { yieldTypes: getApiYieldTypesForYieldCategory(category) }),
});

/** Tokens with yields open to deposits, independent of the supplemental read. */
export class EarnTokenCatalog extends Query.Service<EarnTokenCatalog>()(
  "@stakekit/widget/queries/EarnTokenCatalog",
  { ...catalog, error: ApiReadError }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* LegacyResourceSource;
      return (args) =>
        source.getTokenOptions({ enter: true, ...catalogScope(args) });
    })
  );
}

/** All offers in yield types that may include display-only yields. */
export class EarnTokenOffers extends Query.Service<EarnTokenOffers>()(
  "@stakekit/widget/queries/EarnTokenOffers",
  catalog
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* LegacyResourceSource;
      return (args) => {
        const scope = catalogScope(args);
        const yieldTypes = getDisplayOnlyYieldTypes(scope);
        if (yieldTypes.length === 0) return Effect.succeed([]);
        return source.getTokenOptions({ ...scope, yieldTypes }).pipe(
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
      };
    })
  );
}

const mergedOptions = identityMemo((enterable: Options, offered: Options) =>
  withDisplayOnlyYields(enterable, offered)
);

/** Never publish an empty catalog or settle a dependent choice prematurely. */
export const earnTokenCatalog = <E>(
  enterable: AsyncResult.AsyncResult<Options, E>,
  offered: AsyncResult.AsyncResult<Options>,
  needsOffers: boolean
): AsyncResult.AsyncResult<Options, E> => {
  if (
    AsyncResult.isInitial(offered) &&
    AsyncResult.isSuccess(enterable) &&
    (needsOffers || enterable.value.length === 0)
  ) {
    return AsyncResult.initial(true);
  }
  if (!AsyncResult.isSuccess(offered) || offered.value.length === 0)
    return enterable;
  return AsyncResult.map(enterable, (options) =>
    mergedOptions(options, offered.value)
  );
};
