import { describe, expect, it, vi } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import { BorrowFeatureDisabled } from "../../../src/domain/borrow/availability.ts";
import { ActionId as BorrowActionId } from "../../../src/domain/borrow/ids.ts";
import {
  BorrowActionsPage,
  BorrowActivityAction as BorrowAction,
} from "../../../src/domain/borrow/responses.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  ActivityAction,
  ActivityCount,
  ActivityHistory,
  activityHistoryArgs,
  BorrowActivityAction,
} from "../../../src/queries/activity-history/activity-history.ts";
import { walletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import {
  type BorrowResourceSource,
  MissingBorrowApiConfig,
  type YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  yieldApiActionFixture,
  yieldApiYieldFixture,
} from "../../fixtures/index.ts";
import {
  borrowResourceSourceLayer,
  flush,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

type ListActivity = YieldResourceSource["Service"]["listActivity"];
type ListBorrowActions = BorrowResourceSource["Service"]["listActions"];

const scope = new WalletScopeKey({
  address: Schema.decodeSync(WalletAddress)(
    "0x0000000000000000000000000000000000000001"
  ),
  network: "ethereum",
});
const owner = walletScopeOwnerArgs(scope);
const yieldId = yieldApiYieldFixture().id;

const feed = (
  sources: {
    readonly includeBorrow?: boolean;
    readonly includeYield?: boolean;
  } = {}
) =>
  activityHistoryArgs({
    includeBorrow: sources.includeBorrow ?? true,
    includeYield: sources.includeYield ?? true,
    scope,
    statuses: ["SUCCESS", "FAILED", "SUCCESS"],
  });

const borrowNotConfigured: ListBorrowActions = () =>
  Effect.fail(
    new MissingBorrowApiConfig({
      message: "Borrow API URL must be configured before using Borrow.",
    })
  );

const provideActivity = (sources: {
  readonly listActivity?: ListActivity;
  readonly getActivityAction?: YieldResourceSource["Service"]["getActivityAction"];
  readonly listActions?: ListBorrowActions;
  readonly getAction?: BorrowResourceSource["Service"]["getAction"];
}) =>
  Effect.provide(
    queryTestLayer(
      Layer.mergeAll(
        ActivityAction.layer,
        ActivityCount.layer,
        ActivityHistory.layer,
        BorrowActivityAction.layer
      ).pipe(
        Layer.provide([
          yieldResourceSourceLayer({
            ...(sources.listActivity && { listActivity: sources.listActivity }),
            ...(sources.getActivityAction && {
              getActivityAction: sources.getActivityAction,
            }),
          }),
          borrowResourceSourceLayer({
            listActions: sources.listActions ?? borrowNotConfigured,
            ...(sources.getAction && { getAction: sources.getAction }),
          }),
        ])
      )
    )
  );

const borrowAction = ({
  createdAt,
  id,
  network = "ethereum",
}: {
  readonly createdAt: string;
  readonly id: string;
  readonly network?: string;
}) => ({
  action: "supply",
  address: scope.address,
  createdAt,
  currentStep: 1,
  hasNextStep: false,
  id,
  integrationId: "aave-borrow",
  rawArguments: { amount: "1", marketId: "market-1" },
  status: "SUCCESS",
  totalSteps: 1,
  transactions: [
    {
      address: scope.address,
      chainId: "1",
      id: `${id}-tx`,
      network,
      status: "CONFIRMED",
      type: "SUPPLY",
    },
  ],
});

const borrowPage = (page: {
  readonly items: ReadonlyArray<unknown>;
  readonly limit: number;
  readonly offset: number;
  readonly total: number;
}) => Schema.decodeSync(BorrowActionsPage)(page);

const yieldActionAt = (id: string, createdAt: string) =>
  yieldApiActionFixture({
    createdAt: DateTime.makeUnsafe(createdAt),
    id,
    yieldId,
  });

const emptyYieldPage: ListActivity = (request) =>
  Effect.succeed({
    items: [],
    limit: request.limit ?? 50,
    offset: request.offset ?? 0,
    total: 0,
  });

describe("ActivityHistory", () => {
  it.effect(
    "shares normalized args and loads one merged batch at a time",
    () => {
      const listActivity = vi.fn<ListActivity>((request) =>
        Effect.succeed({
          items: [
            yieldApiActionFixture({
              id: request.offset === 0 ? "action-a" : "action-b",
              yieldId,
            }),
          ],
          limit: 1,
          offset: request.offset ?? 0,
          total: 2,
        })
      );
      return Effect.gen(function* () {
        const equivalent = activityHistoryArgs({
          includeBorrow: true,
          includeYield: true,
          scope: new WalletScopeKey({
            additionalAddresses: { binanceBeaconAddress: "bnb-address" },
            address: scope.address,
            network: scope.network,
          }),
          statuses: ["FAILED", "SUCCESS"],
        });
        expect(equivalent).toEqual(feed());

        expect(yield* ActivityHistory.get(feed())).toMatchObject([
          {
            actions: [{ _tag: "yield", action: { id: "action-a" } }],
            total: 2,
          },
        ]);
        expect(
          (yield* TestQuery.entry(ActivityHistory, feed()))?.more?._tag
        ).toBe("Available");

        const loaded = yield* ActivityHistory.loadMore(equivalent);
        expect(loaded.hasMore).toBe(false);
        expect(loaded.pages).toMatchObject([
          { actions: [{ action: { id: "action-a" } }] },
          { actions: [{ action: { id: "action-b" } }] },
        ]);
        expect(
          listActivity.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 1]);
      }).pipe(provideActivity({ listActivity }));
    }
  );

  it.effect(
    "keeps the first batch after a later one fails, and reloads from the first page",
    () => {
      let failSecondPage = true;
      const listActivity = vi.fn<ListActivity>((request) =>
        (request.offset ?? 0) > 0 && failSecondPage
          ? Effect.fail(unreachable("activity-history"))
          : Effect.succeed({
              items: [yieldApiActionFixture({ id: "action-a", yieldId })],
              limit: 1,
              offset: request.offset ?? 0,
              total: 2,
            })
      );
      return Effect.gen(function* () {
        const history = yield* watch(ActivityHistory.changes(feed()));
        yield* ActivityHistory.loadMore(feed()).pipe(Effect.ignore);

        expect(AsyncResult.getOrThrow(history.latest())).toMatchObject([
          { actions: [{ action: { id: "action-a" } }], total: 2 },
        ]);
        expect(
          (yield* TestQuery.entry(ActivityHistory, feed()))?.more?._tag
        ).toBe("Failed");

        failSecondPage = false;
        yield* ActivityHistory.invalidate(feed());
        yield* flush;
        expect(
          listActivity.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 1, 0]);
        expect(
          (yield* TestQuery.entry(ActivityHistory, feed()))?.more?._tag
        ).toBe("Available");
      }).pipe(provideActivity({ listActivity }));
    }
  );

  it.effect("fails with the request's error and recovers on retry", () => {
    let offline = true;
    const requestError = unreachable("activity-history");
    return Effect.gen(function* () {
      const history = yield* watch(ActivityHistory.changes(feed()));
      expect(Option.getOrThrow(AsyncResult.error(history.latest()))).toBe(
        requestError
      );

      offline = false;
      yield* ActivityHistory.invalidate(feed());
      yield* flush;
      expect(AsyncResult.getOrThrow(history.latest())).toMatchObject([
        { actions: [], total: 0 },
      ]);
    }).pipe(
      provideActivity({
        listActivity: (request) =>
          offline ? Effect.fail(requestError) : emptyYieldPage(request),
      })
    );
  });

  it.effect("reads again when the owner's Activity is invalidated", () => {
    const listActivity = vi.fn<ListActivity>(emptyYieldPage);
    return Effect.gen(function* () {
      yield* watch(ActivityHistory.changes(feed()));

      yield* Reactivity.invalidate(resourceInvalidationKeys.activity(scope));
      yield* flush;

      expect(listActivity).toHaveBeenCalledTimes(2);
    }).pipe(provideActivity({ listActivity }));
  });

  it.effect(
    "merges Yield and Borrow actions by date while paging each source on its own",
    () => {
      const listActivity = vi.fn<ListActivity>((request) =>
        Effect.succeed(
          request.offset === 0
            ? {
                items: [yieldActionAt("yield-1", "2026-07-10T10:00:00.000Z")],
                limit: 1,
                offset: 0,
                total: 2,
              }
            : {
                items: [yieldActionAt("yield-2", "2026-07-10T08:00:00.000Z")],
                limit: 1,
                offset: 1,
                total: 2,
              }
        )
      );
      const listActions = vi.fn<ListBorrowActions>((request) =>
        Effect.succeed(
          request.offset === 0
            ? borrowPage({
                items: [
                  borrowAction({
                    createdAt: "2026-07-10T09:30:00.000Z",
                    id: "borrow-1",
                  }),
                  borrowAction({
                    createdAt: "2026-07-10T09:00:00.000Z",
                    id: "borrow-2",
                  }),
                ],
                limit: 2,
                offset: 0,
                total: 3,
              })
            : borrowPage({
                items: [
                  borrowAction({
                    createdAt: "2026-07-10T07:00:00.000Z",
                    id: "borrow-3",
                  }),
                ],
                limit: 2,
                offset: 2,
                total: 3,
              })
        )
      );
      return Effect.gen(function* () {
        yield* ActivityHistory.get(feed());
        yield* ActivityHistory.loadMore(feed());
        const loaded = yield* ActivityHistory.loadMore(feed());

        expect(loaded.hasMore).toBe(false);
        expect(loaded.pages).toMatchObject([
          {
            actions: [{ _tag: "yield", action: { id: "yield-1" } }],
            total: 5,
          },
          {
            actions: [
              {
                _tag: "borrow",
                action: { id: "borrow-1" },
                network: "ethereum",
              },
              {
                _tag: "borrow",
                action: { id: "borrow-2" },
                network: "ethereum",
              },
            ],
            total: 5,
          },
          {
            actions: [
              { _tag: "yield", action: { id: "yield-2" } },
              { _tag: "borrow", action: { id: "borrow-3" } },
            ],
            total: 5,
          },
        ]);
        expect(
          listActivity.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 1]);
        // Borrow pages are filtered by the API, so no count scan precedes them.
        expect(listActions.mock.calls.map(([request]) => request)).toEqual([
          expect.objectContaining({
            address: scope.address,
            limit: 50,
            network: "ethereum",
            offset: 0,
            statuses: ["FAILED", "SUCCESS"],
          }),
          expect.objectContaining({
            limit: 50,
            network: "ethereum",
            offset: 2,
          }),
        ]);
      }).pipe(provideActivity({ listActivity, listActions }));
    }
  );

  it.effect(
    "lists Borrow actions whose unread execution fields are malformed",
    () => {
      const action = borrowAction({
        createdAt: "2026-07-10T09:00:00.000Z",
        id: "borrow-1",
      });
      return Effect.gen(function* () {
        expect(yield* ActivityHistory.get(feed())).toMatchObject([
          {
            actions: [
              { _tag: "borrow", action: { id: "borrow-1", metadata: null } },
            ],
            total: 1,
          },
        ]);
      }).pipe(
        provideActivity({
          listActivity: emptyYieldPage,
          listActions: () =>
            Effect.succeed(
              borrowPage({
                items: [
                  {
                    ...action,
                    metadata: { currentLtv: "not-a-decimal" },
                    transactions: action.transactions.map((transaction) => ({
                      ...transaction,
                      chainId: "not-a-chain-id",
                      signablePayload: { gasLimit: "not-an-amount" },
                    })),
                  },
                ],
                limit: 50,
                offset: 0,
                total: 1,
              })
            ),
        })
      );
    }
  );

  const failingBorrow: ListBorrowActions = () =>
    Effect.fail(unreachable("borrow-actions"));

  it.effect.each([
    ["is not configured", borrowNotConfigured, false, 0],
    [
      "is disabled",
      (() =>
        Effect.fail(
          new BorrowFeatureDisabled({ message: "Borrow is disabled." })
        )) satisfies ListBorrowActions,
      false,
      0,
    ],
    ["fails", failingBorrow, true, null],
  ] as const)(
    "keeps the Yield feed when Borrow %s, and tells only a failure",
    ([, listActions, borrowUnavailable, borrow]) =>
      Effect.gen(function* () {
        const pages = yield* ActivityHistory.get(feed());
        expect(pages).toMatchObject([
          {
            actions: [{ _tag: "yield", action: { id: "yield-1" } }],
            borrowUnavailable,
            total: 1,
          },
        ]);
        expect(
          (yield* TestQuery.entry(ActivityHistory, feed()))?.more?._tag
        ).toBe("End");
        expect(yield* ActivityCount.get(feed())).toEqual({ yield: 1, borrow });
      }).pipe(
        provideActivity({
          listActivity: (request) =>
            Effect.succeed({
              items: [yieldActionAt("yield-1", "2026-07-10T10:00:00.000Z")],
              limit: request.limit ?? 50,
              offset: 0,
              total: 1,
            }),
          listActions,
        })
      )
  );

  it.effect.each([true, false])(
    "keeps the Borrow rows last read when a refresh of them fails (with Yield: %s)",
    (includeYield) => {
      let offline = false;
      const borrow = borrowAction({
        createdAt: "2026-07-10T09:00:00.000Z",
        id: "borrow-1",
      });
      const args = feed({ includeYield });
      return Effect.gen(function* () {
        const history = yield* watch(ActivityHistory.changes(args));
        const shown = [{ _tag: "borrow", action: { id: "borrow-1" } }];
        expect(AsyncResult.getOrThrow(history.latest())).toMatchObject([
          { actions: shown, borrowUnavailable: false, total: 1 },
        ]);

        offline = true;
        yield* ActivityHistory.invalidate(args);
        yield* flush;
        expect(AsyncResult.getOrThrow(history.latest())).toMatchObject([
          { actions: shown, borrowUnavailable: true, total: 1 },
        ]);
      }).pipe(
        provideActivity({
          listActivity: emptyYieldPage,
          listActions: (request) =>
            offline
              ? failingBorrow(request)
              : Effect.succeed(
                  borrowPage({
                    items: [borrow],
                    limit: 50,
                    offset: 0,
                    total: 1,
                  })
                ),
        })
      );
    }
  );

  it.effect("tells a Borrow failure on a later page", () =>
    Effect.gen(function* () {
      yield* ActivityHistory.get(feed());
      const loaded = yield* ActivityHistory.loadMore(feed());

      expect(loaded.hasMore).toBe(false);
      expect(loaded.pages).toMatchObject([
        {
          actions: [{ _tag: "borrow", action: { id: "borrow-1" } }],
          borrowUnavailable: false,
        },
        {
          actions: [{ _tag: "yield", action: { id: "yield-1" } }],
          borrowUnavailable: true,
        },
      ]);
    }).pipe(
      provideActivity({
        listActivity: (request) =>
          Effect.succeed({
            items: [yieldActionAt("yield-1", "2026-07-10T08:00:00.000Z")],
            limit: request.limit ?? 50,
            offset: 0,
            total: 1,
          }),
        listActions: (request) =>
          request.offset === 0
            ? Effect.succeed(
                borrowPage({
                  items: [
                    borrowAction({
                      createdAt: "2026-07-10T09:00:00.000Z",
                      id: "borrow-1",
                    }),
                  ],
                  limit: 1,
                  offset: 0,
                  total: 2,
                })
              )
            : failingBorrow(request),
      })
    )
  );

  it.effect("keeps category feeds Yield-only", () => {
    const listActions = vi.fn<ListBorrowActions>();
    const listActivity = vi.fn<ListActivity>(emptyYieldPage);
    const args = activityHistoryArgs({
      includeBorrow: false,
      includeYield: true,
      scope,
      statuses: ["SUCCESS"],
      yieldTypes: ["staking"],
    });
    return Effect.gen(function* () {
      expect(yield* ActivityHistory.get(args)).toMatchObject([
        { actions: [], total: 0 },
      ]);
      expect(yield* ActivityCount.get(args)).toEqual({
        yield: 0,
        borrow: 0,
      });
      expect(listActions).not.toHaveBeenCalled();
      expect(listActivity.mock.calls[0]?.[0]).toMatchObject({
        yieldTypes: ["staking"],
      });
    }).pipe(provideActivity({ listActivity, listActions }));
  });

  it.effect(
    "does not request Borrow actions for a wallet on a non-Borrow network",
    () => {
      const listActions = vi.fn<ListBorrowActions>();
      const args = activityHistoryArgs({
        includeBorrow: true,
        includeYield: true,
        scope: new WalletScopeKey({
          address: Schema.decodeSync(WalletAddress)("SoLanaWallet1111"),
          network: "solana",
        }),
        statuses: ["SUCCESS"],
      });
      return Effect.gen(function* () {
        expect(yield* ActivityHistory.get(args)).toMatchObject([
          { actions: [], total: 0 },
        ]);
        expect(yield* ActivityCount.get(args)).toEqual({
          yield: 0,
          borrow: 0,
        });
        expect(listActions).not.toHaveBeenCalled();
      }).pipe(provideActivity({ listActivity: emptyYieldPage, listActions }));
    }
  );

  it.effect("reads only Borrow actions for a Borrow-only feed", () => {
    const listActivity = vi.fn<ListActivity>();
    const args = feed({ includeYield: false });
    return Effect.gen(function* () {
      expect(yield* ActivityHistory.get(args)).toMatchObject([
        {
          actions: [{ _tag: "borrow", action: { id: "borrow-1" } }],
          total: 1,
        },
      ]);
      expect(yield* ActivityCount.get(args)).toEqual({ yield: 0, borrow: 1 });
      expect(listActivity).not.toHaveBeenCalled();
    }).pipe(
      provideActivity({
        listActivity,
        listActions: (request) =>
          Effect.succeed(
            borrowPage({
              items:
                request.limit === 1
                  ? []
                  : [
                      borrowAction({
                        createdAt: "2026-07-10T09:00:00.000Z",
                        id: "borrow-1",
                      }),
                    ],
              limit: request.limit,
              offset: 0,
              total: 1,
            })
          ),
      })
    );
  });
});

