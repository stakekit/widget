import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import {
  providerCard,
  providerCardItems,
  providerOptionCardItem,
  validatorCards,
} from "../../../../src/features/earn/components/provider-cards.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const translator = standaloneTranslator();
const yieldDto = yieldApiYieldFixture();
const validator = (overrides: Parameters<typeof yieldApiValidatorFixture>[0]) =>
  Schema.decodeSync(EarnValidator)(yieldApiValidatorFixture(overrides));

const kiln = validator({
  address: "validator-1",
  name: "Kiln",
  preferred: true,
});
const p2p = validator({ address: "validator-2", name: "P2P" });
const yuma = validator({
  address: "validator-3",
  name: "Yuma",
  status: "not_found",
});
const pressed = Locator.testId("pressed");
const byName = new Map([kiln, p2p, yuma].map((found) => [found.name, found]));

/**
 * The chosen validators' cards, as the Earn details draw them; the last
 * control pressed is its Model.
 */
const Cards = Html.component({
  name: "ValidatorCards",
  props: Schema.Struct({
    names: Schema.Array(Schema.String),
    multiSelect: Schema.Boolean,
  }),
  model: Schema.String,
  message: Schema.String,
}).make({
  init: () => "",
  update: (_, pressed) => pressed,
  view: (h, pressed) =>
    h.div.children(
      h.output.attr("data-testid", "pressed").children(pressed),
      validatorCards(h, {
        items: providerCardItems({
          providers: [],
          validators: h.props.names.map((name) => byName.get(name)!),
          yieldDto,
        }),
        multiSelect: h.props.multiSelect,
        tokenSymbol: "ETH",
        onOpen: "open",
        onRemove: (removed) => `remove:${removed.name}`,
        translator,
      })
    ),
});

describe("Earn details validator cards", () => {
  it.effect(
    "draws every chosen validator, each removable while several are chosen",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(Cards, {
          names: ["Kiln", "P2P"],
          multiSelect: true,
        });
        s.expect(Locator.text("Kiln", { exact: true }))
          .toExist()
          .expect(Locator.text("P2P", { exact: true }))
          .toExist()
          .expect(Locator.text("Preferred", { exact: true }))
          .toExist()
          .click(HtmlLocator.role("button", { name: "Remove P2P" }))
          .expect(pressed)
          .toHaveText("remove:P2P")
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .expect(pressed)
          .toHaveText("open");
      })
  );

  it.effect("names a validator of unknown status inactive", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Cards, {
        names: ["Yuma"],
        multiSelect: false,
      });
      s.expect(Locator.text("Inactive", { exact: false })).toExist();
    })
  );

  it.effect("offers Change for a single-validator yield", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Cards, {
        names: ["Kiln"],
        multiSelect: false,
      });
      s.expect(HtmlLocator.role("button", { name: "Remove Kiln" }))
        .toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Change" }))
        .expect(pressed)
        .toHaveText("open");
    })
  );

  it.effect("keeps one of several chosen validators unremovable alone", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Cards, {
        names: ["Kiln"],
        multiSelect: true,
      });
      s.expect(HtmlLocator.role("button", { name: "Remove Kiln" }))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Manage validators" }))
        .toExist();
    })
  );
});

/** A provider option's card, as the Earn details draw the one chosen. */
const OptionCard = Html.component({
  name: "ProviderOptionCard",
  props: Schema.Struct({ value: Schema.NullOr(Schema.String) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div.children(
      providerCard(h, {
        item: providerOptionCardItem(
          h.props.value === null
            ? null
            : ({ provider: null, value: h.props.value } as never),
          "Provider"
        ),
        meta: null,
        action: null,
        translator,
      })
    ),
});

describe("Earn details provider option card", () => {
  it.effect("names the chosen provider option", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(OptionCard, { value: "P2P" });
      s.expect(Locator.text("P2P", { exact: true })).toExist();
    })
  );

  it.effect("holds the place of an option still to load", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(OptionCard, { value: null });
      s.expect(Locator.text("Provider", { exact: true })).toExist();
    })
  );
});
