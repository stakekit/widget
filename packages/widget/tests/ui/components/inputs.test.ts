import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import {
  CheckboxCases,
  SwitchCases,
} from "../../../src/ui/components/choices.cases.ts";
import {
  FieldCases,
  SearchInputCases,
} from "../../../src/ui/components/field.cases.ts";

const terms = HtmlLocator.role("checkbox", { name: "I accept the terms" });
const collateral = HtmlLocator.role("switch", { name: "Use as collateral" });
const search = HtmlLocator.role("searchbox", { name: "Search tokens" });
const clear = HtmlLocator.role("button", { name: "Clear search" });

layer(TestHost.layer(), { buildPerTest: true })("Choices", (it) => {
  it.effect("a Checkbox toggles on a click and its label's", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CheckboxCases.unchecked);

      yield* play.expect(terms).toHaveAttribute("aria-checked", "false");
      yield* play.click(terms);
      yield* play.expect(terms).toHaveAttribute("aria-checked", "true");
      yield* play.click(Locator.text("I accept the terms"));
      yield* play.expect(terms).toHaveAttribute("aria-checked", "false");
    })
  );

  it.effect("a disabled Checkbox keeps its state", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CheckboxCases.disabled);

      yield* play
        .expect(HtmlLocator.role("checkbox", { name: "Unavailable" }))
        .toBeDisabled();
      yield* play
        .expect(HtmlLocator.role("checkbox", { name: "Unavailable, checked" }))
        .toHaveAttribute("aria-checked", "true");
    })
  );

  it.effect("a Switch toggles on a click and its label's", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SwitchCases.off);

      yield* play.click(collateral);
      yield* play.expect(collateral).toHaveAttribute("aria-checked", "true");
      yield* play.click(Locator.text("Use as collateral"));
      yield* play.expect(collateral).toHaveAttribute("aria-checked", "false");
    })
  );

  it.effect("a Switch with a hidden label is still named by it", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SwitchCases.labelHidden);

      yield* play
        .expect(HtmlLocator.role("switch", { name: "Use USDC as collateral" }))
        .toExist();
    })
  );

  it.effect("a disabled Switch is disabled", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SwitchCases.disabled);

      yield* play
        .expect(HtmlLocator.role("switch", { name: "On" }))
        .toBeDisabled();
    })
  );
});

layer(TestHost.layer(), { buildPerTest: true })("Inputs", (it) => {
  it.effect("a SearchInput takes a query and clears it", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SearchInputCases.empty);

      yield* play.expect(clear).toHaveCount(0);
      yield* play.type(search, "usdc");
      yield* play.expect(search).toHaveValue("usdc");
      yield* play.click(clear);
      yield* play.expect(search).toHaveValue("");
    })
  );

  it.effect("Escape clears a SearchInput's query", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SearchInputCases.filled);

      yield* play.focus(search);
      yield* play.press("Escape");
      yield* play.expect(search).toHaveValue("");
    })
  );

  it.effect("a disabled SearchInput shows no clear button", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SearchInputCases.disabled);

      yield* play.expect(search).toBeDisabled();
      yield* play.expect(clear).toHaveCount(0);
    })
  );

  it.effect("a combobox SearchInput hands the arrow keys to its listbox", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(SearchInputCases.combobox);
      const combobox = HtmlLocator.role("combobox", { name: "Search tokens" });

      yield* play.expect(combobox).toHaveAttribute("aria-controls", "results");
      yield* play.focus(combobox);
      yield* play.press("ArrowDown");
      yield* play.press("ArrowDown");
      yield* play
        .expect(combobox)
        .toHaveAttribute("aria-activedescendant", "result-1");
    })
  );

  it.effect("a Field's error marks its input invalid", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(FieldCases.withError);

      yield* play.expect(search).toHaveAttribute("aria-invalid", "true");
      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText("No token matches");
    })
  );

  it.effect("a disabled Field disables its input", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(FieldCases.disabled);

      yield* play.expect(search).toBeDisabled();
      yield* play.expect(clear).toHaveCount(0);
    })
  );
});
