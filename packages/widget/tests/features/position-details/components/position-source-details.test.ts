import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Collapsible } from "effect/ui/kit";
import { Locator } from "effect/ui/testing";

import { PositionSourceDetails } from "../../../../src/features/position-details/components/position-sections.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";

const translator = standaloneTranslator();

/** One position source, with or without facts, open as its owner says. */
const Source = Html.component({
  name: "PositionSource",
  props: Schema.Struct({ withFacts: Schema.Boolean }),
  model: Schema.Boolean,
  message: Schema.Boolean,
}).make({
  init: () => false,
  update: (_, open) => open,
  view: (h, open) =>
    h.div.children(
      PositionSourceDetails(h, {
        sourceKey: "aave",
        name: "Aave",
        logo: undefined,
        stakeType: "Deposited",
        details: h.props.withFacts ? h.p.children("Commission 5%") : null,
        open,
        onOpenChange: (next) => next,
        translator,
      })
    ),
});

const trigger = Locator.testId("position-source-details-trigger");

describe("Position source details", () => {
  it.effect("does not offer disclosure when there are no detail rows", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Source, { withFacts: false });
      s.expect(Locator.text("Deposited via Aave"))
        .toExist()
        .expect(trigger)
        .toBeAbsent();
    })
  );

  it.effect("opens its facts from its header", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Source, { withFacts: true });
      s.expect(trigger)
        .toExist()
        .expect(Locator.text("Commission 5%"))
        .toBeAbsent()
        .childEmit(Collapsible, "aave", {
          _tag: "Toggled",
          open: true,
          reason: "trigger-press",
        })
        .expect(Locator.text("Commission 5%"))
        .toExist();
    })
  );
});
