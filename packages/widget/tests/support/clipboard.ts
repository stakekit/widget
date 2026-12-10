import { Effect } from "effect";
import { vi } from "vitest";

/**
 * Stands in for the page's clipboard for the test's scope, so a copy writes
 * nowhere; the stand-in's `writeText`, to read what was copied.
 */
export const stubClipboard = Effect.gen(function* () {
  const writeText = vi.fn(async (_text: string) => {});
  const clipboard = navigator.clipboard;
  yield* Effect.acquireRelease(
    Effect.sync(() =>
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText },
      })
    ),
    () =>
      Effect.sync(() =>
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: clipboard,
        })
      )
  );
  return writeText;
});
