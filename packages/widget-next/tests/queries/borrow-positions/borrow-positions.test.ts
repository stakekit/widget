import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";

import type { Market } from "../../../src/domain/borrow/market.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { BorrowIntegrations } from "../../../src/queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../src/queries/borrow-markets/borrow-markets.ts";
import {
  BorrowPositionData,
  borrowPositionsOf,
  positionMarketsArgs,
} from "../../../src/queries/borrow-positions/borrow-positions.ts";
import { MissingBorrowApiConfig } from "../../../src/queries/borrow-resource-error.ts";
import { walletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import { makeBorrowResourceSource } from "../../../src/services/api/internal/borrow-resource-source.ts";
import {
  BorrowResourceSource,
  type BorrowResourceSource as BorrowResourceSourceTag,
} from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  borrowWalletAddress,
  makeBorrowAccountSnapshot,
  makeBorrowIntegration,
  makeBorrowMarket,
} from "../../fixtures/borrow.ts";
import {
  borrowResourceSourceLayer,
  flush,
  queryTestLayer,
  unreachable,
  watch,
} from "../../support/queries.ts";

type Source = BorrowResourceSourceTag["Service"];
type MarketsRequest = Parameters<Source["getMarkets"]>[0];

const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);
const scope = new WalletScopeKey({ address, network: "ethereum" });
const owner = walletScopeOwnerArgs(scope);

const borrowQueries = Layer.mergeAll(
  BorrowIntegrations.layer,
  BorrowMarkets.layer,
  BorrowPositionData.layer.pipe(Layer.provide(BorrowIntegrations.layer))
);

const provideBorrow = (source: Layer.Layer<BorrowResourceSource>) =>
  Effect.provide(queryTestLayer(borrowQueries.pipe(Layer.provide(source))));

const marketsPage = (
  request: MarketsRequest,
  items: ReadonlyArray<Market>
) => ({
  items: [...items],
  limit: 100,
  offset: request.offset,
  total: items.length,
});

/** A Wallet Scope's Borrow positions, as a component reads them. */
const positionsOf = Effect.gen(function* () {
  const positionData = yield* watch(BorrowPositionData.changes(owner));
  const markets = yield* watch(
    BorrowMarkets.changes(positionMarketsArgs("ethereum"))
  );
  return () => borrowPositionsOf(positionData.latest(), markets.latest());
});

