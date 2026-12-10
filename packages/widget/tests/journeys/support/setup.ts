/** Setup for both journey projects (the old `tests/utils/setup.browser.ts`). */
import { beforeEach, expect, vi } from "vitest";

import { focusedElement } from "./focus.ts";
import { movePointerOffPage } from "./pointer.ts";

const ignoredConsoleMessages = [
  "All fibers interrupted without error",
  "Lit is in dev mode",
];

const getConsoleMessage = (arg: unknown) => {
  if (arg instanceof Error) {
    return `${arg.name}: ${arg.message}`;
  }

  return typeof arg === "string" ? arg : "";
};

const isIgnoredConsoleNoise = (args: ReadonlyArray<unknown>) =>
  args.some((arg) => {
    const message = getConsoleMessage(arg);

    return ignoredConsoleMessages.some((ignored) => message.includes(ignored));
  });

const silenceConsoleNoise = (method: "error" | "log" | "warn") => {
  const original = console[method].bind(console);

  vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
    if (isIgnoredConsoleNoise(args)) {
      return;
    }

    original(...args);
  });
};

silenceConsoleNoise("error");
silenceConsoleNoise("log");
silenceConsoleNoise("warn");

// The pointer stays wherever the last test left it, across test files too;
// a Widget mounted under it renders hovered and then changes as hover is
// re-evaluated. Each test starts with the pointer off the page.
beforeEach(movePointerOffPage);

// `toHaveFocus` compares with `document.activeElement`, which stops at the
// shadow host of `<yield-widget>`: the journeys ask whether the element has
// focus wherever it is, which is the same question for the legacy root.
expect.extend({
  toHaveFocus(received: Element) {
    const pass = focusedElement() === received;
    return {
      pass,
      message: () =>
        pass
          ? "expected element not to have focus"
          : `expected element to have focus; focus is on ${String(
              focusedElement()?.outerHTML.slice(0, 120)
            )}`,
    };
  },
});
