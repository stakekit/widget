/**
 * What a finished Transaction Workflow's invalidation refreshes across
 * queries (`app/transaction-workflow-event-projection.ts` sends these keys):
 * its owner's Earn bases, Activity and Borrow positions, and nothing of
 * another owner's.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import BigNumber from "bignumber.js";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";

import { EarnPosition } from "../../src/domain/earn/balance.ts";
import {
  TokenBalancesResponse,
  type TokenBalanceScanCommand,
  type YieldBalancesCommand,
} from "../../src/domain/finance/models.ts";
import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import {
  WalletScopeKey,
  walletScopeOwnerKey,
} from "../../src/domain/wallet/wallet-scope.ts";
import {
  ActivityCount,
  ActivityHistory,
  activityHistoryArgs,
} from "../../src/queries/activity-history/activity-history.ts";
import { BorrowIntegrations } from "../../src/queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../src/queries/borrow-markets/borrow-markets.ts";
import {
  BorrowPositionData,
  borrowPositionsOf,
  positionMarketsArgs,
} from "../../src/queries/borrow-positions/borrow-positions.ts";
import { walletScopeOwnerArgs } from "../../src/queries/conventions.ts";
import { TokenBalances } from "../../src/queries/token-balances/token-balances.ts";
import { YieldPositions } from "../../src/queries/yield-positions/yield-positions.ts";
import type { YieldResourceSource } from "../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../src/services/resource-invalidation.ts";
import {
  makeBorrowAccountSnapshot,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
} from "../fixtures/borrow.ts";
import {
  yieldApiActionFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../fixtures/index.ts";
import {
  borrowResourceSourceLayer,
  flush,
  legacyResourceSourceLayer,
  queryTestLayer,
  watch,
  yieldResourceSourceLayer,
} from "../support/queries.ts";

type ListActivity = YieldResourceSource["Service"]["listActivity"];

const address = (suffix: string) =>
  Schema.decodeSync(WalletAddress)(`0x${suffix.padStart(40, "0")}`);

/** One wallet, as the scope a cached entry was read for and as it is now. */
const cachedScope = new WalletScopeKey({
  additionalAddresses: {
    lidoStakeAccounts: ["cached-lido-account"],
    stakeAccounts: ["cached-stake-account"],
  },
  address: address("ab"),
  network: "ethereum",
});
const currentScope = new WalletScopeKey({
  additionalAddresses: {
    lidoStakeAccounts: ["current-lido-account"],
    stakeAccounts: ["current-stake-account"],
  },
  address: cachedScope.address,
  network: cachedScope.network,
});
const otherWallet = new WalletScopeKey({
  address: address("2"),
  network: "ethereum",
});
const otherNetwork = new WalletScopeKey({
  address: cachedScope.address,
  network: "base",
});

const yieldDto = yieldApiYieldFixture();

/** The keys a finished Yield workflow invalidates for its Wallet Scope. */
const yieldWorkflowKeys = (scope: WalletScopeKey) => {
  const owner = walletScopeOwnerKey(scope);
  return [
    ...resourceInvalidationKeys.walletBalances(owner),
    ...resourceInvalidationKeys.yieldPositions(owner),
    ...resourceInvalidationKeys.singleYieldBalances(owner),
    ...resourceInvalidationKeys.activity(owner),
  ];
};

const invalidate = (keys: ReadonlyArray<unknown>) =>
  Effect.gen(function* () {
    const reactivity = yield* Reactivity.Reactivity;
    yield* reactivity.withBatch(reactivity.invalidate(keys));
    yield* flush;
  });

