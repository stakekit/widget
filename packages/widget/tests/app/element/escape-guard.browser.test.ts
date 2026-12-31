import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber, Stream } from "effect";
import { vi } from "vitest";

import { escapeGuard } from "../../../src/app/element/yield-widget-element.ts";
import { makeOverlayStack } from "../../../src/ui/composition.ts";

/** Presses Escape: false once a listener cancelled the browser's own action. */
const press = (target: Element, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
      cancelable: true,
      ...init,
    })
  );

/**
 * A host element with a control in its open shadow root, the guard on the
 * window, and a host listener on the document, as a host dialog closing on
 * Escape has; all removed when the test's scope closes.
 */
const setup = Effect.acquireRelease(
  Effect.sync(() => {
    const host = document.createElement("div");
    const control = document.createElement("button");
    const outside = document.createElement("button");
    host.attachShadow({ mode: "open" }).append(control);
    document.body.append(host, outside);
    const overlays = makeOverlayStack();
    const guard = escapeGuard(host, overlays);
    const hostListener = vi.fn();
    window.addEventListener("keydown", guard, { capture: true });
    document.addEventListener("keydown", hostListener);
    return { host, control, outside, overlays, guard, hostListener };
  }),
  ({ host, outside, guard, hostListener }) =>
    Effect.sync(() => {
      window.removeEventListener("keydown", guard, { capture: true });
      document.removeEventListener("keydown", hostListener);
      host.remove();
      outside.remove();
    })
);

describe("the element's Escape guard", () => {
  it.effect("lets Escape through while no popup is open", () =>
    Effect.gen(function* () {
      const { control, hostListener } = yield* setup;
      assert.isTrue(press(control));
      assert.strictEqual(hostListener.mock.calls.length, 1);
    }).pipe(Effect.scoped)
  );

  it.effect("keeps Escape from the host and closes the topmost popup", () =>
    Effect.gen(function* () {
      const { control, overlays, hostListener } = yield* setup;
      const escaped = yield* overlays
        .register()
        .pipe(Stream.take(1), Stream.runDrain, Effect.forkChild);
      yield* Effect.yieldNow;
      assert.isTrue(overlays.isOpen());

      // The browser would close a native dialog around the widget.
      assert.isFalse(press(control));

      assert.strictEqual(hostListener.mock.calls.length, 0);
      yield* Fiber.join(escaped);
      assert.isFalse(overlays.isOpen());
    }).pipe(Effect.scoped)
  );

  it.effect.each([
    ["during a composition", { isComposing: true }],
    // Safari sends it once the composition has ended.
    ["that ends a composition in Safari", { keyCode: 229 }],
  ] as const)("leaves an Escape %s to the input method", ([, init]) =>
    Effect.gen(function* () {
      const { control, overlays } = yield* setup;
      yield* overlays.register().pipe(Stream.runDrain, Effect.forkChild);
      yield* Effect.yieldNow;

      // The guard cancels each Escape it closes a popup with.
      assert.isTrue(press(control, init));
    }).pipe(Effect.scoped)
  );

  it.effect("lets an Escape from outside the widget through", () =>
    Effect.gen(function* () {
      const { outside, overlays, hostListener } = yield* setup;
      yield* overlays.register().pipe(Stream.runDrain, Effect.forkChild);
      yield* Effect.yieldNow;

      press(outside);

      assert.strictEqual(hostListener.mock.calls.length, 1);
    }).pipe(Effect.scoped)
  );

  it.effect(
    "clears a search field inside a popup before a host dialog hears Escape",
    () =>
      Effect.gen(function* () {
        const { host, overlays } = yield* setup;
        // As Effect UI delivers it: a capture listener on the root's
        // container, inside the shadow root.
        const container = document.createElement("div");
        const search = document.createElement("input");
        search.type = "search";
        search.value = "usdc";
        container.append(search);
        host.shadowRoot?.append(container);
        container.addEventListener(
          "keydown",
          (event) => {
            if (event.key !== "Escape" || search.value === "") return;
            event.preventDefault();
            search.value = "";
          },
          true
        );
        // A Radix dialog listens on the document in the capture phase.
        const hostDialog = vi.fn();
        document.addEventListener("keydown", hostDialog, true);
        yield* Effect.addFinalizer(() =>
          Effect.sync(() =>
            document.removeEventListener("keydown", hostDialog, true)
          )
        );
        yield* overlays.register().pipe(Stream.runDrain, Effect.forkChild);
        yield* Effect.yieldNow;

        const escape = new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          composed: true,
          cancelable: true,
        });
        search.dispatchEvent(escape);

        assert.strictEqual(search.value, "");
        assert.isTrue(escape.defaultPrevented);
        assert.strictEqual(hostDialog.mock.calls.length, 0);
        assert.isTrue(overlays.isOpen());
      }).pipe(Effect.scoped)
  );
});
