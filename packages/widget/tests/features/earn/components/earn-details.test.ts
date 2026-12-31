import { describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema, Stream } from "effect";
import { TestClock } from "effect/testing";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { ToggleGroup } from "effect/ui/kit";
import { Locator, TestHost } from "effect/ui/testing";

import { WidgetInstanceState } from "../../../../src/app/widget-instance.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { UtcDateTimeFromString } from "../../../../src/domain/finance/scalars.ts";
import type { HistoryPeriod } from "../../../../src/domain/portfolio/models.ts";
import { CampaignDetailsRequest } from "../../../../src/features/campaigns/pages.ts";
import { EarnDetails } from "../../../../src/features/earn/components/earn-details.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { ProjectCampaigns } from "../../../../src/queries/project-campaigns/project-campaigns.ts";
import {
  YieldRewardRateHistory,
  YieldTvlHistory,
} from "../../../../src/queries/yield-insights/yield-insights.ts";
import type { YieldResourceSource } from "../../../../src/services/api/resource-sources.ts";
import { WidgetConfigService } from "../../../../src/services/config/widget-config.ts";
import { GeoBlockService } from "../../../../src/services/geoblocking.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../../src/services/translation/widget-translation.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import { instanceSeed } from "../../../support/instance-seed.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import {
  queryTestLayer,
  unreachable,
  yieldResourceSourceLayer,
} from "../../../support/queries.ts";

const yieldDto = yieldApiYieldFixture({ rewardRate: { total: "0.021" } });
const start = Schema.decodeSync(UtcDateTimeFromString)(
  "2026-06-01T00:00:00.000Z"
);
const history = (
  rates: ReadonlyArray<string>,
  period: HistoryPeriod = "90d"
) => ({
  yieldId: yieldDto.id,
  period,
  from: start,
  to: DateTime.add(start, { days: Math.max(0, rates.length - 1) }),
  items: rates.map((rate, index) => ({
    rewardRate: exactDecimal(rate),
    timestamp: DateTime.add(start, { days: index }),
  })),
});
/** The reward-rate chart's period control moving from 90 days to a year. */
const toYear = { _tag: "Toggled", value: ["1y"] } as const;

const dimmed = Locator.attr("aria-busy", "true");
/** The reward-rate chart, drawn. */
const drawnRateChart = Locator.and(
  HtmlLocator.role("group", { name: /history$/ }),
  Locator.attr("aria-busy", "false")
);

const rateChart = HtmlLocator.role("group", { name: "APY history" });
const showAll = HtmlLocator.role("button", { name: "Show all APY history" });
const retry = HtmlLocator.role("button", { name: "Retry APY history" });

const pendingDetails = () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EarnDetails, {
      yieldDto,
      selectedValidators: [],
      loading: false,
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .keepPending("campaigns");
  });

/** The details of a staking Yield, its reward-rate history on 90 days. */
const details = () =>
  Effect.gen(function* () {
    const s = yield* pendingDetails();
    return s
      .loaded("rateHistory", history(["0.04", "0.05"]))
      .expect(dimmed)
      .toBeAbsent();
  });

