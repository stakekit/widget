import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ChipCases } from "../../../src/ui/components/chip.cases.ts";

const max = HtmlLocator.role("button", { name: "Max" });

layer(TestHost.layer(), { buildPerTest: true })("Chip", (it) => {
  it.effect("sends its press", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ChipCases.action);

      yield* play.click(max);
      yield* play.expect(Locator.text("Pressed")).toExist();
    })
  );

  it.effect("toggles and reads as pressed when selectable", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ChipCases.toggle);

      yield* play.expect(max).toHaveAttribute("aria-pressed", "false");
      yield* play.click(max);
      yield* play.expect(max).toHaveAttribute("aria-pressed", "true");
    })
  );

  it.effect("sends nothing while disabled", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ChipCases.disabled);

      yield* play.expect(max).toBeDisabled();
      yield* play.expect(Locator.text("Not pressed")).toExist();
    })
  );
});
