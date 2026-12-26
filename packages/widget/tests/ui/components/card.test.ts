import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { CardCases } from "../../../src/ui/components/card.cases.ts";

const validator = HtmlLocator.role("button", { name: "Validator" });

layer(TestHost.layer(), { buildPerTest: true })("Card", (it) => {
  it.effect("is one button that toggles its selection, read as pressed", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CardCases.selectable);

      yield* play.expect(validator).toHaveAttribute("aria-pressed", "false");
      yield* play.click(validator);
      yield* play.expect(validator).toHaveAttribute("aria-pressed", "true");
      yield* play.click(validator);
      yield* play.expect(validator).toHaveAttribute("aria-pressed", "false");
    })
  );

  it.effect("is disabled as a button", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CardCases.disabled);

      yield* play
        .expect(HtmlLocator.role("button", { name: "Unavailable" }))
        .toBeDisabled();
    })
  );

  it.effect("is one link with href, opening a new tab without a referrer", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CardCases.link);
      const link = HtmlLocator.role("link", { name: "Open yield.xyz" });

      yield* play.expect(link).toHaveAttribute("target", "_blank");
      yield* play.expect(link).toHaveAttribute("rel", "noreferrer");
    })
  );
});
