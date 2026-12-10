import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { ListRowCases } from "../../../src/ui/components/list-row.cases.ts";

const option = (name: string) =>
  HtmlLocator.role("option", { name: new RegExp(name) });

layer(TestHost.layer(), { buildPerTest: true })("ListRow", (it) => {
  it.effect("is one button that reads as pressed when selected", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ListRowCases.selectable);
      const row = HtmlLocator.role("button", { name: /Ethereum/ });

      yield* play.expect(row).toHaveAttribute("aria-pressed", "false");
      yield* play.click(row);
      yield* play.expect(row).toHaveAttribute("aria-pressed", "true");
    })
  );

  it.effect("is disabled as a button", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ListRowCases.disabled);

      yield* play
        .expect(HtmlLocator.role("button", { name: /Ethereum/ }))
        .toBeDisabled();
    })
  );

  it.effect("selects an option, but not a disabled one", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ListRowCases.options);

      yield* play
        .expect(option("Solana"))
        .toHaveAttribute("aria-selected", "true");
      yield* play
        .expect(option("Polygon"))
        .toHaveAttribute("aria-disabled", "true");
      yield* play.click(option("Ethereum"));
      yield* play
        .expect(option("Ethereum"))
        .toHaveAttribute("aria-selected", "true");
      yield* play.click(option("Polygon"));
      yield* play.expectIgnored();
      yield* play
        .expect(option("Ethereum"))
        .toHaveAttribute("aria-selected", "true");
    })
  );

  it.effect("places an option in the whole list and its group", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ListRowCases.options);

      yield* play
        .expect(option("Solana"))
        .toHaveAttribute("aria-posinset", "2");
      yield* play.expect(option("Solana")).toHaveAttribute("aria-setsize", "3");
    })
  );

  it.effect("names a group's list by its heading", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ListRowCases.group);

      yield* play
        .expect(HtmlLocator.role("list", { name: "Positions" }))
        .toExist();
      yield* play.expect(HtmlLocator.role("listitem")).toHaveCount(3);
    })
  );

  it.effect(
    "puts a detail's copy button beside the row, outside its control",
    () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.fromCase(ListRowCases.withDetails);

        yield* play
          .expect(HtmlLocator.role("button", { name: "Copy address" }))
          .toExist();
      })
  );
});
