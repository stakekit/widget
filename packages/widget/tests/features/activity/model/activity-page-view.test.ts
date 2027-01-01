import { Cause, Option, Schema } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { describe, expect, it } from "vitest";

import { WalletScopeKey } from "../../../../src/domain/wallet/wallet-scope.ts";
import type { ActivityActionItem } from "../../../../src/features/activity/model/activity-action.ts";
import {
  needsNextOtherPage,
  projectActivityPageView,
  resolveActivityPageFilter,
  resolveActivityPageWalletStatus,
} from "../../../../src/features/activity/model/page-view.ts";
import {
  yieldApiActionFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

type ActivityPageProjectionInput = Parameters<
  typeof projectActivityPageView
>[0];
type ActivityActionsResult = ActivityPageProjectionInput["actionsResult"];
type ActivityFilterOptionsResult =
  ActivityPageProjectionInput["filterOptionsResult"];
type AsyncValue<Result> =
  Result extends AsyncResult.AsyncResult<infer Value, infer _Error>
    ? Value
    : never;
type ActivityActionsValue = AsyncValue<ActivityActionsResult>;
type ActivityFilterOptionsValue = AsyncValue<ActivityFilterOptionsResult>;

const walletScope = new WalletScopeKey({
  address: Schema.decodeSync(
    Schema.NonEmptyString.pipe(Schema.brand("WalletAddress"))
  )("0x0000000000000000000000000000000000000001"),
  network: "ethereum",
});

const makeActionItem = (id: string): ActivityActionItem => {
  const yieldModel = yieldApiYieldFixture();

  return {
    _tag: "yield",
    actionData: yieldApiActionFixture({ id, yieldId: yieldModel.id }),
    validatorsData: [],
    walletScope,
    yieldData: yieldModel,
  };
};

const makeUnavailableActionItem = (id: string): ActivityActionItem => ({
  _tag: "yield",
  actionData: yieldApiActionFixture({ id, type: "VOTE" }),
  validatorsData: [],
  walletScope,
  yieldData: null,
});

const makeActionsResult = ({
  actions = [],
  done = true,
  total = actions.length,
  waiting = false,
}: {
  readonly actions?: Array<ActivityActionItem>;
  readonly done?: boolean;
  readonly total?: number;
  readonly waiting?: boolean;
} = {}): ActivityActionsResult => {
  const value: ActivityActionsValue = {
    done,
    items: [
      {
        actions,
        borrowUnavailable: false,
        hasNextPage: !done,
        total,
      },
    ],
  };

  return AsyncResult.success(value, { waiting });
};

const filterOptions: ActivityFilterOptionsResult = AsyncResult.success([
  { count: 2, filter: "all" },
  { count: 2, filter: "defi" },
]);

const failedActionsResult = (): ActivityActionsResult =>
  AsyncResult.failure<ActivityActionsValue>(Cause.fail(undefined as never));

const failedFilterOptionsResult = (): ActivityFilterOptionsResult =>
  AsyncResult.failure<ActivityFilterOptionsValue>(
    Cause.fail(undefined as never)
  );

describe("Activity page projection", () => {
  it("makes connectivity authoritative over resource state", () => {
    const actionsFailure = failedActionsResult();
    const filtersFailure = failedFilterOptionsResult();

    expect(
      projectActivityPageView({
        actionsResult: actionsFailure,
        filterOptionsResult: filtersFailure,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connect-wallet",
      })
    ).toEqual({ status: "connect-wallet" });
    expect(
      projectActivityPageView({
        actionsResult: actionsFailure,
        filterOptionsResult: filtersFailure,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connecting",
      })
    ).toEqual({ status: "connecting" });
  });

  it("distinguishes initial, failed, and globally empty history", () => {
    const noFilters: ActivityFilterOptionsResult = AsyncResult.success([]);

    expect(
      projectActivityPageView({
        actionsResult: AsyncResult.initial(true),
        filterOptionsResult: noFilters,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toEqual({ status: "loading" });
    expect(
      projectActivityPageView({
        actionsResult: failedActionsResult(),
        filterOptionsResult: noFilters,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toEqual({ status: "failed" });
    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult(),
        filterOptionsResult: noFilters,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toEqual({ status: "empty" });
  });

  it("waits for filter options before declaring global activity empty", () => {
    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult(),
        filterOptionsResult: AsyncResult.initial(true),
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toEqual({ status: "loading" });
    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult(),
        filterOptionsResult: AsyncResult.success([], { waiting: true }),
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toEqual({ status: "loading" });
  });

  it("keeps empty activity ready when filter options fail", () => {
    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult(),
        filterOptionsResult: failedFilterOptionsResult(),
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [],
      filterOptions: [],
      status: "ready",
    });
  });

  it("keeps an empty waiting history in loading", () => {
    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult({ waiting: true }),
        filterOptionsResult: AsyncResult.success([]),
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toEqual({ status: "loading" });
  });

  it("keeps an empty filtered result ready for its controls", () => {
    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult(),
        filterOptionsResult: filterOptions,
        pendingActions: null,
        selectedFilter: "defi",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [],
      filterOptions: filterOptions.value,
      selectedFilter: "defi",
      status: "ready",
    });
  });

  it("flattens batches and projects counts and pagination", () => {
    const first = makeActionItem("first");
    const second = makeActionItem("second");
    const actionsValue: ActivityActionsValue = {
      done: false,
      items: [
        {
          actions: [first],
          borrowUnavailable: false,
          hasNextPage: true,
          total: 3,
        },
        {
          actions: [second],
          borrowUnavailable: false,
          hasNextPage: true,
          total: 3,
        },
      ],
    };
    const actionsResult: ActivityActionsResult =
      AsyncResult.success(actionsValue);

    expect(
      projectActivityPageView({
        actionsResult,
        filterOptionsResult: filterOptions,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [first, second],
      pagination: { status: "idle" },
      showingCount: 2,
      status: "ready",
      total: 3,
    });
  });

  it("projects loading and failed next pages without dropping stale actions", () => {
    const action = makeActionItem("retained");
    const previous = makeActionsResult({
      actions: [action],
      done: false,
      total: 2,
    });
    const failedNextPage = AsyncResult.failureWithPrevious(
      Cause.fail(undefined as never),
      { previous: Option.some(previous) }
    );

    expect(
      projectActivityPageView({
        actionsResult: AsyncResult.waiting(previous),
        filterOptionsResult: filterOptions,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [action],
      pagination: { status: "loading-more" },
      status: "ready",
    });
    expect(
      projectActivityPageView({
        actionsResult: failedNextPage,
        filterOptionsResult: filterOptions,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [action],
      pagination: { status: "load-more-failed" },
      status: "ready",
    });
  });

  it("preserves failed refresh identity with a completed previous page", () => {
    const action = makeActionItem("stale");
    const previous = makeActionsResult({
      actions: [action],
      done: true,
      total: 1,
    });
    const failedRefresh = AsyncResult.failureWithPrevious(
      Cause.fail(undefined as never),
      { previous: Option.some(previous) }
    );

    expect(
      projectActivityPageView({
        actionsResult: failedRefresh,
        filterOptionsResult: filterOptions,
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [action],
      pagination: { status: "complete" },
      status: "ready",
    });
  });

  it("degrades a failed filter-options resource without hiding activity", () => {
    const action = makeActionItem("visible");

    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult({ actions: [action] }),
        filterOptionsResult: failedFilterOptionsResult(),
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [action],
      filterOptions: [],
      status: "ready",
    });
  });

  it("keeps loaded filter options on screen after a failed refetch", () => {
    const action = makeActionItem("visible");

    expect(
      projectActivityPageView({
        actionsResult: makeActionsResult({ actions: [action] }),
        filterOptionsResult: AsyncResult.failureWithPrevious(
          Cause.fail(undefined as never),
          { previous: Option.some(filterOptions) }
        ),
        pendingActions: null,
        selectedFilter: "all",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [action],
      filterOptions: filterOptions.value,
      status: "ready",
    });
  });

  describe("the Other filter", () => {
    const otherOptions: ActivityFilterOptionsResult = AsyncResult.success([
      { count: 3, filter: "all" },
      { count: 1, filter: "stake" },
      { count: 2, filter: "other" },
    ]);
    const categorized = makeActionItem("categorized");
    const firstUncategorized = makeUnavailableActionItem("first-other");
    const secondUncategorized = makeUnavailableActionItem("second-other");

    it("shows the uncategorized actions of the All feed, loading its pages until it has them all", () => {
      const input = {
        actionsResult: makeActionsResult({
          actions: [categorized, firstUncategorized],
          done: false,
          total: 3,
        }),
        filterOptionsResult: otherOptions,
        selectedFilter: "other",
      } as const;

      expect(
        projectActivityPageView({
          ...input,
          pendingActions: null,
          walletStatus: "connected",
        })
      ).toMatchObject({
        actions: [firstUncategorized],
        pagination: { status: "loading-more" },
        showingCount: 1,
        status: "ready",
        total: 2,
      });
      expect(needsNextOtherPage(input)).toBe(true);
      // A page already loading is not asked for again.
      expect(
        needsNextOtherPage({
          ...input,
          actionsResult: AsyncResult.waiting(input.actionsResult),
        })
      ).toBe(false);
    });

    it("keeps loading past its count until the feed ends", () => {
      // A yield that failed to load reads as Other here though the API
      // counts it in a category, so older Other actions may still follow.
      const found = {
        actionsResult: makeActionsResult({
          actions: [categorized, firstUncategorized, secondUncategorized],
          done: false,
          total: 4,
        }),
        filterOptionsResult: otherOptions,
        selectedFilter: "other",
      } as const;
      const ended = {
        ...found,
        actionsResult: makeActionsResult({
          actions: [categorized, firstUncategorized],
          done: true,
        }),
      } as const;

      expect(
        projectActivityPageView({
          ...found,
          pendingActions: null,
          walletStatus: "connected",
        })
      ).toMatchObject({
        actions: [firstUncategorized, secondUncategorized],
        pagination: { status: "loading-more" },
        total: 2,
      });
      expect(needsNextOtherPage(found)).toBe(true);
      expect(
        projectActivityPageView({
          ...ended,
          pendingActions: null,
          walletStatus: "connected",
        })
      ).toMatchObject({
        actions: [firstUncategorized],
        pagination: { status: "complete" },
        total: 1,
      });
      expect(needsNextOtherPage(ended)).toBe(false);
    });

    it("keeps loading while none of the loaded pages holds one", () => {
      expect(
        projectActivityPageView({
          actionsResult: makeActionsResult({
            actions: [categorized],
            done: false,
            total: 3,
          }),
          filterOptionsResult: otherOptions,
          pendingActions: null,
          selectedFilter: "other",
          walletStatus: "connected",
        })
      ).toEqual({ status: "loading" });
    });

    it("offers a retry, not another load, when the next page fails", () => {
      const previous = makeActionsResult({
        actions: [firstUncategorized],
        done: false,
        total: 3,
      });
      const input = {
        actionsResult: AsyncResult.failureWithPrevious(
          Cause.fail(undefined as never),
          { previous: Option.some(previous) }
        ),
        filterOptionsResult: otherOptions,
        selectedFilter: "other",
      } as const;

      expect(
        projectActivityPageView({
          ...input,
          pendingActions: null,
          walletStatus: "connected",
        })
      ).toMatchObject({
        actions: [firstUncategorized],
        pagination: { status: "load-more-failed" },
      });
      expect(needsNextOtherPage(input)).toBe(false);
    });
  });
});

describe("Activity page inputs", () => {
  it("preserves a selection until settled options prove it unavailable", () => {
    expect(
      resolveActivityPageFilter({
        filterOptionsResult: AsyncResult.initial(true),
        selectedFilter: "defi",
      })
    ).toBe("defi");
    expect(
      resolveActivityPageFilter({
        filterOptionsResult: failedFilterOptionsResult(),
        selectedFilter: "defi",
      })
    ).toBe("defi");
    expect(
      resolveActivityPageFilter({
        filterOptionsResult: AsyncResult.success([{ count: 1, filter: "all" }]),
        selectedFilter: "defi",
      })
    ).toBe("all");
    expect(
      resolveActivityPageFilter({
        filterOptionsResult: filterOptions,
        selectedFilter: "defi",
      })
    ).toBe("defi");
    // Other falls back to All once the options no longer list it.
    expect(
      resolveActivityPageFilter({
        filterOptionsResult: filterOptions,
        selectedFilter: "other",
      })
    ).toBe("all");
  });

  it.each([
    { pendingCount: null, shown: "pending" },
    { pendingCount: 0, shown: "all" },
    { pendingCount: 1, shown: "pending" },
  ])(
    "shows $shown for Pending with $pendingCount pending, without the counts",
    ({ pendingCount, shown }) => {
      expect(
        resolveActivityPageFilter({
          filterOptionsResult: AsyncResult.initial(true),
          pendingCount,
          selectedFilter: "pending",
        })
      ).toBe(shown);
    }
  );

  it("distinguishes wallet bootstrap from a settled disconnect", () => {
    expect(
      resolveActivityPageWalletStatus({
        ready: false,
        connectionStatus: "disconnected",
      })
    ).toBe("connecting");
    expect(
      resolveActivityPageWalletStatus({
        ready: true,
        connectionStatus: "connecting",
      })
    ).toBe("connecting");
    expect(
      resolveActivityPageWalletStatus({
        ready: true,
        connectionStatus: "disconnected",
      })
    ).toBe("connect-wallet");
    expect(
      resolveActivityPageWalletStatus({
        ready: true,
        connectionStatus: "connected",
      })
    ).toBe("connected");
  });
});
