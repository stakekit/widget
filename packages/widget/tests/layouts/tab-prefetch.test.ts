import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../src/domain/wallet/wallet-scope.ts";
import { feedArgs } from "../../src/features/activity/index.ts";
import {
  shouldWarmTabs,
  tabPrefetchLanding,
  warmTabs,
} from "../../src/layouts/tab-prefetch.ts";
import { ActivityHistory } from "../../src/queries/activity-history/activity-history.ts";
import { walletScopeOwnerArgs } from "../../src/queries/conventions.ts";
import { YieldPositions } from "../../src/queries/yield-positions/yield-positions.ts";
import type { YieldResourceSource } from "../../src/services/api/resource-sources.ts";
import {
  borrowResourceSourceLayer,
  flush,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../support/queries.ts";

type ListActivity = YieldResourceSource["Service"]["listActivity"];
type GetPositions = YieldResourceSource["Service"]["getPositions"];

const scope = new WalletScopeKey({
  address: Schema.decodeSync(WalletAddress)(
    "0x0000000000000000000000000000000000000001"
  ),
  network: "ethereum",
});

describe("tabPrefetchLanding", () => {
  it("maps Dashboard and Compact tab paths to landing tabs", () => {
    expect(tabPrefetchLanding("/")).toBe("earn");
    expect(tabPrefetchLanding("/?category=defi")).toBe("earn");
    expect(tabPrefetchLanding("/borrow")).toBe("borrow");
    expect(tabPrefetchLanding("/borrow/review")).toBe("borrow");
    expect(tabPrefetchLanding("/positions")).toBe("manage");
    expect(tabPrefetchLanding("/positions/yield-1/balance-1")).toBe("manage");
    expect(tabPrefetchLanding("/positions/borrow/market-1")).toBe("manage");
    expect(tabPrefetchLanding("/activity")).toBe("activity");
    expect(tabPrefetchLanding("/activity/action-1")).toBe("activity");
    expect(tabPrefetchLanding("/review")).toBe("other");
  });
});

describe("shouldWarmTabs", () => {
  const ready = { borrowMarketsReady: true, earnTokensReady: true };
  const loading = { borrowMarketsReady: false, earnTokensReady: false };

  it("does not warm without a wallet scope", () => {
    expect(
      shouldWarmTabs({ ...ready, hasScope: false, landing: "manage" })
    ).toBe(false);
  });

  it("waits for the Earn token catalog on Earn", () => {
    expect(
      shouldWarmTabs({ ...loading, hasScope: true, landing: "earn" })
    ).toBe(false);
    expect(
      shouldWarmTabs({
        borrowMarketsReady: false,
        earnTokensReady: true,
        hasScope: true,
        landing: "earn",
      })
    ).toBe(true);
  });

  it("waits for the Borrow markets on Borrow", () => {
    expect(
      shouldWarmTabs({
        borrowMarketsReady: false,
        earnTokensReady: true,
        hasScope: true,
        landing: "borrow",
      })
    ).toBe(false);
    expect(
      shouldWarmTabs({
        borrowMarketsReady: true,
        earnTokensReady: false,
        hasScope: true,
        landing: "borrow",
      })
    ).toBe(true);
  });

  it("warms at once on Manage or Activity once scoped", () => {
    expect(
      shouldWarmTabs({ ...loading, hasScope: true, landing: "manage" })
    ).toBe(true);
    expect(
      shouldWarmTabs({ ...loading, hasScope: true, landing: "activity" })
    ).toBe(true);
  });

  it("does not warm unrelated routes", () => {
    expect(shouldWarmTabs({ ...ready, hasScope: true, landing: "other" })).toBe(
      false
    );
  });
});

describe("warmTabs", () => {
  /** The tabs' queries over `sources`. */
  const tabQueries = (
    sources: Parameters<typeof yieldResourceSourceLayer>[0]
  ) =>
    queryTestLayer(
      Layer.mergeAll(ActivityHistory.layer, YieldPositions.layer).pipe(
        Layer.provide([
          yieldResourceSourceLayer(sources),
          borrowResourceSourceLayer({}),
        ])
      )
    );
  const emptyPositions = () =>
    vi.fn<GetPositions>(() =>
      Effect.succeed({ items: [], uncheckedYieldIds: [] })
    );
  const emptyActivity = () =>
    vi.fn<ListActivity>((request) =>
      Effect.succeed({
        items: [],
        limit: request.limit ?? 50,
        offset: request.offset ?? 0,
        total: 0,
      })
    );

  it.effect(
    "warms the feed Activity reads for a host that tracks requests",
    () => {
      const listActivity = emptyActivity();
      return Effect.gen(function* () {
        yield* warmTabs({
          borrowEnabled: false,
          scope,
          tracksExternalRequests: true,
        });
        yield* flush;
        const warmed = listActivity.mock.calls.length;
        expect(warmed).toBeGreaterThan(0);

        yield* ActivityHistory.get(feedArgs(scope, "all", false, true)!);
        expect(listActivity).toHaveBeenCalledTimes(warmed);
      }).pipe(
        Effect.provide(
          tabQueries({ getPositions: emptyPositions(), listActivity })
        )
      );
    }
  );

  it.effect("warms the Manage positions and the Activity All feed", () => {
    const getPositions = emptyPositions();
    const listActivity = emptyActivity();
    return Effect.gen(function* () {
      yield* warmTabs({
        borrowEnabled: false,
        scope,
        tracksExternalRequests: false,
      });
      yield* flush;

      expect(getPositions).toHaveBeenCalledOnce();
      expect(listActivity).toHaveBeenCalledOnce();
      expect(listActivity.mock.calls[0]?.[0]).toMatchObject({ limit: 50 });
      expect(listActivity.mock.calls[0]?.[0]).not.toHaveProperty("yieldTypes");
    }).pipe(Effect.provide(tabQueries({ getPositions, listActivity })));
  });

  it.effect("reads again when a tab opens after its warming failed", () => {
    const getPositions = emptyPositions().mockReturnValueOnce(
      Effect.fail(unreachable("yield-positions"))
    );
    const listActivity = emptyActivity().mockReturnValueOnce(
      Effect.fail(unreachable("activity-actions"))
    );
    return Effect.gen(function* () {
      yield* warmTabs({
        borrowEnabled: false,
        scope,
        tracksExternalRequests: false,
      });
      yield* flush;
      expect(getPositions).toHaveBeenCalledOnce();
      expect(listActivity).toHaveBeenCalledOnce();

      const positions = yield* watch(
        YieldPositions.changes(walletScopeOwnerArgs(scope))
      );
      const activity = yield* watch(
        ActivityHistory.changes(feedArgs(scope, "all", false, false)!)
      );

      expect(getPositions).toHaveBeenCalledTimes(2);
      expect(listActivity).toHaveBeenCalledTimes(2);
      expect(AsyncResult.isSuccess(positions.latest())).toBe(true);
      expect(AsyncResult.isSuccess(activity.latest())).toBe(true);
      expect(positions.seen.some(AsyncResult.isFailure)).toBe(false);
      expect(activity.seen.some(AsyncResult.isFailure)).toBe(false);
    }).pipe(Effect.provide(tabQueries({ getPositions, listActivity })));
  });
});
