import { Effect, Layer, Schema } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it, type Mock, vi } from "vitest";

import { ExternalRequest } from "../../../src/domain/earn/external-request";
import { ExternalRequestId } from "../../../src/domain/identity/identifiers";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope";
import type { ActivityFilterOption } from "../../../src/features/activity/model/filters";
import { externalRequestsAtom } from "../../../src/features/activity/state/external-requests";
import {
  activityPageViewAtom,
  loadMoreActivityAtom,
  retryActivityPageAtom,
  setActivityPageFilterAtom,
} from "../../../src/features/activity/state/page";
import {
  ActivityActionsKey,
  ActivityFilterOptionsKey,
  activityActionsPullAtom,
  activityFilterAtom,
  activityFilterOptionsAtom,
} from "../../../src/features/activity/state/page-resources";
import {
  walletConfigResultAtom,
  walletConnectionStateAtom,
  walletScopeAtom,
} from "../../../src/features/wallet/index";
import { appRuntime } from "../../../src/runtime/app-runtime";
import type { YieldResourceSource } from "../../../src/services/api/resource-sources";
import {
  confidentialYieldFixture,
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiYieldFixture,
} from "../../fixtures";
import { unconfiguredBorrowResourceSourceLayer } from "../../utils/services/borrow-resource-source";
import {
  emptyProviderList,
  yieldResourceSourceLayer,
} from "../../utils/services/resource-sources";
import { applicationRuntimeInitInitialValue } from "../../utils/widget-config";

const address = Schema.decodeSync(
  Schema.NonEmptyString.pipe(Schema.brand("WalletAddress"))
)("0x0000000000000000000000000000000000000001");
const walletScope = new WalletScopeKey({
  address,
  network: "ethereum",
});
const connectedWallet = {
  additionalAddresses: null,
  address,
  chain: {} as never,
  connector: {} as never,
  connectorChains: [],
  isLedgerLive: false,
  isLedgerLiveAccountPlaceholder: false,
  ledgerAccounts: [],
  network: "ethereum" as const,
  status: "connected" as const,
};
const filterOptionsAtom = activityFilterOptionsAtom(
  new ActivityFilterOptionsKey({
    borrowEnabled: false,
    scope: walletScope,
    tracksExternalRequests: false,
  })
);

type ListActivity = YieldResourceSource["Service"]["listActivity"];
const registryValues = (
  source: Partial<YieldResourceSource["Service"]>,
  filterOptions: ActivityFilterOption[] = []
) => [
  Atom.initialValue(
    appRuntime.layer,
    Layer.merge(
      yieldResourceSourceLayer({ listProviders: emptyProviderList, ...source }),
      unconfiguredBorrowResourceSourceLayer
    )
  ),
  Atom.initialValue(filterOptionsAtom, AsyncResult.success(filterOptions)),
  Atom.initialValue(walletConfigResultAtom, AsyncResult.success({} as never)),
  Atom.initialValue(walletConnectionStateAtom, connectedWallet),
  Atom.initialValue(walletScopeAtom, walletScope),
  applicationRuntimeInitInitialValue(),
];
const makeRegistry = (
  listActivity: ListActivity,
  filterOptions: ActivityFilterOption[] = [],
  opportunity = yieldApiYieldFixture()
) =>
  AtomRegistry.make({
    initialValues: registryValues(
      { getOpportunity: () => Effect.succeed(opportunity), listActivity },
      filterOptions
    ),
  });

