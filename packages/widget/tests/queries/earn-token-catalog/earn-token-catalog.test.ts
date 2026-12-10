import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Reactivity } from "effect/reactivity";

import { YieldId } from "../../../src/domain/identity/identifiers.ts";
import { Token } from "../../../src/domain/token/token.ts";
import { EarnTokenCatalog } from "../../../src/queries/earn-token-catalog/earn-token-catalog.ts";
import type {
  ApiRequestError,
  EarnTokenCatalogRequest,
} from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import { yieldApiYieldFixture } from "../../fixtures/index.ts";
import {
  flush,
  legacyResourceSourceLayer,
  queryTestLayer,
  unreachable,
  watch,
} from "../../support/queries.ts";

const yieldModel = yieldApiYieldFixture();
const tokenOption = {
  availableYields: [yieldModel.id],
  token: yieldModel.token,
};

type TokenOptions = (
  request: EarnTokenCatalogRequest
) => Effect.Effect<ReadonlyArray<typeof tokenOption>, ApiRequestError>;

const provideCatalog = (getTokenOptions: TokenOptions) =>
  Effect.provide(
    queryTestLayer(
      EarnTokenCatalog.layer.pipe(
        Layer.provide(legacyResourceSourceLayer({ getTokenOptions }))
      )
    )
  );

describe("EarnTokenCatalog", () => {
  it.effect(
    "encapsulates enterability and category-to-yield-type filters",
    () => {
      const getTokenOptions = vi.fn<TokenOptions>(() =>
        Effect.succeed([tokenOption])
      );
      return Effect.gen(function* () {
        expect(
          yield* EarnTokenCatalog.get({
            category: "stake",
            network: "ethereum",
          })
        ).toEqual([tokenOption]);
        expect(getTokenOptions).toHaveBeenCalledWith({
          enter: true,
          network: "ethereum",
          yieldTypes: ["staking", "restaking", "liquid_staking"],
        });
      }).pipe(provideCatalog(getTokenOptions));
    }
  );

  it.effect(
    "adds the display-only yields closed to deposits that the project offers",
    () => {
      const usdc = Schema.decodeSync(Token)({
        ...yieldModel.token,
        address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        name: "USD Coin",
        symbol: "USDC",
      });
      const usdt = Schema.decodeSync(Token)({
        ...usdc,
        address: "0xdac17f958d2ee523a2206206994597c13d831ec7",
        symbol: "USDT",
      });
      const enterableUsdcYield = YieldId.make("ethereum-usdc-enterable-rwa");
      const displayOnlyYield = YieldId.make(
        "ethereum-usdc-midas-mglobal-vault"
      );
      const getTokenOptions = vi.fn<TokenOptions>();
      vi.when(getTokenOptions, { onUnmatched: "throw" })
        .calledWith({
          enter: true,
          network: "ethereum",
          yieldTypes: ["real_world_asset"],
        })
        .thenReturn(
          Effect.succeed([
            { availableYields: [enterableUsdcYield], token: usdc },
          ])
        )
        .calledWith({ network: "ethereum", yieldTypes: ["real_world_asset"] })
        .thenReturn(
          Effect.succeed([
            {
              availableYields: [
                enterableUsdcYield,
                displayOnlyYield,
                YieldId.make("ethereum-usdc-closed-rwa"),
              ],
              token: usdc,
            },
            {
              availableYields: [YieldId.make("ethereum-usdt-closed-rwa")],
              token: usdt,
            },
          ])
        );
      return Effect.gen(function* () {
        expect(
          yield* EarnTokenCatalog.get({ category: "rwa", network: "ethereum" })
        ).toEqual([
          {
            availableYields: [enterableUsdcYield, displayOnlyYield],
            token: usdc,
          },
        ]);
      }).pipe(provideCatalog(getTokenOptions));
    }
  );

  it.effect(
    "lists a token whose only offered yield is a display-only yield",
    () => {
      const usdg = Schema.decodeSync(Token)({
        ...yieldModel.token,
        address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
        name: "Global Dollar",
        network: "robinhood",
        symbol: "USDG",
      });
      const displayOnlyYield = YieldId.make("robinhood-usdg-midas-mglo-vault");
      return Effect.gen(function* () {
        expect(
          yield* EarnTokenCatalog.get({ category: null, network: null })
        ).toEqual([{ availableYields: [displayOnlyYield], token: usdg }]);
      }).pipe(
        provideCatalog((request) =>
          Effect.succeed(
            request.enter
              ? []
              : [{ availableYields: [displayOnlyYield], token: usdg }]
          )
        )
      );
    }
  );

  it.effect(
    "keeps enterable yields when the display-only request fails",
    () => {
      const getTokenOptions = vi.fn<TokenOptions>((request) =>
        request.enter
          ? Effect.succeed([tokenOption])
          : Effect.fail(unreachable("legacy-token-options"))
      );
      return Effect.gen(function* () {
        expect(
          yield* EarnTokenCatalog.get({ category: "rwa", network: "ethereum" })
        ).toEqual([tokenOption]);
        expect(getTokenOptions).toHaveBeenCalledWith({
          network: "ethereum",
          yieldTypes: ["real_world_asset"],
        });
      }).pipe(provideCatalog(getTokenOptions));
    }
  );

  it.effect(
    "reads the catalog again when the yield catalog is invalidated",
    () => {
      const getTokenOptions = vi.fn<TokenOptions>(() =>
        Effect.succeed([tokenOption])
      );
      return Effect.gen(function* () {
        yield* watch(
          EarnTokenCatalog.changes({ category: "stake", network: "ethereum" })
        );
        yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
        yield* flush;

        expect(getTokenOptions).toHaveBeenCalledTimes(2);
      }).pipe(provideCatalog(getTokenOptions));
    }
  );
});
