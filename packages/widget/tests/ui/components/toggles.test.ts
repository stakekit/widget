import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { DisclosureCases } from "../../../src/ui/components/disclosure.cases.ts";
import { StepsCases } from "../../../src/ui/components/steps.cases.ts";
import {
  ChipGroupCases,
  SegmentedControlCases,
} from "../../../src/ui/components/toggles.cases.ts";

const segment = (name: string) => HtmlLocator.role("button", { name });
const chip = (name: RegExp) => HtmlLocator.role("button", { name });

layer(TestHost.layer(), { buildPerTest: true })("Toggles", (it) => {
  it.effect("a SegmentedControl keeps one segment chosen", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SegmentedControlCases.periods);

      yield* play.expect(segment("1W")).toHaveAttribute("aria-pressed", "true");
      yield* play.click(segment("1M"));
      yield* play.expect(segment("1M")).toHaveAttribute("aria-pressed", "true");
      yield* play
        .expect(segment("1W"))
        .toHaveAttribute("aria-pressed", "false");
      yield* play.click(segment("1M"));
      yield* play.expect(segment("1M")).toHaveAttribute("aria-pressed", "true");
      yield* play.expect(segment("1Y")).toBeDisabled();
    })
  );

  it.effect("a SegmentedControl's arrow keys move between segments", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SegmentedControlCases.periods);

      yield* play.focus(segment("1W"));
      yield* play.press("ArrowRight");
      yield* play.expect(segment("1M")).toBeFocused();
      yield* play.press("ArrowLeft");
      yield* play.press("ArrowLeft");
      yield* play.expect(segment("1D")).toBeFocused();
    })
  );

  it.effect("a disabled SegmentedControl disables every segment", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SegmentedControlCases.disabled);

      yield* play.expect(segment("1D")).toBeDisabled();
      yield* play.expect(segment("1M")).toBeDisabled();
    })
  );

  it.effect("a ChipGroup turns any number of chips on and off", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ChipGroupCases.filters);

      yield* play
        .expect(chip(/^Stake/))
        .toHaveAttribute("aria-pressed", "true");
      yield* play.click(chip(/^Unstake/));
      yield* play
        .expect(chip(/^Stake/))
        .toHaveAttribute("aria-pressed", "true");
      yield* play
        .expect(chip(/^Unstake/))
        .toHaveAttribute("aria-pressed", "true");
      yield* play.click(chip(/^Stake/));
      yield* play
        .expect(chip(/^Stake/))
        .toHaveAttribute("aria-pressed", "false");
      yield* play.expect(chip(/^Failed/)).toBeDisabled();
    })
  );

  it.effect("a ChipGroup's keys move between enabled chips", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ChipGroupCases.filters);

      yield* play.focus(chip(/^Stake/));
      yield* play.press("End");
      yield* play.expect(chip(/^Claim/)).toBeFocused();
      yield* play.press("Home");
      yield* play.expect(chip(/^Stake/)).toBeFocused();
      yield* play.press("ArrowRight");
      yield* play.expect(chip(/^Unstake/)).toBeFocused();
    })
  );

  it.effect("a Disclosure shows and hides its content", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(DisclosureCases.closed);
      const trigger = HtmlLocator.role("button", { name: "More details" });

      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
      yield* play.expect(HtmlLocator.role("term")).toHaveCount(0);
      yield* play.click(trigger);
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true");
      yield* play.expect(HtmlLocator.role("term")).toHaveCount(2);
    })
  );

  it.effect("Steps mark the step under way as current", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(StepsCases.inProgress);
      const list = HtmlLocator.role("list", { name: "Transaction progress" });

      yield* play.expect(list).toExist();
      yield* play
        .expect(Locator.attr("aria-current", "step"))
        .toHaveText(/^Submitting/);
    })
  );
});
