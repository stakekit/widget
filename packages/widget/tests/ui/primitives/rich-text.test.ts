import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { RichTextCases } from "../../../src/ui/primitives/rich-text.cases.ts";

const paragraph = Locator.tag("p");

layer(TestHost.layer(), { buildPerTest: true })("RichText", (it) => {
  it.effect("draws a tag as the part its caller names", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(RichTextCases.link);
      const link = HtmlLocator.role("link", { name: /^Terms of Use/u });

      yield* play
        .expect(link)
        .toHaveAttribute("href", "https://docs.yield.xyz/docs/terms-of-use");
      yield* play
        .expect(paragraph)
        .toHaveText(/^By staking you accept the Terms of Use.*\.$/u);
    })
  );

  it.effect("hands a part its plain text, such as a URL", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(RichTextCases.linkFromText);

      yield* play
        .expect(HtmlLocator.role("link", { name: /^https:\/\/yield\.xyz\//u }))
        .toHaveAttribute("href", "https://yield.xyz/");
    })
  );

  it.effect("draws emphasis and a line break", () =>
    Effect.gen(function* () {
      const emphasis = yield* HtmlPlay.fromCase(RichTextCases.emphasis);
      yield* emphasis.expect(Locator.tag("strong")).toHaveText("4.2%");
      yield* emphasis.expect(Locator.tag("mark")).toHaveText("100 ETH");
      yield* emphasis
        .expect(paragraph)
        .toHaveText("Stake 100 ETH and earn 4.2% a year.");

      const lines = yield* HtmlPlay.fromCase(RichTextCases.lineBreak);
      yield* lines
        .expect(Locator.inside(paragraph, Locator.tag("br")))
        .toHaveCount(1);
    })
  );

  it.effect("draws nested tags inside one another", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(RichTextCases.nested);

      yield* play
        .expect(Locator.inside(Locator.tag("a"), Locator.tag("strong")))
        .toHaveText("staking");
    })
  );

  it.effect("shows unnamed, stray and unclosed tags as text", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(RichTextCases.unknownTags);

      yield* play
        .expect(paragraph)
        .toHaveText("A quiet word, a stray </bold> and an open <bold>tag");
    })
  );
});