describe("Earn details history charts", () => {
  it.effect(
    "collapses a yield without history but keeps its current metrics",
    () =>
      Effect.gen(function* () {
        const s = yield* pendingDetails();
        s.loaded("rateHistory", history([]))
          .loaded("allRates", history(["0.15"], "all"))
          .expect(rateChart)
          .toBeAbsent()
          .expect(showAll)
          .toBeAbsent()
          .expect(Locator.text("2.10%"))
          .toExist()
          .expect(Locator.text("15.00%"))
          .toBeAbsent();
      })
  );

  it.effect(
    "offers all history without drawing it on an empty default range",
    () =>
      Effect.gen(function* () {
        const s = yield* pendingDetails();
        const older = history(["0.1", "0.15"], "all");
        s.loaded("rateHistory", history([]))
          .loaded("allRates", older)
          .expect(rateChart)
          .toBeAbsent()
          .expect(Locator.text("15.00%"))
          .toBeAbsent()
          .click(showAll)
          .loaded("rateHistory", older)
          .expect(drawnRateChart)
          .toExist()
          .expect(Locator.text("15.00%"))
          .toExist()
          .expect(showAll)
          .toBeAbsent();
      })
  );

  it.effect("keeps an empty range recoverable without a blank plot", () =>
    Effect.gen(function* () {
      const s = yield* details();
      s.childEmit(ToggleGroup, "rate-history-period", {
        _tag: "Toggled",
        value: ["30d"],
      })
        .loaded("rateHistory", history(["0.15"], "30d"))
        .expect(rateChart)
        .toBeAbsent()
        .expect(showAll)
        .toExist()
        .expect(Locator.text("15.00%"))
        .toBeAbsent();
    })
  );

  it.effect(
    "keeps the line during a background read and offers retry on failure",
    () =>
      Effect.gen(function* () {
        const s = yield* details();
        s.loaded("rateHistory", history(["0.04", "0.05"]), { waiting: true })
          .expect(drawnRateChart)
          .toExist()
          .expect(Locator.text("5.00%"))
          .toExist()
          .loadFailed("rateHistory", unreachable("yield-reward-rate-history"))
          .expect(drawnRateChart)
          .toExist()
          .expect(retry)
          .toExist();
      })
  );

  it.effect(
    "drops another yield’s previous points while the new chart loads",
    () =>
      Effect.gen(function* () {
        const s = yield* details();
        s.props({ yieldDto: other, selectedValidators: [], loading: false })
          .keepPending("rateHistory")
          .expect(rateChart)
          .toBeAbsent()
          .expect(Locator.and(dimmed, Locator.attr("inert", "")))
          .toExist()
          .expect(Locator.text("5.00%"))
          .toBeAbsent();
      })
  );

  it.effect("keeps a TVL error and its retry local to that chart", () =>
    Effect.gen(function* () {
      const vault = {
        ...yieldDto,
        mechanics: { ...yieldDto.mechanics, type: "vault" as const },
      };
      const s = yield* HtmlScene.make(EarnDetails, {
        yieldDto: vault,
        selectedValidators: [],
        loading: false,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .keepPending("campaigns")
        .loaded("rateHistory", history(["0.04", "0.05"]))
        .loadFailed("tvlHistory", unreachable("yield-tvl-history"))
        .expect(HtmlLocator.role("button", { name: "Retry TVL history" }))
        .toExist()
        .expect(retry)
        .toBeAbsent()
        .expect(drawnRateChart)
        .toExist();
    })
  );

  it.effect("never dims a chart whose load ended within the delay", () =>
    Effect.gen(function* () {
      const s = yield* details();
      s.childEmit(ToggleGroup, "rate-history-period", toYear)
        .loaded("rateHistory", history(["0.03", "0.04"], "1y"))
        .expect(dimmed)
        .toBeAbsent();
    })
  );
});

describe("Earn details view states", () => {
  it.effect("holds the details' place while their Yield loads", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(EarnDetails, {
        yieldDto: null,
        selectedValidators: [],
        loading: true,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .keepPending("campaigns")
        .expect(dimmed)
        .toExist();
    })
  );

  it.effect("asks for a Yield without one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(EarnDetails, {
        yieldDto: null,
        selectedValidators: [],
        loading: false,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .keepPending("campaigns")
        .expect(Locator.text("Select a yield to see details"))
        .toExist();
    })
  );

  it.effect("leads with the Yield's header and metrics", () =>
    Effect.gen(function* () {
      const s = yield* details();
      s.expect(Locator.text("Ethereum Staking", { exact: false }))
        .toExist()
        .expect(Locator.text("Withdrawal", { exact: true }))
        .toExist()
        .expect(Locator.text("Available", { exact: true }))
        .toExist();
    })
  );
});

const other = yieldApiYieldFixture({
  id: "other-yield",
  rewardRate: { total: "0.03" },
});

const SwitcherMessage = UiSchema.TaggedEnum({
  Picked: { first: Schema.Boolean },
});

/** Earn details with buttons that switch between two Yields. */
const switcher = Effect.gen(function* () {
  const seed = yield* instanceSeed({ apiKey: "key" });
  const translator = standaloneTranslator();
  const Switcher = Html.component({
    name: "Switcher",
    model: Schema.Struct({ first: Schema.Boolean }),
    message: SwitcherMessage,
  }).make({
    init: () => ({ first: true }),
    update: { Picked: (_, { first }) => ({ first }) },
    view: (h, { first }) =>
      h.div.children(
        h.button
          .on("click", SwitcherMessage.Picked({ first: true }))
          .children("First"),
        h.button
          .on("click", SwitcherMessage.Picked({ first: false }))
          .children("Other"),
        EarnDetails(h, {
          key: "details",
          props: {
            yieldDto: first ? yieldDto : other,
            selectedValidators: [],
            loading: false,
          },
        })
      ),
  });
  const App = Component.provide(
    Component.provide(Switcher, [
      { provider: WidgetInstanceState, props: () => ({ seed, translator }) },
      { provider: CampaignDetailsRequest, props: () => ({}) },
    ]),
    Layer.mergeAll(
      Layer.succeed(WidgetConfigService, seed.service),
      Layer.succeed(
        WidgetTranslation,
        WidgetTranslation.of({ translators: Stream.make(translator) })
      ),
      GeoBlockService.layer
    )
  );
  return yield* HtmlPlay.make(App, {});
});

