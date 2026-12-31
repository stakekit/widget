import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { afterEach, beforeEach, expect, vi } from "vitest";

import { CopyButtonCases } from "../../../src/ui/components/copy-button.cases.ts";

const copy = HtmlLocator.role("button", { name: "Copy address" });
const writeText = vi.fn(() => Promise.resolve());

beforeEach(() => {
  writeText.mockClear();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
});
afterEach(() => vi.unstubAllGlobals());

layer(TestHost.layer(), { buildPerTest: true })("CopyButton", (it) => {
  it.effect("copies the full value and announces it for a moment", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CopyButtonCases.extraSmall);

      yield* play.click(copy);
      expect(writeText).toHaveBeenCalledWith(
        "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984"
      );
      yield* play.expect(HtmlLocator.role("status")).toHaveText("Copied");

      yield* TestClock.adjust("1500 millis");
      yield* play.expect(HtmlLocator.role("status")).toHaveText("");
    })
  );

  it.effect("restarts the moment on a second copy", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(CopyButtonCases.extraSmall);

      yield* play.click(copy);
      yield* TestClock.adjust("1000 millis");
      yield* play.click(copy);
      yield* play.expect(HtmlLocator.role("status")).toHaveText("Copied");

      yield* TestClock.adjust("1000 millis");
      yield* play.expect(HtmlLocator.role("status")).toHaveText("Copied");
      yield* TestClock.adjust("500 millis");
      yield* play.expect(HtmlLocator.role("status")).toHaveText("");
    })
  );

  it.effect("shows nothing when the clipboard refuses", () =>
    Effect.gen(function* () {
      writeText.mockImplementationOnce(() =>
        Promise.reject(new Error("denied"))
      );
      const play = yield* HtmlPlay.fromCase(CopyButtonCases.extraSmall);

      yield* play.click(copy);
      yield* play.expect(HtmlLocator.role("status")).toHaveText("");
    })
  );
});
