import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import {
  ButtonCases,
  IconButtonCases,
} from "../../../src/ui/components/button.cases.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const pressed = (count: number) => Locator.text(`Pressed ${count} times`);

layer(TestHost.layer(), { buildPerTest: true })("Button", (it) => {
  it.effect("sends its press on a click", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ButtonCases.pressable);

      yield* play.click(button("Stake"));
      yield* play.click(button("Stake"));
      yield* play.expect(pressed(2)).toExist();
    })
  );

  it.effect("is disabled in every variant and sends nothing", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ButtonCases.disabled);

      for (const name of ["primary", "secondary", "soft", "link"]) {
        yield* play.expect(button(name)).toBeDisabled();
      }
      yield* play.expect(pressed(0)).toExist();
    })
  );

  it.effect("is busy and disabled while loading", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ButtonCases.loading);

      yield* play
        .expect(button("Stake"))
        .toHaveAttribute("aria-disabled", "true");
      yield* play.expect(button("Stake")).toHaveAttribute("aria-busy", "true");
    })
  );

  it.effect("carries its test id", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ButtonCases.testId);

      yield* play.expect(Locator.testId("primary-action")).toHaveText("Stake");
    })
  );
});

layer(TestHost.layer(), { buildPerTest: true })("IconButton", (it) => {
  it.effect("is named by its label and sends its press", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(IconButtonCases.pressable);

      yield* play.click(button("Close"));
      yield* play.expect(pressed(1)).toExist();
    })
  );

  it.effect("sends nothing while disabled", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(IconButtonCases.disabled);

      yield* play.expect(button("Close")).toBeDisabled();
      yield* play.expect(pressed(0)).toExist();
    })
  );
});
