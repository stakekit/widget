import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import type { Market } from "../../../src/domain/borrow/market.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { BorrowIntegrations } from "../../../src/queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../src/queries/borrow-markets/borrow-markets.ts";
import { BorrowPositionData } from "../../../src/queries/borrow-positions/borrow-positions.ts";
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
  makeBorrowAccountSnapshotDto,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowIntegrationDto,
  makeBorrowMarket,
  makeBorrowMarketDto,
  makeBorrowSupplyBalanceDto,
  borrowIntegrations,
} from "../../fixtures/borrow.ts";
import {
  advance,
  borrowResourceSourceLayer,
  flush,
  queryTestLayer,
  unreachable,
} from "../../support/queries.ts";
import {
  borrowQueries,
  watchBorrowPositions,
} from "./watch-borrow-positions.ts";

type Source = BorrowResourceSourceTag["Service"];
type MarketsRequest = Parameters<Source["getMarkets"]>[0];

const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);
const scope = new WalletScopeKey({ address, network: "ethereum" });
const owner = walletScopeOwnerArgs(scope);

const provideBorrow = (source: Layer.Layer<BorrowResourceSource>) =>
  Effect.provide(queryTestLayer(borrowQueries.pipe(Layer.provide(source))));

const marketsPage = (
  request: MarketsRequest,
  items: ReadonlyArray<Market>
) => ({
  items: { items, rejected: [] },
  limit: 100,
  offset: request.offset,
  total: items.length,
});

const positionsOf = watchBorrowPositions(owner);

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
            getIntegrations: Effect.succeed(borrowIntegrations(integration)),
            getMarkets: (request) =>
              Effect.succeed(
                marketsPage(request, request.scope === "all" ? [market] : [])
              ),
            getPositionData: () => Effect.succeed(position),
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
      expect(yield* BorrowIntegrations.get({})).toEqual({
        items: [],
        rejected: [],
      });
      expect(
        yield* BorrowMarkets.get({ network: "ethereum", scope: "all" })
      ).toEqual({ items: [], rejected: [] });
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
      const getIntegrations = vi.fn(() =>
        Effect.succeed(borrowIntegrations(integration))
      );
      const getPositionData = vi.fn(() => Effect.succeed(position));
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
          integrationId: integration.id,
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
          items: { items, rejected: [] },
          limit: 100,
          offset,
          total: network === "base" ? 1 : 101,
        });
      });
      return Effect.gen(function* () {
        const all = { network: "ethereum", scope: "all" } as const;
        expect((yield* BorrowMarkets.get(all)).items).toHaveLength(2);
        expect((yield* BorrowMarkets.get({ ...all })).items).toHaveLength(2);
        expect(
          yield* BorrowMarkets.get({ network: "base", scope: "all" })
        ).toEqual({ items: [baseMarket], rejected: [] });
        expect(getMarkets.mock.calls.map(([request]) => request)).toEqual([
          { limit: 100, network: "ethereum", offset: 0, scope: "all" },
          { limit: 100, network: "ethereum", offset: 100, scope: "all" },
          { limit: 100, network: "base", offset: 0, scope: "all" },
        ]);
      }).pipe(provideBorrow(borrowResourceSourceLayer({ getMarkets })));
    }
  );

  it.effect(
    "reads the account and its markets every minute while shown, not while hidden",
    () => {
      const integration = makeBorrowIntegration();
      const market = makeBorrowMarket();
      const position = makeBorrowAccountSnapshot();
      const getMarkets = vi.fn((request: MarketsRequest) =>
        Effect.succeed(marketsPage(request, [market]))
      );
      const getPositionData = vi.fn(() => Effect.succeed(position));
      const reads = () => [
        getPositionData.mock.calls.length,
        getMarkets.mock.calls.length,
      ];
      return Effect.gen(function* () {
        yield* positionsOf;
        expect(reads()).toEqual([1, 1]);

        yield* advance("1 minute");
        expect(reads()).toEqual([2, 2]);

        yield* TestQuery.setVisible(false);
        yield* advance("3 minutes");
        expect(reads()).toEqual([2, 2]);
      }).pipe(
        provideBorrow(
          borrowResourceSourceLayer({
            getIntegrations: Effect.succeed(borrowIntegrations(integration)),
            getMarkets,
            getPositionData,
          })
        )
      );
    }
  );

  it.effect(
    "fails with the request's error, and keeps the last positions when their markets fail",
    () => {
      const integration = makeBorrowIntegration();
      const market = makeBorrowMarket();
      const requestError = unreachable("borrow-markets");
      let offline = false;
      return Effect.gen(function* () {
        const positions = yield* positionsOf;
        expect(AsyncResult.getOrThrow(positions()).items).toHaveLength(1);

        offline = true;
        yield* advance("1 minute");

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
            getIntegrations: Effect.succeed(borrowIntegrations(integration)),
            getMarkets: (request) =>
              offline
                ? Effect.fail(requestError)
                : Effect.succeed(marketsPage(request, [market])),
            getPositionData: () => Effect.succeed(makeBorrowAccountSnapshot()),
          })
        )
      );
    }
  );
});