describe("Semantic invalidation", () => {
  it.effect(
    "refreshes the workflow owner's Earn bases, watched or idle, and no other owner's",
    () => {
      const versions = new Map([
        [cachedScope.address, "1"],
        [otherWallet.address, "2"],
      ]);
      const scanTokenBalances = vi.fn(
        ({ address: wallet }: TokenBalanceScanCommand) =>
          Effect.succeed(
            Schema.decodeSync(TokenBalancesResponse)([
              {
                amount: versions.get(wallet) ?? "0",
                availableYields: [yieldDto.id],
                token: yieldDto.token,
              },
            ])
          )
      );
      const position = (amount: string) =>
        Schema.decodeSync(EarnPosition)({
          balances: [
            yieldBalanceFixture({
              amount,
              amountUsd: amount,
              token: yieldDto.token,
              type: "active",
            }),
          ],
          outputTokenBalance: null,
          yieldId: yieldDto.id,
        });
      const getPositions = vi.fn((command: YieldBalancesCommand) =>
        Effect.succeed({
          items: [
            position(
              versions.get(
                Schema.decodeSync(WalletAddress)(
                  command.queries[0]?.address ?? ""
                )
              ) ?? "0"
            ),
          ],
        })
      );
      const calls = (
        mock: { readonly mock: { readonly calls: ReadonlyArray<unknown> } },
        wallet: WalletAddress
      ) =>
        mock.mock.calls.filter((call) => JSON.stringify(call).includes(wallet))
          .length;
      const amount = (
        result: AsyncResult.AsyncResult<
          ReadonlyArray<{ readonly amount: BigNumber }>,
          unknown
        >
      ) => AsyncResult.getOrThrow(result)[0]?.amount.toFixed();
      const positionAmount = (
        result: AsyncResult.AsyncResult<
          { readonly items: ReadonlyArray<EarnPosition> },
          unknown
        >
      ) =>
        AsyncResult.getOrThrow(result).items[0]?.balances[0]?.amount.toFixed();

      return Effect.gen(function* () {
        const balances = yield* watch(
          TokenBalances.changes(walletScopeOwnerArgs(currentScope))
        );
        const cachedPositions = yield* watch(
          YieldPositions.changes(walletScopeOwnerArgs(cachedScope))
        );
        const otherBalances = yield* watch(
          TokenBalances.changes(walletScopeOwnerArgs(otherWallet))
        );
        const otherPositions = yield* watch(
          YieldPositions.changes(walletScopeOwnerArgs(otherWallet))
        );
        expect(amount(balances.latest())).toBe("1");
        expect(positionAmount(cachedPositions.latest())).toBe("1");
        // The positions page closed: nothing watches them any more.
        yield* cachedPositions.stop;

        versions.set(cachedScope.address, "10");
        yield* invalidate(yieldWorkflowKeys(cachedScope));

        // One owner-keyed read serves both scopes of the wallet.
        expect(amount(balances.latest())).toBe("10");
        expect(calls(scanTokenBalances, cachedScope.address)).toBe(2);
        const reopened = yield* watch(
          YieldPositions.changes(walletScopeOwnerArgs(cachedScope))
        );
        expect(positionAmount(reopened.latest())).toBe("10");
        expect(calls(getPositions, cachedScope.address)).toBe(2);

        expect(amount(otherBalances.latest())).toBe("2");
        expect(positionAmount(otherPositions.latest())).toBe("2");
        expect(calls(scanTokenBalances, otherWallet.address)).toBe(1);
        expect(calls(getPositions, otherWallet.address)).toBe(1);
      }).pipe(
        Effect.provide(
          queryTestLayer(
            Layer.mergeAll(TokenBalances.layer, YieldPositions.layer).pipe(
              Layer.provide([
                legacyResourceSourceLayer({ scanTokenBalances }),
                yieldResourceSourceLayer({ getPositions }),
              ])
            )
          )
        )
      );
    }
  );

  it.effect(
    "reads the owner's Activity again from its first page, with its count, and no other owner's",
    () => {
      let version = 1;
      const listActivity = vi.fn<ListActivity>((request) => {
        if (request.limit === 1) {
          return Effect.succeed({
            items: [],
            limit: 1,
            offset: 0,
            total: version === 1 ? 2 : 1,
          });
        }
        const ids =
          version === 2
            ? ["updated-action"]
            : [request.offset === 0 ? "old-action-1" : "old-action-2"];
        return Effect.succeed({
          items: ids.map((id) =>
            yieldApiActionFixture({ id, yieldId: yieldDto.id })
          ),
          limit: version === 1 ? 1 : 50,
          offset: request.offset ?? 0,
          total: version === 1 ? 2 : 1,
        });
      });
      const feed = (scope: WalletScopeKey) =>
        activityHistoryArgs({
          includeBorrow: false,
          includeYield: true,
          scope,
          statuses: ["SUCCESS", "FAILED"],
        });
      const requestsOf = (scope: WalletScopeKey) =>
        listActivity.mock.calls.filter(
          ([request]) =>
            request.address === scope.address &&
            request.network === scope.network
        );
      const shownIds = (
        result: AsyncResult.AsyncResult<
          ReadonlyArray<{
            readonly actions: ReadonlyArray<{
              readonly action: { readonly id: string };
            }>;
          }>,
          unknown
        >
      ) =>
        AsyncResult.getOrThrow(result).flatMap(({ actions }) =>
          actions.map(({ action }) => action.id)
        );

      return Effect.gen(function* () {
        const history = yield* watch(
          ActivityHistory.changes(feed(cachedScope))
        );
        const count = yield* watch(ActivityCount.changes(feed(cachedScope)));
        const others = [otherWallet, otherNetwork];
        for (const scope of others) {
          yield* watch(ActivityHistory.changes(feed(scope)));
          yield* ActivityHistory.loadMore(feed(scope));
        }
        yield* ActivityHistory.loadMore(feed(cachedScope));
        yield* flush;
        expect(shownIds(history.latest())).toEqual([
          "old-action-1",
          "old-action-2",
        ]);
        expect(AsyncResult.getOrThrow(count.latest())).toBe(2);
        const otherRequests = others.map((scope) => requestsOf(scope).length);

        version = 2;
        yield* invalidate(
          resourceInvalidationKeys.activity(walletScopeOwnerKey(currentScope))
        );

        expect(shownIds(history.latest())).toEqual(["updated-action"]);
        expect(AsyncResult.getOrThrow(count.latest())).toBe(1);
        expect(others.map((scope) => requestsOf(scope).length)).toEqual(
          otherRequests
        );
      }).pipe(
        Effect.provide(
          queryTestLayer(
            Layer.mergeAll(ActivityHistory.layer, ActivityCount.layer).pipe(
              Layer.provide([
                yieldResourceSourceLayer({ listActivity }),
                borrowResourceSourceLayer({}),
              ])
            )
          )
        )
      );
    }
  );

  it.effect(
    "refreshes Borrow positions with their markets, keeping the integrations",
    () => {
      let updated = false;
      const integration = makeBorrowIntegration();
      const market = makeBorrowMarket();
      const getIntegrations = vi.fn(() => Effect.succeed([integration]));
      const getMarkets = vi.fn(() =>
        Effect.succeed({ items: [market], limit: 100, offset: 0, total: 1 })
      );
      const getPositionData = vi.fn(() =>
        Effect.succeed([
          {
            integration,
            position: makeBorrowAccountSnapshot({
              debtBalances: [
                makeBorrowDebtBalanceDto(
                  updated
                    ? {
                        balance: "100",
                        balanceRaw: "100000000",
                        balanceUsd: "100",
                      }
                    : {
                        pendingActions: [
                          {
                            args: {
                              marketId: market.id,
                              tokenAddress: market.loanToken.address,
                            },
                            label: "Repay",
                            type: "repay",
                          },
                        ],
                      }
                ),
              ],
            }),
          },
        ])
      );
      const scope = new WalletScopeKey({
        address: address("1"),
        network: "ethereum",
      });
      const owner = walletScopeOwnerKey(scope);

      return Effect.gen(function* () {
        const positionData = yield* watch(
          BorrowPositionData.changes(walletScopeOwnerArgs(scope))
        );
        const markets = yield* watch(
          BorrowMarkets.changes(positionMarketsArgs("ethereum"))
        );
        const debt = () =>
          AsyncResult.getOrThrow(
            borrowPositionsOf(positionData.latest(), markets.latest())
          ).items[0];
        expect(debt()?.balances.debt?.balance).toEqual(new BigNumber(400));
        expect(debt()?.actions.debt).toHaveLength(1);

        updated = true;
        // As a finished Borrow workflow does.
        yield* invalidate([
          ...resourceInvalidationKeys.walletBalances(owner),
          ...resourceInvalidationKeys.borrowPositions(owner),
          ...resourceInvalidationKeys.borrowMarkets("ethereum"),
        ]);

        expect(debt()?.balances.debt?.balance).toEqual(new BigNumber(100));
        expect(debt()?.actions.debt).toHaveLength(0);
        expect(getIntegrations).toHaveBeenCalledOnce();
        expect(getMarkets).toHaveBeenCalledTimes(2);
        expect(getPositionData).toHaveBeenCalledTimes(2);
      }).pipe(
        Effect.provide(
          queryTestLayer(
            Layer.mergeAll(
              BorrowIntegrations.layer,
              BorrowMarkets.layer,
              BorrowPositionData.layer.pipe(
                Layer.provide(BorrowIntegrations.layer)
              )
            ).pipe(
              Layer.provide(
                borrowResourceSourceLayer({
                  getIntegrations: Effect.suspend(getIntegrations),
                  getMarkets,
                  getPositionData,
                })
              )
            )
          )
        )
      );
    }
  );
});
