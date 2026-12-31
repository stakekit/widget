/**
 * The Design System's popups inside a host's own modal dialog (Radix and
 * Base UI), mounted as `<yield-widget>` holds them, with the element's Escape
 * guard: Escape closes the topmost popup of the Widget first and the host's
 * dialog only once none is open; focus and presses stay inside the Widget's
 * popups and never close the host's dialog. The journey
 * `overlays-in-host-dialogs` runs the same on the whole Widget (17).
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { ModalCases } from "../../../src/ui/components/modal.cases.ts";
import { SelectCases } from "../../../src/ui/components/select.cases.ts";
import { TooltipCases } from "../../../src/ui/components/tooltip.cases.ts";
import {
  hostDialogLibraries,
  renderHostDialog,
} from "../../journeys/support/react-hosts/host-dialogs.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const hostDialog = () => document.querySelector("[data-host-dialog]");

/** A host dialog holding the Widget's mount, closed with the test. */
const openHostDialog = (library: (typeof hostDialogLibraries)[number]) =>
  Effect.gen(function* () {
    const closes: Array<boolean> = [];
    yield* Effect.acquireRelease(
      Effect.promise(() =>
        renderHostDialog(library, (open) => {
          closes.push(open);
        })
      ),
      (host) => Effect.promise(() => host.unmount())
    );
    yield* step(() =>
      expect
        .poll(() => document.querySelector("[data-widget-mount]"))
        .not.toBeNull()
    );
    const mount = document.querySelector("[data-widget-mount]");
    if (mount === null) throw new Error("No Widget mount");
    return { mount, closes };
  });