describe("Activity page commands", () => {
  it("prefetches every non-empty category when Activity is observed", async () => {
    const listActivity = vi.fn<ListActivity>((request) =>
      Effect.succeed({
        items: [],
        limit: request.limit ?? 50,
        offset: request.offset ?? 0,
        total: 2,
      })
    );
    const registry = makeRegistry(listActivity, [
      { count: 2, filter: "all" },
      { count: 2, filter: "stake" },
    ]);
    const unmount = registry.mount(activityPageViewAtom);

    try {
      await vi.waitFor(() => {
        const historyRequests = listActivity.mock.calls
          .map(([request]) => request)
          .filter((request) => request.limit === 50);

        expect(
          historyRequests.some((request) => request.yieldTypes === undefined)
        ).toBe(true);
        expect(
          historyRequests.some((request) => request.yieldTypes !== undefined)
        ).toBe(true);
      });
    } finally {
      unmount();
      registry.dispose();
    }
  });

  it("lists a request the wallet holds even when its yield can't be read", async () => {
    const held = yieldApiActionFixture({
      id: "held",
      transactions: [
        yieldApiTransactionFixture({
          external: ExternalRequest.cases.Pending.make({
            id: ExternalRequestId.make("workspace:request-1"),
          }),
        }),
      ],
    });
    const registry = AtomRegistry.make({
      initialValues: [
        ...registryValues({
          getOpportunity: () => Effect.die(new Error("enrichment defect")),
          listActivity: (request) =>
            Effect.succeed({
              items: [],
              limit: request.limit ?? 50,
              offset: request.offset ?? 0,
              total: 0,
            }),
        }),
        Atom.initialValue(externalRequestsAtom, {
          actions: [held],
          progress: new Map(),
        }),
      ],
    });
    const unmount = registry.mount(activityPageViewAtom);
    registry.set(setActivityPageFilterAtom, "pending");

    await vi.waitFor(() =>
      expect(registry.get(activityPageViewAtom)).toMatchObject({
        actions: [{ actionData: { id: "held" }, yieldData: null }],
        selectedFilter: "pending",
        status: "ready",
      })
    );
    unmount();
    registry.dispose();
  });

  it("discards the selected filter when its observing surface is released", async () => {
    const registry = AtomRegistry.make();
    const unmount = registry.mount(activityFilterAtom);

    registry.set(setActivityPageFilterAtom, "defi");
    expect(registry.get(activityFilterAtom)).toBe("defi");

    unmount();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(registry.get(activityFilterAtom)).toBe("all");
    registry.dispose();
  });

  it("loads the next page only through the current ready page resource", async () => {
    const yieldModel = yieldApiYieldFixture();
    const actions = Array.from({ length: 51 }, (_, index) =>
      yieldApiActionFixture({
        id: `activity-${index}`,
        yieldId: yieldModel.id,
      })
    );
    const nextPage = { shouldFail: true };
    const listActivity = vi.fn<ListActivity>((request) => {
      const limit = request.limit ?? 50;
      const offset = request.offset ?? 0;
      if (offset > 0 && nextPage.shouldFail) {
        return Effect.fail({} as never);
      }

      return Effect.succeed({
        items: actions.slice(offset, offset + limit),
        limit,
        offset,
        total: actions.length,
      });
    });
    const registry = makeRegistry(listActivity);
    const unmount = registry.mount(activityPageViewAtom);

    try {
      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toMatchObject({
          pagination: { status: "idle" },
          showingCount: 50,
          status: "ready",
        })
      );

      registry.set(loadMoreActivityAtom, undefined);

      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toMatchObject({
          pagination: { status: "load-more-failed" },
          showingCount: 50,
          status: "ready",
        })
      );

      nextPage.shouldFail = false;
      registry.set(loadMoreActivityAtom, undefined);

      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toMatchObject({
          pagination: { status: "complete" },
          showingCount: 51,
          status: "ready",
        })
      );
      expect(
        listActivity.mock.calls.filter(
          ([request]) => request.limit === 50 && request.offset === 50
        )
      ).toHaveLength(2);
    } finally {
      unmount();
      registry.dispose();
    }
  });

  it("refreshes failed history and filter options from the page retry", async () => {
    const yieldModel = yieldApiYieldFixture();
    const action = yieldApiActionFixture({ yieldId: yieldModel.id });
    const history = { shouldFail: true };
    const listActivity = vi.fn<ListActivity>((request) => {
      const limit = request.limit ?? 50;
      const offset = request.offset ?? 0;

      if (limit === 1) {
        return Effect.succeed({
          items: [],
          limit,
          offset,
          total: 0,
        });
      }
      if (history.shouldFail) return Effect.fail({} as never);

      return Effect.succeed({
        items: [action],
        limit,
        offset,
        total: 1,
      });
    });
    const registry = makeRegistry(listActivity);
    const unmount = registry.mount(activityPageViewAtom);

    try {
      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toEqual({
          status: "failed",
        })
      );

      history.shouldFail = false;
      registry.set(retryActivityPageAtom, undefined);

      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toMatchObject({
          actions: [{ actionData: { id: action.id } }],
          status: "ready",
        })
      );
      expect(
        listActivity.mock.calls.some(([request]) => request.limit === 1)
      ).toBe(true);
    } finally {
      unmount();
      registry.dispose();
    }
  });
});

