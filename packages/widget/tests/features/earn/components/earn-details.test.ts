import { describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema, Stream } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { ToggleGroup } from "effect/ui/kit";
import { Locator, TestHost } from "effect/ui/testing";

import { WidgetInstanceState } from "../../../../src/app/widget-instance.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { UtcDateTimeFromString } from "../../../../src/domain/finance/scalars.ts";
import type { YieldId } from "../../../../src/domain/identity/identifiers.ts";
import { EarnDetails } from "../../../../src/features/earn/components/earn-details.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { CampaignDetailsRequest } from "../../../../src/layouts/shell-owners.ts";
import { ProjectCampaigns } from "../../../../src/queries/project-campaigns/project-campaigns.ts";
import {
  YieldRewardRateHistory,
  YieldTvlHistory,
} from "../../../../src/queries/yield-insights/yield-insights.ts";
import { WidgetConfigService } from "../../../../src/services/config/widget-config.ts";
import { GeoBlockService } from "../../../../src/services/geoblocking.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../../src/services/translation/widget-translation.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import { instanceSeed } from "../../../support/instance-seed.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { queryTestLayer } from "../../../support/queries.ts";

const yieldDto = yieldApiYieldFixture();
const start = Schema.decodeSync(UtcDateTimeFromString)(
  "2026-06-01T00:00:00.000Z"
);
const history = (rates: ReadonlyArray<string>) => ({
  yieldId: yieldDto.id,
  from: start,
  to: DateTime.add(start, { days: rates.length - 1 }),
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
  HtmlLocator.role("img", { name: /history$/ }),
  Locator.attr("aria-busy", "false")
);

/** The details of a staking Yield, its reward-rate history on 90 days. */
const details = () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EarnDetails, {
      yieldDto,
      selectedValidators: [],
      loading: false,
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .keepPending("campaigns")
      .keepPending("tvlHistory")
      .loaded("rateHistory", history(["0.04", "0.05"]))
      .expect(dimmed)
      .toBeAbsent();
  });

const busyKey = (timer: "show-after" | "min-visible", period: string) =>
  `busy-${timer}-rate:"${period}"`;

describe("Earn details history charts", () => {
  it.effect(
    "dims a chart only once another period's load outlives the delay",
    () =>
      Effect.gen(function* () {
        const s = yield* details();
        s.childEmit(ToggleGroup, "rate-history-period", toYear)
          // The 90 days stay drawn, undimmed, while the year loads.
          .keepPending("rateHistory")
          .expect(dimmed)
          .toBeAbsent()
          .subscription(busyKey("show-after", "1y"), {
            _tag: "BusyOutlived",
            chart: "rate",
            key: "1y",
          })
          .expect(dimmed)
          .toExist()
          // Its points arrive, and the dimming stays its minimum.
          .loaded("rateHistory", history(["0.03", "0.04", "0.05"]))
          .expect(dimmed)
          .toExist()
          .subscription(busyKey("min-visible", "1y"), {
            _tag: "BusyHeld",
            chart: "rate",
          })
          .expect(dimmed)
          .toBeAbsent();
      })
  );

  it.effect("never dims a chart whose load ended within the delay", () =>
    Effect.gen(function* () {
      const s = yield* details();
      s.childEmit(ToggleGroup, "rate-history-period", toYear)
        .loaded("rateHistory", history(["0.03", "0.04"]))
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
      s.expect(Locator.text("Ethereum Staking"))
        .toExist()
        .expect(Locator.text("Redemption time", { exact: true }))
        .toExist();
    })
  );
});

const other = yieldApiYieldFixture({ id: "other-yield" });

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

const historyQueries = queryTestLayer(
  Layer.mergeAll(
    YieldRewardRateHistory.toLayer(
      Effect.succeed(({ yieldId }: { yieldId: YieldId }) =>
        Effect.succeed({ ...history(["0.04", "0.05"]), yieldId })
      )
    ),
    YieldTvlHistory.toLayer(
      Effect.succeed(({ yieldId }: { yieldId: YieldId }) =>
        Effect.succeed({ yieldId, from: start, to: start, items: [] })
      )
    ),
    ProjectCampaigns.toLayer(Effect.succeed(() => Effect.succeed([])))
  )
).pipe(Layer.provideMerge(TestHost.layer()));

describe("Earn details history reads", () => {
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
      }).pipe(Effect.provide(historyQueries), Effect.scoped)
  );
});