const historyQueries = (
  getRewardRateHistory: YieldResourceSource["Service"]["getRewardRateHistory"] = ({
    yieldId,
  }) => Effect.succeed({ ...history(["0.04", "0.05"]), yieldId })
) =>
  queryTestLayer(
    Layer.mergeAll(
      YieldRewardRateHistory.layer,
      YieldTvlHistory.layer,
      ProjectCampaigns.toLayer(Effect.succeed(() => Effect.succeed([])))
    ).pipe(Layer.provide(yieldResourceSourceLayer({ getRewardRateHistory })))
  ).pipe(Layer.provideMerge(TestHost.layer()));

describe("Earn details history reads", () => {
  it.effect("holds a visible placeholder even when there is no history", () => {
    const queries = historyQueries(({ period }) =>
      period === "all"
        ? Effect.succeed(history([], period))
        : Effect.sleep("210 millis").pipe(Effect.as(history([], period)))
    );
    return Effect.gen(function* () {
      const play = yield* switcher;
      yield* TestHost.settle;
      yield* TestClock.adjust("449 millis");
      yield* play.expect(dimmed).toExist();
      yield* TestClock.adjust("1 millis");
      yield* play.expect(dimmed).toBeAbsent();
      yield* play.expect(rateChart).toBeAbsent();
      yield* play.expect(showAll).toBeAbsent();
    }).pipe(Effect.provide(queries), Effect.scoped);
  });

  it.effect(
    "keeps the chart visible and dims only for a slow period change",
    () => {
      const queries = historyQueries(({ period }) =>
        period === "1y"
          ? Effect.sleep("550 millis").pipe(
              Effect.as(history(["0.03", "0.04"], period))
            )
          : Effect.succeed(history(["0.04", "0.05"]))
      );
      return Effect.gen(function* () {
        const play = yield* switcher;
        yield* TestHost.settle;
        yield* play.click(HtmlLocator.role("button", { name: "1Y" }));
        yield* TestClock.adjust("499 millis");
        yield* play.expect(drawnRateChart).toExist();
        yield* TestClock.adjust("1 millis");
        yield* play.expect(Locator.and(rateChart, dimmed)).toExist();
        yield* TestClock.adjust("50 millis");
        yield* play.expect(Locator.text("4.00%")).toExist();
        yield* play.expect(Locator.and(rateChart, dimmed)).toExist();
        yield* TestClock.adjust("150 millis");
        yield* play.expect(drawnRateChart).toExist();
      }).pipe(Effect.provide(queries), Effect.scoped);
    }
  );
  it.effect(
    "retries a failed all-time check without plotting it as three months",
    () => {
      let offline = true;
      const queries = historyQueries(({ period }) => {
        if (period !== "all") return Effect.succeed(history([]));
        if (offline)
          return Effect.fail(unreachable("yield-reward-rate-history"));
        return Effect.succeed(history(["0.04", "0.05"], "all"));
      });
      return Effect.gen(function* () {
        const play = yield* switcher;
        yield* TestHost.settle;
        offline = false;
        yield* play.click(retry);
        yield* TestHost.settle;
        yield* play.expect(rateChart).toBeAbsent();
        yield* play.click(showAll);
        yield* TestHost.settle;
        yield* play.expect(drawnRateChart).toExist();
      }).pipe(Effect.provide(queries), Effect.scoped);
    }
  );

  it.effect("retries the failed history and restores the plot in place", () => {
    let attempts = 0;
    const queries = historyQueries(() =>
      ++attempts === 1
        ? Effect.fail(unreachable("yield-reward-rate-history"))
        : Effect.succeed(history(["0.04", "0.05"]))
    );
    return Effect.gen(function* () {
      const play = yield* switcher;
      yield* TestHost.settle;
      yield* play.expect(rateChart).toBeAbsent();
      yield* play.click(retry);
      yield* TestHost.settle;
      yield* play.expect(drawnRateChart).toExist();
      yield* play.expect(retry).toBeAbsent();
    }).pipe(Effect.provide(queries), Effect.scoped);
  });

  it.effect(
    "draws a Yield's chart again on returning to it, its history already read",
    () =>
      Effect.gen(function* () {
        const play = yield* switcher;
        yield* TestHost.settle;
        yield* play.expect(drawnRateChart).toExist();

        yield* play.click(HtmlLocator.role("button", { name: "Other" }));
        yield* TestHost.settle;
        yield* play.expect(drawnRateChart).toExist();

        yield* play.click(HtmlLocator.role("button", { name: "First" }));
        yield* TestHost.settle;
        yield* play.expect(drawnRateChart).toExist();
      }).pipe(Effect.provide(historyQueries()), Effect.scoped)
  );
});
