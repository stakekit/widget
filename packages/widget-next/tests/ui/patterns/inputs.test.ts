import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ActionCardCases } from "../../../src/ui/patterns/action-card.cases.ts";
import { AmountPanelCases } from "../../../src/ui/patterns/amount-panel.cases.ts";
import {
  PickerTriggerCases,
  PickerTriggerPressCases,
} from "../../../src/ui/patterns/picker-trigger.cases.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const pressed = (presses: string) => Locator.text(`Pressed: ${presses}`);
const amount = HtmlLocator.label("Stake");

layer(TestHost.layer(), { buildPerTest: true })("AmountPanel", (it) => {
  it.effect("names the amount with its label and shows its fiat value", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountPanelCases.default);

      yield* play.expect(amount).toHaveValue("1.5");
      yield* play.expect(Locator.text("$1.5")).toExist();
      yield* play.expect(Locator.text("12.5 ETH available")).toExist();
    })
  );

  it.effect("fills in the most with Max, and the minimum from its limit", () =>
    Effect.gen(function* () {
      const max = yield* HtmlPlay.fromCase(AmountPanelCases.maxChip);
      yield* max.click(Locator.testId("max"));
      yield* max.expect(pressed("max")).toExist();

      const minimum = yield* HtmlPlay.fromCase(AmountPanelCases.fillMinimum);
      yield* minimum
        .expect(Locator.testId("minimum"))
        .toHaveAttribute("aria-describedby", "amount-panel-minimum-fill");
      yield* minimum.click(Locator.testId("minimum"));
      yield* minimum.expect(pressed("minimum")).toExist();
    })
  );

  it.effect("fills in the balance, named by what a tap does", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountPanelCases.fillBalance);

      yield* play.click(button("12.5 ETH available, Max"));
      yield* play.expect(pressed("balance")).toExist();
    })
  );

  it.effect("toggles the balance's precision", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountPanelCases.expandBalance);

      yield* play.click(button("12.5 ETH available"));
      yield* play.expect(button("12.534217 ETH available")).toExist();
      yield* play.click(button("12.534217 ETH available"));
      yield* play.expect(button("12.5 ETH available")).toExist();
    })
  );

  it.effect("reveals a confidential balance from its chip", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(
        AmountPanelCases.confidentialBalance
      );

      yield* play.click(button("Reveal"));
      yield* play.expect(Locator.text("12.5 cUSDC available")).toExist();
      yield* play.expect(button("Hide")).toExist();
    })
  );

  it.effect("marks an invalid amount and says why", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountPanelCases.invalid);

      yield* play.expect(amount).toHaveAttribute("aria-invalid", "true");
      yield* play.expect(Locator.text("Insufficient balance")).toExist();
      yield* play.expect(Locator.text("Max 12.5 ETH")).toExist();
    })
  );

  it.effect("disables the amount and its chips", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountPanelCases.disabled);

      yield* play.expect(amount).toBeDisabled();
      yield* play.expect(Locator.testId("max")).toBeDisabled();
    })
  );

  it.effect("titled above, the amount is named by the title", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountPanelCases.labelAbove);

      yield* play.expect(amount).toExist();
      yield* play.expect(Locator.text("Stake")).toExist();
    })
  );
});

layer(TestHost.layer(), { buildPerTest: true })("PickerTrigger", (it) => {
  it.effect("is a button named by its label that sends its press", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(PickerTriggerPressCases.pressable);

      yield* play.click(button("ETH"));
      yield* play.expect(Locator.text("Opened 1 times")).toExist();
    })
  );

  it.effect("read-only, it shows the choice without a button", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(PickerTriggerCases.readOnly);

      yield* play.expect(Locator.testId("token")).toHaveText("ETH");
      yield* play.expect(button("ETH")).toBeAbsent();
    })
  );

  it.effect("is disabled while disabled", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(PickerTriggerCases.disabled);

      yield* play.expect(button("ETH")).toBeDisabled();
    })
  );
});

layer(TestHost.layer(), { buildPerTest: true })("ActionCard", (it) => {
  it.effect("sends each action's press", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ActionCardCases.default);

      yield* play.click(button("Claim"));
      yield* play.expect(pressed("Claim")).toExist();
      yield* play.click(Locator.testId("restake"));
      yield* play.expect(pressed("Restake")).toExist();
    })
  );

  it.effect("offers an action once per row", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ActionCardCases.rows);

      for (const account of ["A", "B", "C"]) {
        yield* play.expect(button(`Withdraw ${account}`)).toExist();
        yield* play
          .expect(Locator.text(`Account ${account} · 1.2 SOL`))
          .toExist();
      }
    })
  );

  it.effect("says whether its action opened the card's content", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ActionCardCases.opened);

      yield* play
        .expect(button("Restake"))
        .toHaveAttribute("aria-expanded", "false");
      yield* play.click(button("Restake"));
      yield* play
        .expect(button("Restake"))
        .toHaveAttribute("aria-expanded", "true");
      yield* play.expect(Locator.text("Restake amount")).toExist();
    })
  );

  it.effect("is busy while an action runs and keeps a disabled one still", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ActionCardCases.loading);

      yield* play.expect(button("Claim")).toHaveAttribute("aria-busy", "true");
      yield* play.expect(button("Restake")).toBeDisabled();
    })
  );
});