describe("Borrow positions of several integrations", () => {
  const aave = makeBorrowMarketDto();
  const morpho = makeBorrowMarketDto({
    id: "morpho-blue-ethereum-weth-usdc",
    integrationId: "morpho-blue",
    type: "isolated",
  });
  const morphoAccount = makeBorrowAccountSnapshotDto({
    debtBalances: [makeBorrowDebtBalanceDto({ marketId: morpho.id })],
    integrationId: "morpho-blue",
  });
  const request = HttpClientRequest.get("https://borrow.test/v1/positions");
  const noAnswer = new HttpClientError.HttpClientError({
    reason: new HttpClientError.TransportError({ request }),
  });

  /** The Borrow API with Aave up; the test answers for the rest. */
  const api = (answers: {
    morpho: () => Effect.Effect<unknown, HttpClientError.HttpClientError>;
    integrations?: () => Effect.Effect<
      unknown,
      HttpClientError.HttpClientError
    >;
  }) =>
    provideBorrow(
      Layer.succeed(
        BorrowResourceSource,
        makeBorrowResourceSource(
          {
            IntegrationsControllerGetIntegrationsV1: () =>
              answers.integrations?.() ??
              Effect.succeed([
                makeBorrowIntegrationDto(),
                makeBorrowIntegrationDto({
                  id: "morpho-blue",
                  name: "Morpho Blue",
                }),
              ]),
            MarketsControllerGetMarketsV1: () =>
              Effect.succeed({
                items: [aave, morpho],
                limit: 100,
                offset: 0,
                total: 2,
              }),
            PositionsControllerGetPositionsV1: ({
              params,
            }: {
              readonly params: { readonly integrationId: string };
            }) =>
              params.integrationId === "morpho-blue"
                ? answers.morpho()
                : Effect.succeed(makeBorrowAccountSnapshotDto()),
          } as never,
          true
        )
      )
    );

  const readAgain = Reactivity.invalidate(
    resourceInvalidationKeys.borrowPositions(scope)
  ).pipe(Effect.andThen(flush));

  const summaryOf = (positions: Effect.Success<typeof positionsOf>) => {
    const { items, riskFor, unchecked } = AsyncResult.getOrThrow(positions());
    return {
      positions: items.map(({ id, upToDate }) => [id, upToDate]),
      unchecked: unchecked.map(({ name, kept }) => [name, kept]),
      morphoRisk: riskFor(makeBorrowMarket(morpho)) !== null,
    };
  };

  it.effect(
    "keeps the positions that loaded when an integration fails, until it answers",
    () => {
      let up = false;
      return Effect.gen(function* () {
        const positions = yield* positionsOf;
        expect(summaryOf(positions)).toEqual({
          positions: [[aave.id, true]],
          unchecked: [["Morpho Blue", false]],
          // Unknown, not a wallet without debt there.
          morphoRisk: false,
        });

        up = true;
        yield* readAgain;
        expect(summaryOf(positions)).toEqual({
          positions: [
            [aave.id, true],
            [morpho.id, true],
          ],
          unchecked: [],
          morphoRisk: true,
        });
      }).pipe(
        api({
          morpho: () =>
            up ? Effect.succeed(morphoAccount) : Effect.fail(noAnswer),
        })
      );
    }
  );

  it.effect(
    "keeps an integration's account as last read while it fails",
    () => {
      let up = true;
      return Effect.gen(function* () {
        const positions = yield* positionsOf;

        up = false;
        yield* readAgain;
        expect(summaryOf(positions)).toEqual({
          positions: [
            [aave.id, true],
            [morpho.id, false],
          ],
          unchecked: [["Morpho Blue", true]],
          morphoRisk: true,
        });
      }).pipe(
        api({
          morpho: () =>
            up ? Effect.succeed(morphoAccount) : Effect.fail(noAnswer),
        })
      );
    }
  );

  it.effect(
    "keeps every account as last read once the integrations can't be listed",
    () => {
      let offline = false;
      const integrations = [
        makeBorrowIntegrationDto(),
        makeBorrowIntegrationDto({ id: "morpho-blue", name: "Morpho Blue" }),
      ];
      return Effect.gen(function* () {
        const positions = yield* positionsOf;

        offline = true;
        // Past the integrations' own minute, so they are listed again.
        yield* advance("2 minutes");
        expect(summaryOf(positions)).toEqual({
          positions: [
            [aave.id, false],
            [morpho.id, false],
          ],
          unchecked: [
            ["Aave V3", true],
            ["Morpho Blue", true],
          ],
          morphoRisk: true,
        });
      }).pipe(
        api({
          integrations: () =>
            offline ? Effect.fail(noAnswer) : Effect.succeed(integrations),
          morpho: () => Effect.succeed(morphoAccount),
        })
      );
    }
  );

  it.effect(
    "keeps a loan whose account becomes unreadable, with its risk",
    () => {
      let readable = true;
      const atRisk = {
        ...morphoAccount,
        supplyBalances: [
          makeBorrowSupplyBalanceDto({
            marketId: morpho.id,
            positionState: {
              availableToBorrowUsd: "0",
              currentLtv: "0.81",
              healthFactor: "1.05",
              liquidationThreshold: "0.85",
            },
          }),
        ],
      };
      return Effect.gen(function* () {
        const positions = yield* positionsOf;
        const loan = () =>
          AsyncResult.getOrThrow(positions()).items.find(
            ({ id }) => id === morpho.id
          );
        expect(loan()).toBeDefined();

        readable = false;
        yield* readAgain;
        expect(loan()?.balances.debt?.balance.toFixed()).toBe("400");
        expect(loan()?.risk.current?.healthFactor?.toFixed()).toBe("1.05");
        expect(loan()?.upToDate).toBe(false);
      }).pipe(
        api({
          morpho: () =>
            Effect.succeed(
              readable ? atRisk : { ...atRisk, totalBorrowedUsd: "NaN" }
            ),
        })
      );
    }
  );

  it.effect("doesn't know an account it never could read", () =>
    Effect.gen(function* () {
      expect(summaryOf(yield* positionsOf)).toEqual({
        positions: [[aave.id, true]],
        unchecked: [["Morpho Blue", false]],
        morphoRisk: false,
      });
    }).pipe(
      api({
        morpho: () => Effect.succeed({ ...morphoAccount, address: "invalid" }),
      })
    )
  );

  const listedAave = makeBorrowIntegrationDto();
  const listedMorpho = makeBorrowIntegrationDto({
    id: "morpho-blue",
    name: "Morpho Blue",
  });

  it.effect.each([
    ["leaves the list", [listedAave]],
    ["is listed unreadably", [listedAave, { ...listedMorpho, name: 1 }]],
  ] as const)(
    "keeps the loan of an integration that %s, until it is back",
    ([, changed]) => {
      let listed: ReadonlyArray<unknown> = [listedAave, listedMorpho];
      return Effect.gen(function* () {
        const positions = yield* positionsOf;
        const readAll = [
          [aave.id, true],
          [morpho.id, true],
        ];
        expect(summaryOf(positions).positions).toEqual(readAll);

        listed = changed;
        yield* advance("2 minutes");
        // And again: it isn't forgotten after one read without it.
        yield* advance("2 minutes");
        expect(summaryOf(positions)).toEqual({
          positions: [
            [aave.id, true],
            [morpho.id, false],
          ],
          unchecked: [["Morpho Blue", true]],
          morphoRisk: true,
        });

        listed = [listedAave, listedMorpho];
        yield* advance("2 minutes");
        expect(summaryOf(positions)).toEqual({
          positions: readAll,
          unchecked: [],
          morphoRisk: true,
        });
      }).pipe(
        api({
          integrations: () => Effect.sync(() => listed),
          morpho: () => Effect.succeed(morphoAccount),
        })
      );
    }
  );

  it.effect(
    "counts an integration listed unreadably from the start as unchecked, and names it once it can",
    () => {
      let readable = false;
      let up = false;
      return Effect.gen(function* () {
        const positions = yield* positionsOf;
        expect(summaryOf(positions)).toEqual({
          positions: [[aave.id, true]],
          unchecked: [[null, false]],
          morphoRisk: false,
        });

        // Listed readably, its account still failing.
        readable = true;
        yield* advance("2 minutes");
        expect(summaryOf(positions).unchecked).toEqual([
          ["Morpho Blue", false],
        ]);

        up = true;
        yield* advance("2 minutes");
        expect(summaryOf(positions).unchecked).toEqual([]);
      }).pipe(
        api({
          integrations: () =>
            Effect.sync(() => [
              listedAave,
              readable ? listedMorpho : { ...listedMorpho, name: 1 },
            ]),
          morpho: () =>
            up ? Effect.succeed(morphoAccount) : Effect.fail(noAnswer),
        })
      );
    }
  );

  it.effect.each([
    ["forgets", "leaves the list", [listedAave], []],
    [
      "keeps",
      "is listed unreadably",
      [listedAave, { ...listedMorpho, name: 1 }],
      [["Morpho Blue", true]],
    ],
  ] as const)(
    "%s an integration the wallet holds nothing in when it %s",
    ([, , changed, unchecked]) => {
      let listed: ReadonlyArray<unknown> = [listedAave, listedMorpho];
      return Effect.gen(function* () {
        const positions = yield* positionsOf;
        expect(summaryOf(positions).morphoRisk).toBe(true);

        listed = changed;
        yield* advance("2 minutes");
        expect(summaryOf(positions).unchecked).toEqual(unchecked);
      }).pipe(
        api({
          integrations: () => Effect.sync(() => listed),
          morpho: () => Effect.succeed({ ...morphoAccount, debtBalances: [] }),
        })
      );
    }
  );

  it.effect.each([
    ["on another network", ["base"], []],
    ["on this network", ["base", "ethereum"], [[null, false]]],
    ["with networks partly unreadable", ["base", 1], [[null, false]]],
    ["with unreadable networks", "base", [[null, false]]],
    ["without its networks", undefined, [[null, false]]],
  ] as const)(
    "says whether an integration listed unreadably %s is unchecked here",
    ([, networks, unchecked]) =>
      Effect.gen(function* () {
        expect(summaryOf(yield* positionsOf).unchecked).toEqual(unchecked);
      }).pipe(
        api({
          integrations: () =>
            Effect.succeed([
              listedAave,
              { ...listedMorpho, name: 1, networks },
            ]),
          morpho: () => Effect.succeed(morphoAccount),
        })
      )
  );
});
