import { describe, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { ToggleGroup } from "effect/ui/kit";
import { Locator } from "effect/ui/testing";

import { exactDecimal } from "#legacy/domain/finance/exact.ts";
import { UtcDateTimeFromString } from "#legacy/domain/finance/scalars.ts";

import { EarnDetails } from "../../../../src/features/earn/components/earn-details.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";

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
