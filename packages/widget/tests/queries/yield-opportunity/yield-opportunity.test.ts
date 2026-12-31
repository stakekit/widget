import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { AsyncResult } from "effect/reactivity";

import { YieldId } from "../../../src/domain/identity/identifiers.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../src/queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../src/queries/yield-provider/yield-provider.ts";
import type { YieldResourceSource } from "../../../src/services/api/resource-sources.ts";
import {
  yieldApiProviderFixture,
  yieldApiYieldFixture,
} from "../../fixtures/index.ts";
import {
  advance,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const yieldModel = yieldApiYieldFixture();

const provideOpportunity = (source: Partial<YieldResourceSource["Service"]>) =>
  Effect.provide(
    queryTestLayer(
      Layer.mergeAll(YieldOpportunity.layer, YieldProviders.layer).pipe(
        Layer.provide(yieldResourceSourceLayer(source))
      )
    )
  );

const watchEnriched = Effect.gen(function* () {
  const opportunity = yield* watch(
    YieldOpportunity.changes({ yieldId: yieldModel.id })
  );
  const providers = yield* watch(YieldProviders.changes({}));
  return () =>
    enrichedYieldOpportunity(opportunity.latest(), providers.latest());
});

describe("YieldOpportunity", () => {
  it.effect("adds the Yield's provider from the provider list", () =>
    Effect.gen(function* () {
      const enriched = yield* watchEnriched;

      expect(AsyncResult.getOrThrow(enriched()).provider?.name).toBe(
        "Provider"
      );
    }).pipe(
      provideOpportunity({
        getOpportunity: () => Effect.succeed(yieldModel),
        listProviders: () =>
          Effect.succeed({
            items: [
              yieldApiProviderFixture({
                id: yieldModel.providerId,
                name: "Provider",
              }),
            ],
            limit: 100,
            offset: 0,
            total: 1,
          }),
      })
    )
  );

  it.effect("keeps the opportunity when the provider list fails", () =>
    Effect.gen(function* () {
      const enriched = yield* watchEnriched;

      const opportunity = AsyncResult.getOrThrow(enriched());
      expect(opportunity).toMatchObject({ id: yieldModel.id });
      expect(opportunity).not.toHaveProperty("provider");
    }).pipe(
      provideOpportunity({
        getOpportunity: () => Effect.succeed(yieldModel),
        listProviders: () => Effect.fail(unreachable("yield-providers")),
      })
    )
  );

  it.effect(
    "models a provider the list lacks without failing the opportunity",
    () =>
      Effect.gen(function* () {
        const enriched = yield* watchEnriched;

        expect(AsyncResult.getOrThrow(enriched())).not.toHaveProperty(
          "provider"
        );
      }).pipe(
        provideOpportunity({
          getOpportunity: () => Effect.succeed(yieldModel),
          listProviders: () =>
            Effect.succeed({
              items: [yieldApiProviderFixture({ id: "other" })],
              limit: 100,
              offset: 0,
              total: 1,
            }),
        })
      )
  );

  it.effect("waits for the provider list before showing the Yield", () =>
    Effect.gen(function* () {
      const enriched = yield* watchEnriched;

      expect(AsyncResult.isInitial(enriched())).toBe(true);
      expect(enriched().waiting).toBe(true);
    }).pipe(
      provideOpportunity({
        getOpportunity: () => Effect.succeed(yieldModel),
        listProviders: () => Effect.never,
      })
    )
  );

  it.effect("reads one Yield once while it is fresh for five minutes", () => {
    const getOpportunity = vi.fn(() => Effect.succeed(yieldModel));
    return Effect.gen(function* () {
      yield* YieldOpportunity.get({ yieldId: yieldModel.id });
      yield* advance("4 minutes");
      yield* YieldOpportunity.get({ yieldId: yieldModel.id });
      expect(getOpportunity).toHaveBeenCalledTimes(1);

      yield* advance("1 minute");
      yield* YieldOpportunity.get({ yieldId: yieldModel.id });
      expect(getOpportunity).toHaveBeenCalledTimes(2);
    }).pipe(provideOpportunity({ getOpportunity }));
  });

  it.effect(
    "reads five Yields at a time, one failing leaving the others alone",
    () => {
      const ids = Array.from({ length: 12 }, (_, index) =>
        YieldId.make(`yield-${index}`)
      );
      const failing = ids[0]!;
      let running = 0;
      let most = 0;
      const getOpportunity = vi.fn((yieldId: YieldId) =>
        Effect.gen(function* () {
          running += 1;
          most = Math.max(most, running);
          yield* Effect.sleep("1 second");
          running -= 1;
          return yieldId === failing
            ? yield* unreachable("yield-opportunity")
            : yieldApiYieldFixture({ id: yieldId });
        })
      );
      return Effect.gen(function* () {
        const reads = yield* Effect.forEach(ids, (yieldId) =>
          watch(YieldOpportunity.changes({ yieldId }))
        );
        const settled = () =>
          reads.map(({ latest }) => AsyncResult.isSuccess(latest()));
        yield* advance("1 second");
        yield* advance("1 second");
        yield* advance("1 second");
        expect(settled()).toEqual(ids.map((yieldId) => yieldId !== failing));
        expect(getOpportunity).toHaveBeenCalledTimes(12);
        expect(most).toBe(5);

        // What Retry does: every Yield again, still five at a time.
        yield* YieldOpportunity.invalidate();
        yield* advance("1 second");
        yield* advance("1 second");
        yield* advance("1 second");
        expect(getOpportunity).toHaveBeenCalledTimes(24);
        expect(most).toBe(5);
      }).pipe(provideOpportunity({ getOpportunity }));
    }
  );
});
