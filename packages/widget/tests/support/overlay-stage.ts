import { Effect } from "effect";
import { BrowserCase } from "effect/ui/html/testing";
import type { Case } from "effect/ui/testing";

import { shadowSheet } from "../../src/app/element/stylesheets.ts";
import { escapeGuard } from "../../src/app/element/yield-widget-element.ts";
import { caseThemeRoot } from "../../src/ui/cases.ts";
import { makeOverlayStack, OverlayStack } from "../../src/ui/composition.ts";
import { defaultTheme } from "./mount-view.ts";

/**
 * Mounts a popup's Case as `<yield-widget>` holds it: in a theme root inside
 * an open shadow root under `parent` (the page's body unless given), over
 * one overlay stack, with the element's window-capture Escape guard on the
 * shadow host. Removed when the test's scope closes.
 */
export const mountOverlayCase = (
  c: Case.Case<Case.AnyComponent>,
  parent: Element = document.body
) =>
  Effect.gen(function* () {
    const stack = makeOverlayStack();
    const host = yield* Effect.acquireRelease(
      Effect.sync(() => {
        const element = document.createElement("div");
        parent.append(element);
        return element;
      }),
      (element) => Effect.sync(() => element.remove())
    );
    const shadow = host.attachShadow({ mode: "open" });
    shadow.adoptedStyleSheets = [shadowSheet(document)];
    const root = caseThemeRoot(shadow, defaultTheme);
    const guard = escapeGuard(host, stack);
    yield* Effect.acquireRelease(
      Effect.sync(() => window.addEventListener("keydown", guard, true)),
      () =>
        Effect.sync(() => window.removeEventListener("keydown", guard, true))
    );
    // The Case's own stack gives way to this one, the guard's.
    const { layer: _ownStack, ...withoutStack } = c;
    yield* BrowserCase.mount(withoutStack, root).pipe(
      Effect.provideService(OverlayStack, stack)
    );
    return { host, root, shadow, stack };
  });

export { focusedElement } from "../journeys/support/focus.ts";

/** A browser step, such as a user event or a polled assertion, as an Effect. */
export const step = <A>(run: () => Promise<A>) => Effect.promise(run);
