import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";
import { vi } from "vitest";
import { userEvent } from "vitest/browser";

import { defaultPlaygroundSetup } from "../../playground/playground-setup.ts";
import { HostWallet, Playground } from "../../playground/playground.ts";
import { defineYieldWidget } from "../../src/app/element/define.ts";
import { network } from "../mocks/network.ts";

const pageUrl = window.location.href;

beforeAll(() => {
  network.enable();
  defineYieldWidget();
});

afterAll(() => {
  network.disable();
  // The playground keeps its setup in the page link.
  window.history.replaceState(null, "", pageUrl);
});

/** Mounts the playground on the default setup, in element mode. */
const mountPlayground = Effect.gen(function* () {
  const container = document.createElement("div");
  document.body.append(container);
  yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
  yield* Layer.build(
    BrowserHost.mount(
      Playground,
      {
        setup: defaultPlaygroundSetup,
        connection: {
          apiKey: "key",
          baseUrl: "",
          yieldsApiUrl: "",
          borrowApiUrl: "",
        },
        envApiKey: undefined,
        mode: "element",
        startError: null,
        hostWallet: undefined,
      },
      container
    ).pipe(Layer.provide(HostWallet.layer(undefined)))
  );
  const widget = yield* Effect.promise(() =>
    vi.waitFor(() => {
      const element = container.querySelector("yield-widget");
      if (!element?.shadowRoot?.querySelector("[data-sk-root]")) {
        throw new Error("The widget has not rendered yet");
      }
      return element;
    })
  );
  const field = <E extends Element>(selector: string) =>
    container.querySelector<E>(`.pg-panel ${selector}`)!;
  return { container, widget, field };
});

const waitFor = (assertion: () => void) =>
  Effect.promise(() => vi.waitFor(assertion));

describe("Playground", () => {
  it.live("applies a panel change to the mounted widget live", () =>
    Effect.gen(function* () {
      const { container, field, widget } = yield* mountPlayground;
      const root = () => widget.shadowRoot!.querySelector("[data-sk-root]");
      expect(widget.layout).toBe("dashboard");

      yield* Effect.promise(() =>
        userEvent.click(container.querySelector(".pg-toolbar .pg-primary")!)
      );
      yield* Effect.promise(() =>
        userEvent.selectOptions(field("select[name=language]"), "fr")
      );

      yield* waitFor(() => expect(root()?.getAttribute("lang")).toBe("fr"));
      // The same Widget Instance, updated in place.
      expect(container.querySelector("yield-widget")).toBe(widget);
      expect(widget.language).toBe("fr");
      // The element mounted with the whole setup and took the change cleanly.
      expect(
        container.querySelector(".pg-log [data-event^=yield-config-]")
      ).toBeNull();
      expect(
        new URLSearchParams(window.location.search).get("playground")
      ).toContain('"language":"fr"');
    }).pipe(Effect.scoped)
  );

  it.live("logs the yield-config-* events of bad input", () =>
    Effect.gen(function* () {
      const { container, field } = yield* mountPlayground;

      yield* Effect.promise(() =>
        userEvent.click(container.querySelector(".pg-toolbar .pg-primary")!)
      );
      const appearance = field<HTMLTextAreaElement>(
        "textarea[name=appearance]"
      );
      yield* Effect.promise(async () => {
        await userEvent.clear(appearance);
        await userEvent.type(appearance, '{{"colorScheme":"purple"}');
        await userEvent.tab();
      });

      yield* waitFor(() =>
        expect(
          container.querySelector(".pg-log [data-event^=yield-config-]")
            ?.textContent
        ).toContain("colorScheme")
      );
    }).pipe(Effect.scoped)
  );
});
