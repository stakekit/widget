import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";

import { YieldId } from "../../../src/domain/identity/identifiers.ts";
import { Token } from "../../../src/domain/token/token.ts";
import {
  EarnTokenCatalog,
  earnTokenCatalog,
  EarnTokenOffers,
} from "../../../src/queries/earn-token-catalog/earn-token-catalog.ts";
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
      Layer.merge(EarnTokenCatalog.layer, EarnTokenOffers.layer).pipe(
        Layer.provide(legacyResourceSourceLayer({ getTokenOptions }))
      )
    )
  );

const watchCatalog = Effect.fnUntraced(function* (
  args: typeof EarnTokenCatalog.args.Type
) {
  const tokens = yield* watch(EarnTokenCatalog.changes(args));
  const offers = yield* watch(EarnTokenOffers.changes(args));
  return () =>
    AsyncResult.getOrThrow(
      earnTokenCatalog(tokens.latest(), offers.latest(), false)
    );
});

describe("EarnTokenCatalog", () => {
  it.effect(
    "encapsulates enterability and category-to-yield-type filters",
    () => {
      const getTokenOptions = vi.fn<TokenOptions>(() =>
        Effect.succeed([tokenOption])
      );
      return Effect.gen(function* () {
        expect(
          (yield* watchCatalog({
            category: "stake",
            network: "ethereum",
          }))()
        ).toEqual([tokenOption]);
        expect(getTokenOptions).toHaveBeenCalledWith({
          enter: true,
          network: "ethereum",
          yieldTypes: ["staking", "restaking", "liquid_staking"],
        });
        expect(getTokenOptions).toHaveBeenCalledTimes(1);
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
        const latest = yield* watchCatalog({
          category: "rwa",
          network: "ethereum",
        });
        const options = latest();
        expect(latest()).toBe(options);
        expect(options).toEqual([
          {
            availableYields: [enterableUsdcYield, displayOnlyYield],
            token: usdc,
          },
        ]);
      }).pipe(provideCatalog(getTokenOptions));
    }
  );

  it.effect(
    "lists a display-only token through a failed refresh until a successful refresh removes it",
    () => {
      const usdg = Schema.decodeSync(Token)({
        ...yieldModel.token,
        address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
        name: "Global Dollar",
        network: "robinhood",
        symbol: "USDG",
      });
      const displayOnlyYield = YieldId.make("robinhood-usdg-midas-mglo-vault");
      const displayOnly = [
        { availableYields: [displayOnlyYield], token: usdg },
      ];
      const getTokenOptions = vi.fn<TokenOptions>((request) =>
        Effect.succeed(request.enter ? [] : displayOnly)
      );
      return Effect.gen(function* () {
        const latest = yield* watchCatalog({ category: null, network: null });
        expect(latest()).toEqual(displayOnly);

        getTokenOptions.mockImplementation((request) =>
          request.enter
            ? Effect.succeed([])
            : Effect.fail(unreachable("legacy-token-options"))
        );
        yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
        yield* flush;
        expect(latest()).toEqual(displayOnly);

        getTokenOptions.mockImplementation(() => Effect.succeed([]));
        yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
        yield* flush;
        expect(latest()).toEqual([]);
      }).pipe(provideCatalog(getTokenOptions));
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
        const latest = yield* watchCatalog({
          category: "rwa",
          network: "ethereum",
        });
        expect(latest()).toEqual([tokenOption]);
        expect(getTokenOptions).toHaveBeenCalledWith({
          network: "ethereum",
          yieldTypes: ["real_world_asset"],
        });
      }).pipe(provideCatalog(getTokenOptions));
    }
  );

  it("waits for offers before declaring an empty catalog or resolving a dependent selection", () => {
    const pending =
      AsyncResult.initial<ReadonlyArray<typeof tokenOption>>(true);
    const tokens = AsyncResult.success([tokenOption]);
    expect(earnTokenCatalog(tokens, pending, false)).toBe(tokens);
    expect(AsyncResult.isInitial(earnTokenCatalog(tokens, pending, true))).toBe(
      true
    );
    expect(
      AsyncResult.isInitial(
        earnTokenCatalog(AsyncResult.success([]), pending, false)
      )
    ).toBe(true);
  });

  it("settles empty and preferred choices after a first failure to read offers", () => {
    const failed = AsyncResult.fail(unreachable("legacy-token-options"));
    const empty = AsyncResult.success([]);
    const tokens = AsyncResult.success([tokenOption]);
    expect(earnTokenCatalog(empty, failed, false)).toBe(empty);
    expect(earnTokenCatalog(tokens, failed, true)).toBe(tokens);
  });

  it.effect(
    "reads the catalog again when the yield catalog is invalidated",
    () => {
      const getTokenOptions = vi.fn<TokenOptions>(() =>
        Effect.succeed([tokenOption])
      );
      return Effect.gen(function* () {
        const scope = { category: "rwa", network: "ethereum" } as const;
        yield* watchCatalog(scope);
        yield* watchCatalog(scope);
        expect(getTokenOptions).toHaveBeenCalledTimes(2);
        yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
        yield* flush;

        expect(getTokenOptions).toHaveBeenCalledTimes(4);
      }).pipe(provideCatalog(getTokenOptions));
    }
  );
});
