import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { EarnProvider } from "../../../src/domain/earn/provider.ts";
import { ProviderId } from "../../../src/domain/identity/identifiers.ts";
import {
  YieldProviders,
  yieldProviderOf,
} from "../../../src/queries/yield-provider/yield-provider.ts";
import type { YieldResourceSource } from "../../../src/services/api/resource-sources.ts";
import { yieldApiProviderFixture } from "../../fixtures/index.ts";
import {
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const provideProviders = (
  listProviders: YieldResourceSource["Service"]["listProviders"]
) =>
  Effect.provide(
    queryTestLayer(
      YieldProviders.layer.pipe(
        Layer.provide(yieldResourceSourceLayer({ listProviders }))
      )
    )
  );

const providerList = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    yieldApiProviderFixture({ id: `provider-${index}` })
  );

const listProvidersFrom = (providers: ReadonlyArray<EarnProvider>) =>
  vi.fn((request: { readonly limit: number; readonly offset: number }) =>
    Effect.succeed({
      items: providers.slice(request.offset, request.offset + request.limit),
      limit: request.limit,
      offset: request.offset,
      total: providers.length,
    })
  );

const providerIdOf = (
  result: AsyncResult.AsyncResult<Option.Option<EarnProvider>, unknown>
) => Option.getOrThrow(AsyncResult.getOrThrow(result)).id;

describe("YieldProviders", () => {
  it.effect("looks every provider up in one provider list request", () => {
    const listProviders = listProvidersFrom(providerList(3));
    return Effect.gen(function* () {
      const providers = yield* watch(YieldProviders.changes({}));

      expect(
        providerIdOf(
          yieldProviderOf(providers.latest(), ProviderId.make("provider-0"))
        )
      ).toBe("provider-0");
      expect(
        providerIdOf(
          yieldProviderOf(providers.latest(), ProviderId.make("provider-2"))
        )
      ).toBe("provider-2");
      expect(listProviders.mock.calls).toEqual([[{ limit: 100, offset: 0 }]]);
    }).pipe(provideProviders(listProviders));
  });

  it.effect("reads every page of a list longer than one page", () => {
    const listProviders = listProvidersFrom(providerList(150));
    return Effect.gen(function* () {
      const providers = yield* YieldProviders.get({});

      expect(providers.get(ProviderId.make("provider-149"))?.id).toBe(
        "provider-149"
      );
      expect(listProviders.mock.calls).toEqual([
        [{ limit: 100, offset: 0 }],
        [{ limit: 100, offset: 100 }],
      ]);
    }).pipe(provideProviders(listProviders));
  });

  it.effect("resolves a provider the list lacks as absent", () =>
    Effect.gen(function* () {
      const providers = yield* watch(YieldProviders.changes({}));

      expect(
        AsyncResult.getOrThrow(
          yieldProviderOf(
            providers.latest(),
            ProviderId.make("unknown-provider")
          )
        )
      ).toEqual(Option.none());
    }).pipe(provideProviders(listProvidersFrom(providerList(1))))
  );

  it.effect("fails every lookup with the list's error when it fails", () => {
    const requestError = unreachable("yield-providers");
    return Effect.gen(function* () {
      const providers = yield* watch(YieldProviders.changes({}));
      const provider = yieldProviderOf(
        providers.latest(),
        ProviderId.make("provider-0")
      );

      expect(Option.getOrThrow(AsyncResult.error(provider))).toBe(requestError);
    }).pipe(provideProviders(() => Effect.fail(requestError)));
  });
});
