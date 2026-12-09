import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { providerLogo } from "../../../src/ui/case-images.ts";
import { CompleteSummaryCases } from "../../../src/ui/patterns/summaries.cases.ts";
import { mountCase } from "../../support/mount-view.ts";

const step = <A>(f: () => Promise<A>) => Effect.promise(f);

const markOf = (root: Element) => {
  const mark = root.querySelector('[data-testid="complete-mark"]');
  if (mark === null) throw new Error("Expected the mark");
  return mark;
};

describe("CompleteSummary's mark", () => {
  it.live("gives way to the provider's logo when the token's fails", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(CompleteSummaryCases.providerMarkFallback);

      yield* step(() =>
        expect
          .poll(() => markOf(root).querySelector("img")?.getAttribute("src"))
          .toBe(providerLogo)
      );
    })
  );

  it.live("shows the plain check when every logo fails", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(CompleteSummaryCases.checkMarkFallback);

      yield* step(() =>
        expect.poll(() => markOf(root).querySelector("img")).toBeNull()
      );
      expect(markOf(root).querySelector("svg")).not.toBeNull();
    })
  );
});
