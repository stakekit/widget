import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";
import { vi } from "vitest";
import { userEvent } from "vitest/browser";

import { Gallery } from "../../playground/gallery/gallery.ts";
import { designSystemCases } from "../../src/ui/cases.ts";

const mountGallery = Effect.gen(function* () {
  const container = document.createElement("div");
  document.body.append(container);
  yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
  yield* Layer.build(BrowserHost.mount(Gallery, {}, container));
  return container;
});

/**
 * The theme roots the gallery mounted its Cases in, each in its own frame,
 * once all are there.
 */
const themeRoots = (container: Element) =>
  Effect.promise(() =>
    vi.waitFor(() => {
      const roots = [
        ...container.querySelectorAll<HTMLIFrameElement>(".pg-case"),
      ].flatMap((frame) => {
        const root = frame.contentDocument
          ?.querySelector(".pg-case-host")
          ?.shadowRoot?.querySelector("[data-sk-root]");
        return root?.firstElementChild ? [root] : [];
      });
      if (roots.length !== designSystemCases.length) {
        throw new Error(`${String(roots.length)} Cases mounted`);
      }
      return roots;
    })
  );

describe("The ?gallery page", () => {
  it.effect("shows every Design System Case styled, in the theme picked", () =>
    Effect.gen(function* () {
      const container = yield* mountGallery;
      const [first] = yield* themeRoots(container);

      expect(getComputedStyle(first!).colorScheme).toBe("light");
      expect(getComputedStyle(first!).fontSize).toBe("14px");

      yield* Effect.promise(() =>
        userEvent.selectOptions(
          container.querySelector("select")!,
          "default dark"
        )
      );
      const [darkFirst] = yield* themeRoots(container);

      expect(getComputedStyle(darkFirst!).colorScheme).toBe("dark");
    })
  );
});
