import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import {
  CompleteSummaryCases,
  CompleteSummaryOpenCases,
  FlowStepsCases,
  PositionSummaryCases,
  ReviewSummaryCases,
} from "../../../src/ui/patterns/summaries.cases.ts";

const heading = (name: string, level: number) =>
  HtmlLocator.role("heading", { name, level });

layer(TestHost.layer(), { buildPerTest: true })("Summaries", (it) => {
  it.effect("PositionSummary pairs each figure with its term", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(
        PositionSummaryCases.withMetricsAndGauge
      );

      yield* play
        .expect(Locator.inside(Locator.tag("dl"), Locator.text("Debt")))
        .toExist();
      yield* play
        .expect(Locator.inside(Locator.tag("dl"), Locator.text("$2,100.00")))
        .toExist();
      yield* play.expect(HtmlLocator.role("meter")).toExist();
    })
  );

  it.effect("PositionSummary is busy while it loads", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(PositionSummaryCases.loading);

      yield* play.expect(Locator.attr("aria-busy", "true")).toExist();
    })
  );

  it.effect("ReviewSummary heads its fees one level under its title", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ReviewSummaryCases.default);

      yield* play.expect(heading("Stake", 2)).toExist();
      yield* play.expect(heading("Fees", 3)).toExist();
      yield* play.expect(Locator.text("0.0003 ETH ($0.52)")).toExist();
    })
  );

  it.effect("ReviewSummary's fees are busy while one loads", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ReviewSummaryCases.loadingOneFee);

      yield* play.expect(Locator.attr("aria-busy", "true")).toExist();
      yield* play.expect(Locator.text("10%")).toExist();
    })
  );

  it.effect("FlowSteps counts confirmed steps and links a sent one", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(FlowStepsCases.sentWithHash);

      yield* play.expect(Locator.text("1 of 2 confirmed")).toExist();
      yield* play
        .expect(HtmlLocator.role("list", { name: "Transaction progress" }))
        .toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: /View on explorer/ }))
        .toHaveAttribute("href", "https://etherscan.io/tx/0x1");
    })
  );

  it.effect("FlowSteps asks to check the wallet while it signs", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(FlowStepsCases.awaitingSignature);

      yield* play
        .expect(Locator.testId("flow-steps-signature-prompt"))
        .toHaveText(/Approve the Stake transaction in Keplr/);
    })
  );

  it.effect(
    "CompleteSummary lists its transactions and reports a link opening",
    () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.fromCase(
          CompleteSummaryOpenCases.opensTransaction
        );

        yield* play
          .expect(HtmlLocator.role("list", { name: "Transactions" }))
          .toExist();
        yield* play.click(
          HtmlLocator.role("link", {
            name: /View Stake transaction, 0x34…cdef/,
          })
        );
        yield* play.expect(Locator.text("Opened 1")).toExist();
      })
  );

  it.effect("CompleteSummary shows the position it left", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CompleteSummaryCases.withPosition);

      yield* play
        .expect(Locator.testId("complete-position"))
        .toHaveText(/100 USDC/);
      yield* play.expect(Locator.text("4.2 USDC ($4.20)")).toExist();
    })
  );
});
