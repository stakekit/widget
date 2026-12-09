import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { AmountInputCases } from "../../../src/ui/components/amount-input.cases.ts";

const amount = HtmlLocator.label("Amount");

layer(TestHost.layer(), { buildPerTest: true })("AmountInput", (it) => {
  it.effect("focuses on each focus request and reports a blur", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountInputCases.focusRequest);

      yield* play.expect(amount).toBeFocused(false);
      yield* play.click(
        HtmlLocator.role("button", { name: "Enter an amount" })
      );
      yield* play.expect(amount).toBeFocused();

      yield* play.blur(amount);
      yield* play.expect(Locator.testId("amount-blurs")).toHaveText("1");
      yield* play.click(
        HtmlLocator.role("button", { name: "Enter an amount" })
      );
      yield* play.expect(amount).toBeFocused();
    })
  );

  it.effect("in a Field, is named by its label and marked by its error", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountInputCases.inField);
      const stake = HtmlLocator.label("Stake amount");

      yield* play.expect(stake).toHaveValue("5,000");
      yield* play.expect(stake).toHaveAttribute("aria-invalid", "true");
    })
  );

  it.effect("is disabled while disabled", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AmountInputCases.disabled);

      yield* play.expect(amount).toBeDisabled();
      yield* play.expect(amount).toHaveValue("10");
    })
  );
});
