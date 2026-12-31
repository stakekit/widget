import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ExternalLinkCases } from "../../../src/ui/components/external-link.cases.ts";

layer(TestHost.layer(), { buildPerTest: true })("ExternalLink", (it) => {
  it.effect("opens a new tab without access to this page, and says so", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ExternalLinkCases.inline);
      const link = HtmlLocator.role("link", {
        name: "View on Etherscan opens in a new tab",
      });

      yield* play.expect(link).toHaveAttribute("target", "_blank");
      yield* play.expect(link).toHaveAttribute("rel", "noopener noreferrer");
    })
  );

  it.effect("sends its message as it opens", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ExternalLinkCases.recordsVisit);

      yield* play.click(
        HtmlLocator.role("link", {
          name: "View on Etherscan opens in a new tab",
        })
      );
      yield* play.expect(Locator.text("Visited")).toExist();
    })
  );
});