describe("ActivityCount", () => {
  it.effect(
    "keeps external cancellations in the opted-in history and tally only",
    () => {
      const canceled = yieldApiActionFixture({
        id: "external-cancellation",
        status: "CANCELED",
        yieldId,
      });
      const listActivity: ListActivity = (request) => {
        const items =
          request.statuses?.includes("CANCELED") === true ? [canceled] : [];
        return Effect.succeed({
          items,
          limit: request.limit ?? 1,
          offset: 0,
          total: items.length,
        });
      };
      return Effect.gen(function* () {
        const ordinary = feed({ includeBorrow: false });
        const optedIn = activityHistoryArgs({
          ...ordinary,
          scope,
          includeExternalCancellations: true,
        });
        expect(yield* ActivityCount.get(ordinary)).toEqual({
          yield: 0,
          borrow: 0,
        });
        expect(yield* ActivityCount.get(optedIn)).toEqual({
          yield: 1,
          borrow: 0,
        });
        expect(yield* ActivityHistory.get(optedIn)).toMatchObject([
          { actions: [{ action: canceled }] },
        ]);
        expect(yield* ActivityHistory.get(ordinary)).toMatchObject([
          { actions: [] },
        ]);
      }).pipe(provideActivity({ listActivity }));
    }
  );
  it.effect("loads a bounded count without collecting history", () => {
    const listActivity = vi.fn<ListActivity>((request) =>
      Effect.succeed({
        items: [yieldApiActionFixture({ id: "ignored", yieldId })],
        limit: request.limit ?? 1,
        offset: 0,
        total: 123,
      })
    );
    return Effect.gen(function* () {
      expect(yield* ActivityCount.get(feed())).toEqual({
        yield: 123,
        borrow: 0,
      });
      expect(listActivity).toHaveBeenCalledOnce();
      expect(listActivity.mock.calls[0]?.[0]).toMatchObject({
        limit: 1,
        offset: 0,
      });
    }).pipe(provideActivity({ listActivity }));
  });

  it.effect(
    "counts network-filtered Borrow actions alongside Yield actions",
    () => {
      const listActions = vi.fn<ListBorrowActions>(() =>
        Effect.succeed(borrowPage({ items: [], limit: 1, offset: 0, total: 2 }))
      );
      return Effect.gen(function* () {
        expect(yield* ActivityCount.get(feed())).toEqual({
          yield: 1,
          borrow: 2,
        });
        expect(listActions).toHaveBeenCalledOnce();
        expect(listActions.mock.calls[0]?.[0]).toMatchObject({
          limit: 1,
          network: "ethereum",
          offset: 0,
        });
      }).pipe(
        provideActivity({
          listActivity: () =>
            Effect.succeed({ items: [], limit: 1, offset: 0, total: 1 }),
          listActions,
        })
      );
    }
  );
});

