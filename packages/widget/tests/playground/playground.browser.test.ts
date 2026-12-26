import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";
import { vi } from "vitest";
import { userEvent } from "vitest/browser";

import {
  defaultPlaygroundSetup,
  type PlaygroundSetup,
} from "../../playground/playground-setup.ts";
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

/**
 * Mounts the playground in element mode, on the default setup with its event
 * log shown unless a setup is given.
 */
const mountPlayground = (
  setup: PlaygroundSetup = { ...defaultPlaygroundSetup, eventLog: true }
) =>
  Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    yield* Layer.build(
      BrowserHost.mount(
        Playground,
        {
          setup,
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
  it.live("shows the event log only once it is turned on", () =>
    Effect.gen(function* () {
      const { container } = yield* mountPlayground(defaultPlaygroundSetup);
      expect(container.querySelector(".pg-log")).toBeNull();
      expect(container.querySelector("[slot=footer]")).toBeNull();

      yield* Effect.promise(() =>
        userEvent.click(container.querySelector(".pg-toolbar .pg-primary")!)
      );
      const toggle = [
        ...container.querySelectorAll<HTMLLabelElement>(".pg-panel label"),
      ].find((label) => label.textContent?.includes("event log"));
      yield* Effect.promise(() => userEvent.click(toggle!));

      yield* waitFor(() =>
        expect(container.querySelector(".pg-log")).not.toBeNull()
      );
    }).pipe(Effect.scoped)
  );

  it.live("applies a panel change to the mounted widget live", () =>
    Effect.gen(function* () {
      const { container, field, widget } = yield* mountPlayground();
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
      const { container, field } = yield* mountPlayground();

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