describe("Activity settlement polling", () => {
  const vault = confidentialYieldFixture();
  // A confidential deposit whose batch has not settled yet.
  const awaiting = yieldApiActionFixture({
    events: [],
    intent: "enter",
    status: "SUCCESS",
    type: "STAKE",
    yieldId: vault.id,
  });
  const firstPageRequests = (listActivity: Mock<ListActivity>) =>
    listActivity.mock.calls.filter(
      ([request]) => request.limit === 50 && (request.offset ?? 0) === 0
    ).length;
  const listing = () =>
    vi.fn<ListActivity>((request) =>
      Effect.succeed({
        items: request.limit === 50 ? [awaiting] : [],
        limit: request.limit ?? 50,
        offset: request.offset ?? 0,
        total: 1,
      })
    );

  it("refreshes the shown feed while it holds a request awaiting settlement", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const listActivity = listing();
    const registry = makeRegistry(listActivity, [], vault);
    const unmount = registry.mount(activityPageViewAtom);

    try {
      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toMatchObject({
          status: "ready",
        })
      );
      const before = firstPageRequests(listActivity);

      await vi.advanceTimersByTimeAsync(60_000);

      await vi.waitFor(() =>
        expect(firstPageRequests(listActivity)).toBeGreaterThan(before)
      );
    } finally {
      unmount();
      registry.dispose();
      vi.useRealTimers();
    }
  });

  it("does not poll a feed only prefetched outside the Activity page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const listActivity = listing();
    const registry = makeRegistry(listActivity, [], vault);
    const actionsAtom = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const unmount = registry.mount(actionsAtom);

    try {
      await vi.waitFor(() =>
        expect(registry.get(actionsAtom)).toMatchObject({ _tag: "Success" })
      );
      const before = firstPageRequests(listActivity);

      await vi.advanceTimersByTimeAsync(3 * 60_000);

      expect(firstPageRequests(listActivity)).toBe(before);
    } finally {
      unmount();
      registry.dispose();
      vi.useRealTimers();
    }
  });

  it("keeps older pages the user loaded instead of refreshing them away", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const older = Array.from({ length: 50 }, (_, index) =>
      yieldApiActionFixture({ id: `older-${index}`, yieldId: vault.id })
    );
    const feed = [awaiting, ...older];
    const listActivity = vi.fn<ListActivity>((request) => {
      const limit = request.limit ?? 50;
      const offset = request.offset ?? 0;
      return Effect.succeed({
        items: limit === 50 ? feed.slice(offset, offset + limit) : [],
        limit,
        offset,
        total: feed.length,
      });
    });
    const registry = makeRegistry(listActivity, [], vault);
    const unmount = registry.mount(activityPageViewAtom);

    try {
      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toMatchObject({
          showingCount: 50,
          status: "ready",
        })
      );
      registry.set(loadMoreActivityAtom, undefined);
      await vi.waitFor(() =>
        expect(registry.get(activityPageViewAtom)).toMatchObject({
          showingCount: 51,
          status: "ready",
        })
      );

      await vi.advanceTimersByTimeAsync(3 * 60_000);

      expect(registry.get(activityPageViewAtom)).toMatchObject({
        showingCount: 51,
      });
    } finally {
      unmount();
      registry.dispose();
      vi.useRealTimers();
    }
  });
});