describe("Borrow queries", () => {
  it.effect(
    "keeps positions in markets outside the enabled catalog visible",
    () => {
      const integration = makeBorrowIntegration();
      const market = makeBorrowMarket();
      const position = makeBorrowAccountSnapshot();
      return Effect.gen(function* () {
        const positions = yield* positionsOf;

        expect(AsyncResult.getOrThrow(positions()).items[0]?.id).toBe(
          market.id
        );
      }).pipe(
        provideBorrow(
          borrowResourceSourceLayer({
            getIntegrations: Effect.succeed([integration]),
            getMarkets: (request) =>
              Effect.succeed(
                marketsPage(request, request.scope === "all" ? [market] : [])
              ),
            getPositionData: () => Effect.succeed([{ integration, position }]),
          })
        )
      );
    }
  );

  it.effect("reads nothing from the Borrow API when Borrow is off", () => {
    const getIntegrations = vi.fn();
    const getMarkets = vi.fn();
    const getPositionData = vi.fn();
    const source = makeBorrowResourceSource(
      {
        IntegrationsControllerGetIntegrationsV1: getIntegrations,
        MarketsControllerGetMarketsV1: getMarkets,
        PositionsControllerGetPositionsV1: getPositionData,
      } as never,
      false
    );
    return Effect.gen(function* () {
      expect(yield* BorrowIntegrations.get({})).toEqual([]);
      expect(
        yield* BorrowMarkets.get({ network: "ethereum", scope: "all" })
      ).toEqual([]);
      expect(AsyncResult.getOrThrow((yield* positionsOf)()).items).toEqual([]);
      expect(getIntegrations).not.toHaveBeenCalled();
      expect(getMarkets).not.toHaveBeenCalled();
      expect(getPositionData).not.toHaveBeenCalled();
    }).pipe(provideBorrow(Layer.succeed(BorrowResourceSource, source)));
  });

  it.effect("fails Borrow reads while the Borrow API has no URL", () =>
    Effect.gen(function* () {
      const failure = yield* BorrowIntegrations.get({}).pipe(Effect.flip);
      expect(failure).toBeInstanceOf(MissingBorrowApiConfig);
    }).pipe(
      provideBorrow(
        Layer.succeed(
          BorrowResourceSource,
          makeBorrowResourceSource(null, true)
        )
      )
    )
  );

  it.effect(
    "shares one read per owner across additional addresses and reads no position data off Borrow networks",
    () => {
      const integration = makeBorrowIntegration();
      const position = makeBorrowAccountSnapshot();
      const getIntegrations = vi.fn(() => Effect.succeed([integration]));
      const getPositionData = vi.fn(() =>
        Effect.succeed([{ integration, position }])
      );
      return Effect.gen(function* () {
        yield* BorrowPositionData.get(owner);
        yield* BorrowPositionData.get(
          walletScopeOwnerArgs(
            new WalletScopeKey({
              additionalAddresses: { binanceBeaconAddress: "bnb-address" },
              address,
              network: "ethereum",
            })
          )
        );
        expect(
          yield* BorrowPositionData.get(
            walletScopeOwnerArgs(
              new WalletScopeKey({
                address: Schema.decodeSync(WalletAddress)("SoLanaWallet1111"),
                network: "solana",
              })
            )
          )
        ).toEqual([]);

        expect(getIntegrations).toHaveBeenCalledOnce();
        expect(getPositionData).toHaveBeenCalledExactlyOnceWith({
          address,
          integrations: [integration],
          network: "ethereum",
        });
      }).pipe(
        provideBorrow(
          borrowResourceSourceLayer({
            getIntegrations: Effect.suspend(getIntegrations),
            getPositionData,
          })
        )
      );
    }
  );

  it.effect(
    "loads complete market pages and keeps network identities separate",
    () => {
      const ethereumMarket = makeBorrowMarket();
      const baseMarket = makeBorrowMarket({
        id: "aave-v3-base-usdc",
        network: "base",
      });
      const getMarkets = vi.fn(({ network, offset }: MarketsRequest) => {
        const items =
          network === "base"
            ? [baseMarket]
            : [
                offset === 0
                  ? ethereumMarket
                  : makeBorrowMarket({ id: "aave-v3-ethereum-usdt" }),
              ];
        return Effect.succeed({
          items,
          limit: 100,
          offset,
          total: network === "base" ? 1 : 101,
        });
      });
      return Effect.gen(function* () {
        const all = { network: "ethereum", scope: "all" } as const;
        expect(yield* BorrowMarkets.get(all)).toHaveLength(2);
        expect(yield* BorrowMarkets.get({ ...all })).toHaveLength(2);
        expect(
          yield* BorrowMarkets.get({ network: "base", scope: "all" })
        ).toEqual([baseMarket]);
        expect(getMarkets.mock.calls.map(([request]) => request)).toEqual([
          { limit: 100, network: "ethereum", offset: 0, scope: "all" },
          { limit: 100, network: "ethereum", offset: 100, scope: "all" },
          { limit: 100, network: "base", offset: 0, scope: "all" },
        ]);
      }).pipe(provideBorrow(borrowResourceSourceLayer({ getMarkets })));
    }
  );

  it.effect(
    "fails with the request's error, and keeps the last positions when a refetch fails",
    () => {
      const integration = makeBorrowIntegration();
      const market = makeBorrowMarket();
      const position = makeBorrowAccountSnapshot();
      const requestError = unreachable("borrow-positions");
      let offline = false;
      return Effect.gen(function* () {
        const positions = yield* positionsOf;
        expect(AsyncResult.getOrThrow(positions()).items).toHaveLength(1);

        offline = true;
        yield* Reactivity.invalidate(
          resourceInvalidationKeys.borrowPositions(scope)
        );
        yield* flush;

        const refetched = positions();
        expect(Option.getOrThrow(AsyncResult.error(refetched))).toBe(
          requestError
        );
        expect(
          refetched.pipe(AsyncResult.value, Option.getOrThrow).items[0]?.id
        ).toBe(market.id);
      }).pipe(
        provideBorrow(
          borrowResourceSourceLayer({
            getIntegrations: Effect.succeed([integration]),
            getMarkets: (request) =>
              Effect.succeed(marketsPage(request, [market])),
            getPositionData: () =>
              offline
                ? Effect.fail(requestError)
                : Effect.succeed([{ integration, position }]),
          })
        )
      );
    }
  );
});
