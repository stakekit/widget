import { Effect, Fiber, Layer, Stream } from "effect";
import type { Duration } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { TestQuery } from "effect/ui/testing";

import {
  ApiRequestError,
  BorrowResourceSource,
  LegacyResourceSource,
  YieldResourceSource,
} from "../../src/services/api/resource-sources.ts";

/**
 * A few macrotasks: lets every fiber the query cache forked run, and
 * whatever those fork in turn.
 */
export const flush = Effect.promise(async () => {
  for (let i = 0; i < 4; i++) {
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, 0);
    await promise;
  }
});

/** Moves the test clock, letting the cache's fibers run before and after. */
export const advance = (duration: Duration.Input) =>
  flush.pipe(Effect.andThen(TestClock.adjust(duration)), Effect.andThen(flush));

/**
 * A query's fetchers over a test cache with a Reactivity service, as a
 * Widget Instance provides them. `TestQuery` sets the page's visibility and
 * records the cache's fetches.
 */
export const queryTestLayer = <ROut, E>(queries: Layer.Layer<ROut, E>) =>
  Layer.mergeAll(
    queries,
    TestQuery.layer().pipe(Layer.provideMerge(Reactivity.layer))
  );

/**
 * Watches an entry as a mounted component does, recording every result,
 * until `stop`. `latest` is what the component shows: loading until the
 * first result settles.
 */
export const watch = Effect.fnUntraced(function* <A, E, R>(
  changes: Stream.Stream<AsyncResult.AsyncResult<A, E>, never, R>
) {
  const seen: Array<AsyncResult.AsyncResult<A, E>> = [];
  const fiber = yield* Effect.forkScoped(
    Stream.runForEach(changes, (result) => Effect.sync(() => seen.push(result)))
  );
  yield* flush;
  return {
    seen,
    latest: (): AsyncResult.AsyncResult<A, E> =>
      seen.at(-1) ?? AsyncResult.initial(true),
    stop: Fiber.interrupt(fiber),
  };
});

/** An API that never answered: the widget's no-answer copy. */
export const unreachable = (operation: string) =>
  new ApiRequestError({
    cause: new Error("offline"),
    failure: { _tag: "Unreachable" },
    operation,
  });

const unexpectedCall = (method: string): Effect.Effect<never> =>
  Effect.die(new Error(`unexpected call: ${method}`));

/** Legacy API reads the test configures; any other read dies naming it. */
export const legacyResourceSourceLayer = (
  overrides: Partial<LegacyResourceSource["Service"]>
) =>
  Layer.succeed(
    LegacyResourceSource,
    LegacyResourceSource.of({
      getGasTokenBalances: () =>
        unexpectedCall("LegacyResourceSource.getGasTokenBalances"),
      getPrices: () => unexpectedCall("LegacyResourceSource.getPrices"),
      getTokenOptions: () =>
        unexpectedCall("LegacyResourceSource.getTokenOptions"),
      scanTokenBalances: () =>
        unexpectedCall("LegacyResourceSource.scanTokenBalances"),
      ...overrides,
    })
  );

/** Yield API reads the test configures; any other read dies naming it. */
export const yieldResourceSourceLayer = (
  overrides: Partial<YieldResourceSource["Service"]>
) =>
  Layer.succeed(
    YieldResourceSource,
    YieldResourceSource.of({
      getActivityAction: () =>
        unexpectedCall("YieldResourceSource.getActivityAction"),
      getEnabledWalletNetworks: unexpectedCall(
        "YieldResourceSource.getEnabledWalletNetworks"
      ),
      getHealth: unexpectedCall("YieldResourceSource.getHealth"),
      getKycStatus: () => unexpectedCall("YieldResourceSource.getKycStatus"),
      getOpportunity: () =>
        unexpectedCall("YieldResourceSource.getOpportunity"),
      getPositions: () => unexpectedCall("YieldResourceSource.getPositions"),
      getRewardsSummary: () =>
        unexpectedCall("YieldResourceSource.getRewardsSummary"),
      getRewardRateHistory: () =>
        unexpectedCall("YieldResourceSource.getRewardRateHistory"),
      getSingleYieldBalances: () =>
        unexpectedCall("YieldResourceSource.getSingleYieldBalances"),
      getTvlHistory: () => unexpectedCall("YieldResourceSource.getTvlHistory"),
      listActivity: () => unexpectedCall("YieldResourceSource.listActivity"),
      listCampaignPayouts: () =>
        unexpectedCall("YieldResourceSource.listCampaignPayouts"),
      listProviders: () => unexpectedCall("YieldResourceSource.listProviders"),
      listValidators: () =>
        unexpectedCall("YieldResourceSource.listValidators"),
      listWalletCampaignRewards: () =>
        unexpectedCall("YieldResourceSource.listWalletCampaignRewards"),
      listProjectCampaigns: () =>
        unexpectedCall("YieldResourceSource.listProjectCampaigns"),
      listYields: () => unexpectedCall("YieldResourceSource.listYields"),
      simulateAction: () =>
        unexpectedCall("YieldResourceSource.simulateAction"),
      ...overrides,
    })
  );

/** Borrow API reads the test configures; any other read dies naming it. */
export const borrowResourceSourceLayer = (
  overrides: Partial<BorrowResourceSource["Service"]>
) =>
  Layer.succeed(
    BorrowResourceSource,
    BorrowResourceSource.of({
      getAction: () => unexpectedCall("BorrowResourceSource.getAction"),
      getIntegrations: unexpectedCall("BorrowResourceSource.getIntegrations"),
      getMarkets: () => unexpectedCall("BorrowResourceSource.getMarkets"),
      getPositionData: () =>
        unexpectedCall("BorrowResourceSource.getPositionData"),
      listActions: () => unexpectedCall("BorrowResourceSource.listActions"),
      ...overrides,
    })
  );
