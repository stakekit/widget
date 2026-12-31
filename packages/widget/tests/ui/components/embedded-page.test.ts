import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { EmbeddedPageCases } from "../../../src/ui/components/embedded-page.cases.ts";

layer(TestHost.layer(), { buildPerTest: true })("EmbeddedPage", (it) => {
  it.effect("is a titled frame that shares only this site's origin", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(EmbeddedPageCases.default);

      yield* play.expect(Locator.testId("frame")).toHaveAttributes({
        title: "Verification",
        src: "about:blank",
        referrerpolicy: "strict-origin-when-cross-origin",
      });
    })
  );
});
