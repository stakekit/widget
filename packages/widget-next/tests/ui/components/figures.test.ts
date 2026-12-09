import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { DetailListCases } from "../../../src/ui/components/detail-list.cases.ts";
import { MeterCases } from "../../../src/ui/components/meter.cases.ts";
import { MetricCases } from "../../../src/ui/components/metric.cases.ts";
import { SearchHighlightCases } from "../../../src/ui/components/search-highlight.cases.ts";

layer(TestHost.layer(), { buildPerTest: true })("Figures", (it) => {
  it.effect("an ExpandableAmount expands to the full figure and back", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(MetricCases.withExpandableAmount);

      yield* play.click(HtmlLocator.role("button", { name: "1.23K ETH" }));
      yield* play.expect(Locator.text("1,234.567891 ETH")).toExist();
      yield* play.click(
        HtmlLocator.role("button", { name: "1,234.567891 ETH" })
      );
      yield* play.expect(Locator.text("1.23K ETH")).toExist();
    })
  );

  it.effect("a Meter reads out its value and its marker", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(MeterCases.withMarker);
      const meter = HtmlLocator.role("meter", { name: "Loan to value" });

      yield* play
        .expect(meter)
        .toHaveAttribute("aria-valuetext", "72%, Liquidation at 86%");
      yield* play.expect(meter).toHaveAttribute("aria-valuenow", "72");
    })
  );

  it.effect("a compact DetailRow meter is named by the row's label", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(DetailListCases.withMeter);

      yield* play
        .expect(HtmlLocator.role("meter", { name: "LTV ratio" }))
        .toHaveAttribute("aria-valuenow", "62");
    })
  );

  it.effect("a DetailRow copies its full value", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(DetailListCases.copy);

      yield* play
        .expect(HtmlLocator.role("button", { name: "Copy address" }))
        .toExist();
      yield* play.expect(Locator.text("0x1f98…F984")).toExist();
    })
  );

  it.effect("SearchHighlight marks each term, longest first", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SearchHighlightCases.matches);

      yield* play.expect(Locator.tag("mark")).toHaveCount(2);
      yield* play.expect(Locator.text("St")).toExist();
      yield* play.expect(Locator.text("Eth")).toExist();
    })
  );
});