const byTestId = (shadow: ShadowRoot, testId: string) => {
  const element = shadow.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`
  );
  if (element === null) throw new Error(`No ${testId}`);
  return element;
};

const listShown = (shadow: ShadowRoot) =>
  shadow.querySelector<HTMLElement>('[role="listbox"]')?.checkVisibility() ===
  true;

const dialogOf = (shadow: ShadowRoot) =>
  shadow.querySelector<HTMLElement>('[role="dialog"]');

/**
 * A host's native layer around the Widget's mount, which the browser itself
 * closes on Escape, removed with the test.
 */
const openNativeHost = (kind: "modal dialog" | "auto popover") =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const mount = document.createElement("div");
      if (kind === "modal dialog") {
        const dialog = document.createElement("dialog");
        dialog.append(mount);
        document.body.append(dialog);
        dialog.showModal();
        return { host: dialog, mount, isOpen: () => dialog.open };
      }
      const popover = document.createElement("div");
      popover.popover = "auto";
      popover.append(mount);
      document.body.append(popover);
      popover.showPopover();
      return {
        host: popover,
        mount,
        isOpen: () => popover.matches(":popover-open"),
      };
    }),
    ({ host }) => Effect.sync(() => host.remove())
  );

describe.each(["modal dialog", "auto popover"] as const)(
  "Popups inside a host's native %s",
  (kind) => {
    it.live("closes a Select, then the host on Escape", () =>
      Effect.gen(function* () {
        const { mount, isOpen } = yield* openNativeHost(kind);
        const { shadow } = yield* mountOverlayCase(SelectCases.chosen, mount);

        yield* step(() => userEvent.click(byTestId(shadow, "network")));
        yield* step(() => expect.poll(() => listShown(shadow)).toBe(true));
        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => listShown(shadow)).toBe(false));
        expect(isOpen()).toBe(true);

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(isOpen).toBe(false));
      })
    );
  }
);

describe.each(hostDialogLibraries)(
  "Popups inside a host %s dialog",
  (library) => {
    it.live("keeps focus, Escape and presses inside a Select", () =>
      Effect.gen(function* () {
        const { mount, closes } = yield* openHostDialog(library);
        const { shadow } = yield* mountOverlayCase(SelectCases.chosen, mount);
        const trigger = byTestId(shadow, "network");

        yield* step(() => userEvent.click(trigger));
        yield* step(() => expect.poll(() => listShown(shadow)).toBe(true));
        const solana = [...shadow.querySelectorAll('[role="option"]')].find(
          (option) => option.textContent === "Solana"
        );
        if (!(solana instanceof HTMLElement))
          throw new Error("No Solana option");
        yield* step(() => userEvent.click(solana));
        yield* step(() => expect.poll(() => listShown(shadow)).toBe(false));
        expect(trigger.textContent).toBe("Solana");
        expect(hostDialog()).not.toBeNull();

        yield* step(() => userEvent.click(trigger));
        yield* step(() => expect.poll(() => listShown(shadow)).toBe(true));
        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => listShown(shadow)).toBe(false));
        yield* step(() => expect.poll(() => focusedElement()).toBe(trigger));
        expect(hostDialog()).not.toBeNull();
        expect(closes).toEqual([]);
      })
    );

    it.live("closes a Tooltip on Escape, the host dialog open", () =>
      Effect.gen(function* () {
        const { mount, closes } = yield* openHostDialog(library);
        const { shadow, stack } = yield* mountOverlayCase(
          TooltipCases.closed,
          mount
        );
        const trigger = byTestId(shadow, "trigger");

        trigger.focus();
        yield* step(() => userEvent.keyboard("{Shift>}{Tab}{/Shift}{Tab}"));
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(true));
        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(false));
        expect(focusedElement()).toBe(trigger);
        expect(hostDialog()).not.toBeNull();
        expect(closes).toEqual([]);
      })
    );

    it.live("traps focus in a Modal and keeps presses on it inside", () =>
      Effect.gen(function* () {
        const { mount, closes } = yield* openHostDialog(library);
        const { shadow } = yield* mountOverlayCase(ModalCases.open, mount);
        yield* step(() =>
          expect.poll(() => dialogOf(shadow)?.checkVisibility()).toBe(true)
        );
        const modal = dialogOf(shadow);

        yield* step(() =>
          expect.poll(() => modal?.contains(focusedElement())).toBe(true)
        );
        for (let presses = 0; presses < 4; presses++) {
          yield* step(() => userEvent.tab());
          expect(modal?.contains(focusedElement())).toBe(true);
        }
        const title = modal?.querySelector("h2");
        if (!(title instanceof HTMLElement)) throw new Error("No title");
        yield* step(() => userEvent.click(title));
        expect(dialogOf(shadow)).not.toBeNull();
        expect(hostDialog()).not.toBeNull();
        expect(closes).toEqual([]);
      })
    );

    it.live(
      "closes a Select, then its Modal, then the host dialog on Escape",
      () =>
        Effect.gen(function* () {
          const { mount, closes } = yield* openHostDialog(library);
          const { shadow } = yield* mountOverlayCase(
            ModalCases.withSelect,
            mount
          );
          yield* step(() =>
            expect.poll(() => dialogOf(shadow)?.checkVisibility()).toBe(true)
          );

          yield* step(() => userEvent.click(byTestId(shadow, "network")));
          yield* step(() => expect.poll(() => listShown(shadow)).toBe(true));

          yield* step(() => userEvent.keyboard("{Escape}"));
          yield* step(() => expect.poll(() => listShown(shadow)).toBe(false));
          expect(dialogOf(shadow)).not.toBeNull();
          expect(hostDialog()).not.toBeNull();

          yield* step(() => userEvent.keyboard("{Escape}"));
          yield* step(() => expect.poll(() => dialogOf(shadow)).toBeNull());
          expect(hostDialog()).not.toBeNull();
          expect(closes).toEqual([]);

          yield* step(() => userEvent.keyboard("{Escape}"));
          yield* step(() => expect.poll(() => hostDialog()).toBeNull());
          expect(closes).toEqual([false]);
        })
    );
  }
);
