import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import type { Query } from "effect/ui";

import {
  ProviderId,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  enrichedYieldDirectory,
  YieldDirectory,
  yieldDirectoryArgs,
} from "../../../src/queries/yield-directory/yield-directory.ts";
import { YieldProviders } from "../../../src/queries/yield-provider/yield-provider.ts";
import type {
  YieldDirectoryRequest,
  YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  yieldApiProviderFixture,
  yieldApiYieldFixture,
} from "../../fixtures/index.ts";
import {
  advance,
  flush,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const makeYield = (id: string, type: "lending" | "staking" = "staking") => {
  const base = yieldApiYieldFixture({ id });
  return { ...base, mechanics: { ...base.mechanics, type } };
};

type YieldModel = ReturnType<typeof makeYield>;

const provideDirectory = (source: Partial<YieldResourceSource["Service"]>) =>
  Effect.provide(
    queryTestLayer(
      Layer.mergeAll(YieldDirectory.layer, YieldProviders.layer).pipe(
        Layer.provide(yieldResourceSourceLayer(source))
      )
    )
  );

const listing = (yields: ReadonlyArray<YieldModel>) =>
  vi.fn((request: YieldDirectoryRequest) =>
    Effect.succeed({
      items: yields.slice(request.offset, request.offset + request.limit),
      limit: request.limit,
      offset: request.offset,
      total: yields.length,
    })
  );

const providersPage = (ids: ReadonlyArray<string>) =>
  vi.fn((request: { readonly limit: number; readonly offset: number }) =>
    Effect.succeed({
      items: ids.map((id) =>
        yieldApiProviderFixture({ id, name: `Provider ${id}` })
      ),
      limit: request.limit,
      offset: request.offset,
      total: ids.length,
    })
  );

const watchEnriched = (args: Query.Args<typeof YieldDirectory>) =>
  Effect.gen(function* () {
    const directory = yield* watch(YieldDirectory.changes(args));
    const providers = yield* watch(YieldProviders.changes({}));
    return AsyncResult.getOrThrow(
      enrichedYieldDirectory(directory.latest(), providers.latest())
    );
  });

describe("YieldDirectory", () => {
  it.effect(
    "normalizes equivalent filters and chunks explicit Yield IDs",
    () => {
      const yields = Array.from({ length: 101 }, (_, index) =>
        makeYield(`yield-${index}`)
      );
      const yieldsById = new Map(yields.map((model) => [model.id, model]));
      const listYields = vi.fn((request: YieldDirectoryRequest) => {
        const requested = (request.yieldIds ?? []).flatMap((yieldId) => {
          const model = yieldsById.get(yieldId);
          return model ? [model] : [];
        });
        return Effect.succeed({
          items: requested.slice(
            request.offset,
            request.offset + request.limit
          ),
          limit: request.limit,
          offset: request.offset,
          total: requested.length,
        });
      });
      return Effect.gen(function* () {
        const first = yieldDirectoryArgs({
          network: "ethereum",
          types: ["staking", "staking"],
          yieldIds: yields.map(({ id }) => id),
        });
        const equivalent = yieldDirectoryArgs({
          network: "ethereum",
          types: ["staking"],
          yieldIds: [...yields.map(({ id }) => id), yields[0]!.id].reverse(),
        });

        expect((yield* YieldDirectory.get(first)).items).toHaveLength(101);
        expect((yield* YieldDirectory.get(equivalent)).items).toHaveLength(101);
        expect(listYields).toHaveBeenCalledTimes(6);
        expect(
          listYields.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 0, 0, 0, 0, 0]);
        expect(
          listYields.mock.calls.map(([request]) => request.yieldIds?.length)
        ).toEqual([20, 20, 20, 20, 20, 1]);
      }).pipe(provideDirectory({ listYields }));
    }
  );

  for (const count of [1, 20]) {
    it.effect(
      `sends ${count} known Yield IDs with the token and preserves API order`,
      () => {
        const yieldIds = Array.from({ length: count }, (_, index) =>
          YieldId.make(`yield-${index}`)
        ).sort();
        const missing = count === 1 ? [] : yieldIds.slice(0, 1);
        const items = yieldIds
          .slice(missing.length)
          .reverse()
          .map((id) => makeYield(id));
        const listYields = listing(items);

        return Effect.gen(function* () {
          const result = yield* YieldDirectory.get(
            yieldDirectoryArgs({ network: "ethereum", token: "ETH", yieldIds })
          );

          expect(listYields).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
              network: "ethereum",
              token: "ETH",
              yieldIds,
            })
          );
          expect(result.items.map(({ id }) => id)).toEqual(
            items.map(({ id }) => id)
          );
          expect(result.missingYieldIds).toEqual(missing);
        }).pipe(provideDirectory({ listYields }));
      }
    );
  }

  it.effect("keeps token pagination when no Yield IDs are known", () => {
    const yields = Array.from({ length: 101 }, (_, index) =>
      makeYield(`yield-${index}`)
    );
    const listYields = listing(yields);
    return Effect.gen(function* () {
      const result = yield* YieldDirectory.get(
        yieldDirectoryArgs({ network: "ethereum", token: "ETH" })
      );
      expect(result.items).toEqual(yields);
      expect(result.missingYieldIds).toEqual([]);
      expect(listYields.mock.calls.map(([request]) => request)).toEqual([
        { network: "ethereum", token: "ETH", offset: 0, limit: 100 },
        { network: "ethereum", token: "ETH", offset: 100, limit: 100 },
      ]);
    }).pipe(provideDirectory({ listYields }));
  });

  it.effect(
    "paginates by token without Yield IDs when more than 20 are known",
    () => {
      const yields = Array.from({ length: 150 }, (_, index) =>
        makeYield(`yield-${index}`)
      );
      const listYields = vi.fn((request: YieldDirectoryRequest) => {
        expect(request.yieldIds).toBeUndefined();
        expect(request.token).toBe("ETH");
        expect(request.network).toBe("ethereum");
        return listing(yields)(request);
      });
      const missingId = YieldId.make("yield-999");
      return Effect.gen(function* () {
        const result = yield* YieldDirectory.get(
          yieldDirectoryArgs({
            network: "ethereum",
            token: "ETH",
            yieldIds: [...yields.slice(-20).map(({ id }) => id), missingId],
          })
        );

        expect(result.items).toHaveLength(150);
        expect(result.missingYieldIds).toEqual([missingId]);
        expect(
          listYields.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 100]);
      }).pipe(provideDirectory({ listYields }));
    }
  );

  it.effect(
    "skips empty ID sets and distinguishes explicit directories",
    () => {
      const listYields = listing([]);
      const yieldA = makeYield("yield-a").id;
      return Effect.gen(function* () {
        yield* YieldDirectory.get(yieldDirectoryArgs({ yieldIds: [] }));
        yield* YieldDirectory.get(
          yieldDirectoryArgs({ yieldIds: [yieldA, yieldA] })
        );
        yield* YieldDirectory.get(yieldDirectoryArgs({ yieldIds: [yieldA] }));
        yield* YieldDirectory.get(
          yieldDirectoryArgs({ yieldIds: [makeYield("yield-b").id] })
        );

        expect(
          listYields.mock.calls.map(([request]) => request.yieldIds)
        ).toEqual([["yield-a"], ["yield-b"]]);
      }).pipe(provideDirectory({ listYields }));
    }
  );

  it.effect(
    "enriches Yields of several providers from one provider list request",
    () => {
      const yields = ["aave", "lido", "morpho"].map((providerId) => ({
        ...makeYield(`yield-${providerId}`),
        providerId: ProviderId.make(providerId),
      }));
      const listProviders = providersPage(["aave", "lido", "morpho"]);
      return Effect.gen(function* () {
        const enriched = yield* watchEnriched(
          yieldDirectoryArgs({ yieldIds: yields.map(({ id }) => id) })
        );

        expect(enriched.items.map((model) => model.provider?.name)).toEqual([
          "Provider aave",
          "Provider lido",
          "Provider morpho",
        ]);
        expect(enriched.missingProviderIds).toEqual([]);
        expect(enriched.providerFailure).toBeNull();
        expect(listProviders).toHaveBeenCalledOnce();
      }).pipe(provideDirectory({ listProviders, listYields: listing(yields) }));
    }
  );

  it.effect(
    "keeps Yields without a provider when the provider list fails",
    () => {
      const present = makeYield("yield-present");
      const missingId = makeYield("yield-missing").id;
      const requestError = unreachable("yield-providers");
      return Effect.gen(function* () {
        const result = yield* watchEnriched(
          yieldDirectoryArgs({ yieldIds: [present.id, missingId] })
        );

        expect(result.items).toHaveLength(1);
        expect(result.items[0]).not.toHaveProperty("provider");
        expect(result.missingYieldIds).toEqual([missingId]);
        expect(result.missingProviderIds).toEqual([]);
        expect(result.providerFailure).toBe(requestError);
      }).pipe(
        provideDirectory({
          listProviders: () => Effect.fail(requestError),
          listYields: listing([present]),
        })
      );
    }
  );

  it.effect("reports providers the provider list lacks as missing", () => {
    const present = makeYield("yield-present");
    return Effect.gen(function* () {
      const result = yield* watchEnriched(
        yieldDirectoryArgs({ yieldIds: [present.id] })
      );

      expect(result.items[0]).not.toHaveProperty("provider");
      expect(result.missingProviderIds).toEqual(["stakekit"]);
      expect(result.providerFailure).toBeNull();
    }).pipe(
      provideDirectory({
        listProviders: providersPage(["other"]),
        listYields: listing([present]),
      })
    );
  });

  it.effect(
    "asks again with backoff, then fails with the request's error and retries the exact directory",
    () => {
      let offline = true;
      const requestError = unreachable("yield-directory");
      const listYields = vi.fn((request: YieldDirectoryRequest) =>
        offline ? Effect.fail(requestError) : listing([])(request)
      );
      return Effect.gen(function* () {
        const args = yieldDirectoryArgs({
          network: "ethereum",
          yieldIds: [makeYield("yield-retry").id],
        });
        const directory = yield* watch(YieldDirectory.changes(args));

        // An unreachable API is asked again 1 s and then 2 s later.
        expect(AsyncResult.isInitial(directory.latest())).toBe(true);
        yield* advance("3 seconds");
        expect(listYields).toHaveBeenCalledTimes(3);
        expect(Option.getOrThrow(AsyncResult.error(directory.latest()))).toBe(
          requestError
        );

        offline = false;
        yield* YieldDirectory.invalidate(args);
        yield* flush;

        expect(AsyncResult.getOrThrow(directory.latest())).toEqual({
          items: [],
          missingYieldIds: ["yield-retry"],
        });
        expect(listYields).toHaveBeenCalledTimes(4);
      }).pipe(provideDirectory({ listYields }));
    }
  );

  it.effect(
    "reads the directory again when the yield catalog is invalidated",
    () => {
      const listYields = listing([makeYield("yield-a")]);
      return Effect.gen(function* () {
        yield* watch(
          YieldDirectory.changes(
            yieldDirectoryArgs({ yieldIds: [makeYield("yield-a").id] })
          )
        );
        yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
        yield* flush;

        expect(listYields).toHaveBeenCalledTimes(2);
      }).pipe(provideDirectory({ listYields }));
    }
  );
});