describe("ActivityAction", () => {
  it.effect("loads an owned Activity action by id", () => {
    const action = yieldApiActionFixture({
      address: scope.address,
      id: "action-a",
      yieldId,
    });
    const getActivityAction = vi.fn(() => Effect.succeedSome(action));
    return Effect.gen(function* () {
      expect(
        yield* ActivityAction.get({ owner, actionId: action.id })
      ).toMatchObject({ id: "action-a" });
      expect(getActivityAction).toHaveBeenCalledWith(action.id);
    }).pipe(provideActivity({ getActivityAction }));
  });

  it.effect(
    "does not expose an Activity action owned by another wallet",
    () => {
      const action = yieldApiActionFixture({
        address: "0x0000000000000000000000000000000000000002",
        id: "action-a",
        yieldId,
      });
      return Effect.gen(function* () {
        expect(
          yield* ActivityAction.get({ owner, actionId: action.id })
        ).toBeNull();
      }).pipe(
        provideActivity({ getActivityAction: () => Effect.succeedSome(action) })
      );
    }
  );
});

describe("BorrowActivityAction", () => {
  const actionId = Schema.decodeSync(BorrowActionId)("borrow-1");
  const decodeAction = (overrides: Record<string, unknown> = {}) =>
    Schema.decodeUnknownSync(BorrowAction)({
      ...borrowAction({ createdAt: "2026-07-10T09:00:00.000Z", id: actionId }),
      ...overrides,
    });
  const readAction = (
    getAction: BorrowResourceSource["Service"]["getAction"]
  ) =>
    BorrowActivityAction.get({ owner, actionId }).pipe(
      provideActivity({ getAction })
    );

  it.effect("loads an owned Borrow action on the wallet's network", () =>
    Effect.gen(function* () {
      expect(
        yield* readAction(() => Effect.succeedSome(decodeAction()))
      ).toMatchObject({
        _tag: "borrow",
        action: { id: "borrow-1" },
        network: "ethereum",
      });
    })
  );

  it.effect("does not expose a Borrow action owned by another wallet", () =>
    Effect.gen(function* () {
      expect(
        yield* readAction(() =>
          Effect.succeedSome(
            decodeAction({
              address: "0x0000000000000000000000000000000000000002",
            })
          )
        )
      ).toBeNull();
    })
  );

  it.effect("treats disabled Borrow as no action", () =>
    Effect.gen(function* () {
      expect(
        yield* readAction(() =>
          Effect.fail(
            new BorrowFeatureDisabled({
              message: "Borrow is disabled by Widget configuration.",
            })
          )
        )
      ).toBeNull();
    })
  );
});
