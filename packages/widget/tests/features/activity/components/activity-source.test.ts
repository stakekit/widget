import { describe, expect, it, vi } from "@effect/vitest";
import { Cause, Effect, Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { ActionId as BorrowActionId } from "../../../../src/domain/borrow/ids.ts";
import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { ValidatorAddress } from "../../../../src/domain/identity/identifiers.ts";
import {
  enrichedFeed,
  enrichmentQueries,
  type EnrichmentResults,
  filterOptionsOf,
  type ListedQueries,
} from "../../../../src/features/activity/components/activity-source.ts";
import type { ActivityHistoryEntry } from "../../../../src/features/activity/model/activity-action.ts";
import { feedArgs } from "../../../../src/features/activity/model/feed-args.ts";
import {
  ValidatorsAtAddresses,
  validatorsAtAddressesArgs,
} from "../../../../src/queries/validator-directory/validator-directory.ts";
import type { YieldResourceSource } from "../../../../src/services/api/resource-sources.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  yieldApiActionFixture,
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import {
  queryTestLayer,
  unreachable,
  yieldResourceSourceLayer,
} from "../../../support/queries.ts";
import { connectedWallet } from "../../../support/wallet.ts";

const scope = walletScopeFromState(connectedWallet())!;
const staking = yieldApiYieldFixture();
const other = yieldApiYieldFixture({ id: "other-yield" });

const entry = (id: string, yieldId = staking.id): ActivityHistoryEntry => ({
  _tag: "yield",
  action: yieldApiActionFixture({ id, yieldId }),
});

const pageOf = (
  actions: ReadonlyArray<ActivityHistoryEntry>,
  next: boolean
) => ({
  actions,
  total: 3,
  borrowUnavailable: false,
  next: next
    ? {
        yield: { buffered: [], nextOffset: 2, total: 3 },
        borrow: { buffered: [], nextOffset: null, total: 0 },
        borrowUnavailable: false,
      }
    : null,
});

/** The feed's pages, for a host that tracks no External Requests. */
const feed = (
  pages: ReadonlyArray<ReturnType<typeof pageOf>>,
  more: "End" | "Available" | "Failed" = "End"
): ListedQueries => ({
  external: AsyncResult.initial(),
  feed: AsyncResult.success({
    items: pages.flatMap(({ actions }) => actions),
    pages,
    more:
      more === "Failed"
        ? { _tag: "Failed", error: unreachable("activity") }
        : { _tag: more },
  }),
});

const known = (
  yields: ReadonlyArray<typeof staking>,
  overrides: Partial<EnrichmentResults> = {}
): EnrichmentResults => ({
  providers: AsyncResult.success(new Map()),
  yields: yields.map((yieldDto) => ({
    args: { yieldId: yieldDto.id },
    result: AsyncResult.success(yieldDto),
  })),
  validators: [],
  borrowMarkets: [],
  borrowIntegrations: AsyncResult.initial(),
  ...overrides,
});

const rowIds = (result: ReturnType<typeof enrichedFeed>) =>
  Option.getOrThrow(AsyncResult.value(result)).items.flatMap((batch) =>
    batch.actions.map((item) => item.actionData.id)
  );

describe("Activity feed rows", () => {
  it("shows a page once the facts its rows need are known, and never hides the pages shown", () => {
    const pages = [
      pageOf([entry("a1")], true),
      pageOf([entry("a2", other.id)], false),
    ];
    // The second page's yield is still loading.
    const loading = enrichedFeed(feed(pages), scope, {
      ...known([staking]),
      yields: [
        ...known([staking]).yields,
        { args: { yieldId: other.id }, result: AsyncResult.initial(true) },
      ],
    });
    expect(rowIds(loading)).toEqual(["a1"]);
    expect(loading.waiting).toBe(true);

    const loaded = enrichedFeed(feed(pages), scope, known([staking, other]));
    expect(rowIds(loaded)).toEqual(["a1", "a2"]);
    expect(Option.getOrThrow(AsyncResult.value(loaded)).done).toBe(true);
  });

  it("keeps a row whose yield failed to load, without the yield", () => {
    const result = enrichedFeed(feed([pageOf([entry("a1")], false)]), scope, {
      ...known([]),
      yields: [
        {
          args: { yieldId: staking.id },
          result: AsyncResult.failure(Cause.fail(unreachable("yield"))),
        },
      ],
    });
    const [batch] = Option.getOrThrow(AsyncResult.value(result)).items;
    expect(batch?.actions[0]).toMatchObject({ _tag: "yield", yieldData: null });
  });

  it("keeps the rows of a failed fact while it is read again", () => {
    const result = enrichedFeed(feed([pageOf([entry("a1")], false)]), scope, {
      ...known([]),
      yields: [
        {
          args: { yieldId: staking.id },
          result: AsyncResult.failure(Cause.fail(unreachable("yield")), {
            waiting: true,
          }),
        },
      ],
    });
    expect(rowIds(result)).toEqual(["a1"]);
  });

  it("lists an action once when the feed shifted between its pages", () => {
    const result = enrichedFeed(
      feed([
        pageOf([entry("a1"), entry("a2")], true),
        pageOf([entry("a2"), entry("a3")], false),
      ]),
      scope,
      known([staking])
    );
    expect(rowIds(result)).toEqual(["a1", "a2", "a3"]);
  });

  it("keeps an action's validator address when the directory lists none there", () => {
    const address = ValidatorAddress.make("0xvalidator");
    const staked: ActivityHistoryEntry = {
      _tag: "yield",
      action: yieldApiActionFixture({
        id: "a1",
        yieldId: staking.id,
        rawArguments: { validatorAddress: address },
      }),
    };
    const args = { addresses: [address], status: null, yieldId: staking.id };
    const pending = enrichedFeed(
      feed([pageOf([staked], false)]),
      scope,
      known([staking], {
        validators: [{ args, result: AsyncResult.initial(true) }],
      })
    );
    expect(AsyncResult.isInitial(pending)).toBe(true);

    const listed = enrichedFeed(
      feed([pageOf([staked], false)]),
      scope,
      known([staking], {
        validators: [
          {
            args,
            result: AsyncResult.success([
              Schema.decodeSync(EarnValidator)(
                yieldApiValidatorFixture({ address, name: "Named" })
              ),
            ]),
          },
        ],
      })
    );
    const [named] = Option.getOrThrow(AsyncResult.value(listed)).items;
    expect(named?.actions[0]).toMatchObject({
      validatorsData: [{ address, name: "Named" }],
    });

    const none = enrichedFeed(
      feed([pageOf([staked], false)]),
      scope,
      known([staking], {
        validators: [{ args, result: AsyncResult.success([]) }],
      })
    );
    const [bare] = Option.getOrThrow(AsyncResult.value(none)).items;
    expect(bare?.actions[0]).toMatchObject({ validatorsData: [{ address }] });
  });

  it("reads a failed load of more rows as a failed refresh over the rows shown", () => {
    const result = enrichedFeed(
      feed([pageOf([entry("a1")], true)], "Failed"),
      scope,
      known([staking])
    );
    expect(AsyncResult.isFailure(result)).toBe(true);
    expect(rowIds(result)).toEqual(["a1"]);
  });

  it("waits on a Borrow row until its network's markets and the integrations load", () => {
    const borrow: ActivityHistoryEntry = {
      _tag: "borrow",
      network: "ethereum",
      action: {
        ...yieldApiActionFixture(),
        id: BorrowActionId.make("b1"),
      } as never,
    };
    const result = enrichedFeed(
      feed([pageOf([borrow], false)]),
      scope,
      known([])
    );
    expect(AsyncResult.isInitial(result)).toBe(true);
  });
});

describe("Activity filter chips", () => {
  const counts = (all: number, values: ReadonlyArray<number>) => ({
    allCount: AsyncResult.success({ yield: all, borrow: 0 }),
    categoryCounts: (["stake", "defi", "rwa", "borrow"] as const).map(
      (filter, index) => ({
        args: feedArgs(scope, filter, false, false)!,
        result: AsyncResult.success({ yield: values[index] ?? 0, borrow: 0 }),
      })
    ),
  });

  it("lists All, each category with actions, and Other with what they leave", () => {
    expect(
      AsyncResult.getOrElse(
        filterOptionsOf(counts(5, [2, 1, 0, 0]), "all"),
        () => []
      )
    ).toEqual([
      { count: 5, filter: "all" },
      { count: 2, filter: "stake" },
      { count: 1, filter: "defi" },
      { count: 2, filter: "other" },
    ]);
  });

  it("neither lists nor counts Borrow when Borrow is off", () => {
    expect(feedArgs(scope, "borrow", false, false)).toMatchObject({
      includeBorrow: false,
      includeYield: false,
    });
    expect(
      AsyncResult.getOrElse(
        filterOptionsOf(counts(2, [2, 0, 0, 0]), "all"),
        () => []
      )
    ).toEqual([
      { count: 2, filter: "all" },
      { count: 2, filter: "stake" },
    ]);
  });

  it("keeps the last loaded chips when a count fails to refresh", () => {
    const loaded = counts(3, [2, 1, 0, 0]);
    const chips = Option.getOrThrow(
      AsyncResult.value(filterOptionsOf(loaded, "all"))
    );
    const failedRefresh = <A>(result: AsyncResult.Success<A, never>) =>
      AsyncResult.failure(Cause.fail(unreachable("count")), {
        previousSuccess: Option.some(result),
      });

    const category = filterOptionsOf(
      {
        ...loaded,
        categoryCounts: loaded.categoryCounts.map((count, index) =>
          index === 0
            ? { ...count, result: failedRefresh(count.result) }
            : count
        ),
      },
      "all"
    );
    expect(AsyncResult.isFailure(category)).toBe(true);
    expect(Option.getOrThrow(AsyncResult.value(category))).toEqual(chips);

    const all = filterOptionsOf(
      { ...loaded, allCount: failedRefresh(loaded.allCount) },
      "all"
    );
    expect(AsyncResult.isFailure(all)).toBe(true);
    expect(Option.getOrThrow(AsyncResult.value(all))).toEqual(chips);
  });

  it("infers no Other from a newer All count than a category's, except while Other is chosen", () => {
    const loaded = counts(3, [2, 0, 0, 0]);
    // A third staking action: All counted it, and the staking count failed.
    const stakeFailed = {
      ...loaded,
      categoryCounts: loaded.categoryCounts.map((count, index) =>
        index === 0
          ? {
              ...count,
              result: AsyncResult.failure(Cause.fail(unreachable("count")), {
                previousSuccess: Option.some(count.result),
              }),
            }
          : count
      ),
    };
    const chips = (selected: "stake" | "other") =>
      Option.getOrThrow(
        AsyncResult.value(filterOptionsOf(stakeFailed, selected))
      ).map(({ filter }) => filter);

    expect(chips("stake")).toEqual(["all", "stake"]);
    expect(chips("other")).toEqual(["all", "stake", "other"]);
  });

  it("waits for every category's count", () => {
    const partial = counts(2, [2]);
    expect(
      AsyncResult.isInitial(
        filterOptionsOf(
          {
            ...partial,
            categoryCounts: partial.categoryCounts.slice(0, 2),
          },
          "all"
        )
      )
    ).toBe(true);
  });
});

describe("Activity's validator lookups", () => {
  it.effect(
    "ask the directory once for a validator Review looks up as well",
    () => {
      const address = ValidatorAddress.make("0xvalidator");
      const staked: ActivityHistoryEntry = {
        _tag: "yield",
        action: yieldApiActionFixture({
          id: "a1",
          yieldId: staking.id,
          rawArguments: { validatorAddress: address },
        }),
      };
      const listValidators = vi.fn<ListValidators>((request) =>
        Effect.succeed({
          items: [],
          limit: request.limit,
          offset: request.offset,
          total: 0,
        })
      );
      const { validators } = enrichmentQueries(
        (entries: ReadonlyArray<ActivityHistoryEntry>) => entries
      );
      return Effect.gen(function* () {
        for (const args of validators.args([staked])) {
          yield* validators.queryMany.get(args);
        }
        // Review's batch of the same address, as its page reads it.
        for (const batch of validatorsAtAddressesArgs({
          addresses: [address],
          status: null,
          yieldId: staking.id,
        })) {
          yield* ValidatorsAtAddresses.get(batch);
        }
        expect(listValidators).toHaveBeenCalledOnce();
      }).pipe(
        Effect.provide(
          queryTestLayer(
            ValidatorsAtAddresses.layer.pipe(
              Layer.provide(yieldResourceSourceLayer({ listValidators }))
            )
          )
        )
      );
    }
  );
});

type ListValidators = YieldResourceSource["Service"]["listValidators"];
