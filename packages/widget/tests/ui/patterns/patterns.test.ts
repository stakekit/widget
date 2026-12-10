import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ListSkeletonCases } from "../../../src/ui/patterns/list-skeleton.cases.ts";
import { PageHeaderBackCases } from "../../../src/ui/patterns/page-header.cases.ts";
import { StandInCases } from "../../../src/ui/patterns/stand-in.cases.ts";
import {
  EmptyStateActionCases,
  ErrorStateCases,
} from "../../../src/ui/patterns/state-message.cases.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const apy = HtmlLocator.role("heading", { name: "4.21% APY" });

layer(TestHost.layer(), { buildPerTest: true })("Patterns", (it) => {
  it.effect("PageHeader sends its back press and heads the page", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(PageHeaderBackCases.breadcrumb);

      yield* play
        .expect(
          HtmlLocator.role("heading", { name: "Positions / Lido staked ETH" })
        )
        .toExist();
      yield* play.click(button("Back"));
      yield* play.expect(Locator.text("Back pressed: 1")).toExist();
      yield* play.expect(Locator.testId("back")).toExist();
    })
  );

  it.effect("EmptyState sends its action and its secondary action", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(EmptyStateActionCases.default);

      yield* play.click(button("Start earning"));
      yield* play.click(button("Learn more"));
      yield* play.expect(Locator.text("Pressed: 11")).toExist();
      yield* play
        .expect(HtmlLocator.role("heading", { name: "No positions yet" }))
        .toExist();
    })
  );

  it.effect("ErrorState is announced and sends its retry", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ErrorStateCases.default);

      yield* play.expect(HtmlLocator.role("alert")).toExist();
      yield* play.click(button("Try again"));
      yield* play.expect(Locator.text("Retries: 1")).toExist();
    })
  );

  it.effect("ErrorState's retry is busy while it runs", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ErrorStateCases.retrying);

      yield* play.expect(button("Try again")).toBeDisabled();
      yield* play
        .expect(button("Try again"))
        .toHaveAttribute("aria-busy", "true");
    })
  );

  it.effect("ListSkeleton says what is loading and is busy", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ListSkeletonCases.threeRows);

      yield* play
        .expect(Locator.testId("loading"))
        .toHaveAttribute("aria-busy", "true");
      yield* play
        .expect(HtmlLocator.role("status"))
        .toHaveText("Loading activity");
    })
  );

  it.effect("StandIn hides its content until it settles", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(StandInCases.settling);

      yield* play
        .expect(Locator.testId("content"))
        .toHaveAttribute("aria-hidden", "true");
      yield* play.expect(Locator.testId("stand-in")).toExist();
      yield* play.expect(apy).toBeAbsent();

      yield* play.click(button("Settle"));
      yield* play.expect(Locator.testId("stand-in")).toBeAbsent();
      yield* play.expect(apy).toExist();
    })
  );
});
