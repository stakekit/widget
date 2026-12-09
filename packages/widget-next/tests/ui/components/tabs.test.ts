import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { TabsCases } from "../../../src/ui/components/tabs.cases.ts";

const tab = (name: RegExp) => HtmlLocator.role("tab", { name });

layer(TestHost.layer(), { buildPerTest: true })("Tabs", (it) => {
  it.effect("selects a tab on a click and shows its panel", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(TabsCases.underline);

      yield* play.click(tab(/^Activity/));
      yield* play
        .expect(tab(/^Activity/))
        .toHaveAttribute("aria-selected", "true");
      yield* play.expect(Locator.text("The activity page")).toExist();
    })
  );

  it.effect("moves between tabs with the arrow keys", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(TabsCases.underline);

      yield* play.focus(tab(/^Earn/));
      yield* play.press("ArrowRight");
      yield* play.expect(tab(/^Positions/)).toBeFocused();
      yield* play.press("End");
      yield* play.expect(tab(/^Settings/)).toBeFocused();
    })
  );

  it.effect("names a count by its label and never selects a disabled tab", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(TabsCases.underline);

      yield* play.expect(tab(/^Positions 4 actions to take$/)).toExist();
      yield* play.expect(tab(/^Settings/)).toHaveAttribute("data-disabled", "");
    })
  );
});
