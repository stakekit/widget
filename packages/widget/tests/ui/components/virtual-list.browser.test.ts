import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { VirtualListCases } from "../../../src/ui/components/virtual-list.cases.ts";
import { frames, rowsCover, settles } from "../../support/list-rows.ts";
import { byTestId, mountCase } from "../../support/mount-view.ts";
import { focusedElement, step } from "../../support/overlay-stage.ts";

const region = (root: Element, name: string) => {
  const element = root.querySelector<HTMLElement>(
    `[role="region"][aria-label="${name}"]`
  );
  if (element === null) throw new Error(`No ${name} region`);
  return element;
};

const pressed = (root: Element) =>
  root.querySelector('[data-testid="pressed"]')?.textContent;

const rendered = (root: Element) =>
  [...root.querySelectorAll('[role="listitem"]')].map((row) => row.textContent);

describe("VirtualList", () => {
  it.live(
    "renders the rows in view, is a Tab stop and loads more at its end",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(VirtualListCases.items);
        const list = region(root, "Validators");
        expect(list.getAttribute("tabindex")).toBe("0");
        yield* step(() =>
          expect.poll(() => rendered(root).length).toBeGreaterThan(5)
        );
        expect(rendered(root).length).toBeLessThan(60);
        expect(rendered(root)[0]).toBe("Validator 1");

        yield* step(() => userEvent.tab());
        expect(focusedElement()).toBe(list);
        list.scrollTop = list.scrollHeight;
        yield* step(() =>
          expect.poll(() => rendered(root).at(-1)).toBe("Validator 500")
        );
        yield* step(() =>
          expect
            .poll(
              () => root.querySelector("[data-testid=pressed]")?.textContent
            )
            .toBe("end")
        );
      })
  );

  it.live(
    "keeps the current group's title at the top while its items scroll",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(VirtualListCases.stickyGroups);
        const list = region(root, "Yields");
        yield* step(() =>
          expect.poll(() => list.getAttribute("tabindex")).toBe("0")
        );

        list.scrollTop = 44 * 50;
        yield* step(() =>
          expect
            .poll(() => {
              const top = list.getBoundingClientRect().top;
              const hit = root.ownerDocument.defaultView
                ? (list.getRootNode() as ShadowRoot).elementFromPoint(
                    list.getBoundingClientRect().left + 20,
                    top + 10
                  )
                : null;
              return hit?.textContent ?? null;
            })
            // The title, with its caption, not a row such as "Solana 9".
            .toMatch(/^Solana(?! \d)/u)
        );
      })
  );

  it.live(
    "with sticky group titles, stays where it is scrolled with its rows in view",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(VirtualListCases.stickyGroups);
        const list = region(root, "Yields");
        yield* step(() =>
          expect.poll(() => list.getAttribute("tabindex")).toBe("0")
        );
        // Scrolled a step at a time, as a wheel does, through every group:
        // each step stays put, rows fill the list's box, and the list
        // settles rather than drawing again and again.
        const end = list.scrollHeight - list.clientHeight;
        const landed: Array<readonly [number, number, number, boolean]> = [];
        for (let top = 100; top < end; top += 100) {
          list.scrollTop = top;
          yield* step(() => frames(3));
          const rested = yield* step(() => settles(list));
          landed.push([
            top,
            Math.round(list.scrollTop),
            rowsCover(list),
            rested,
          ]);
        }
        expect(landed).toEqual(landed.map(([top]) => [top, top, 1, true]));
      })
  );

  it.live("names its spinner while more load", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(VirtualListCases.loadingMore);

      yield* step(() =>
        expect
          .poll(() =>
            root.querySelector('[role="status"]')?.getAttribute("aria-label")
          )
          .toBe("Loading more")
      );
    })
  );

  it.live(
    "asks again when a page added no rows and the end is still in view, but not once one fails",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(VirtualListCases.emptyPages);
        yield* step(() => expect.poll(() => pressed(root)).toBe("end"));

        yield* step(() => userEvent.click(byTestId(root, "loaded")));
        yield* step(() =>
          expect.poll(() => pressed(root)).toBe("end, loaded, end")
        );

        yield* step(() => userEvent.click(byTestId(root, "failed")));
        yield* Effect.sleep("300 millis");
        expect(pressed(root)).toBe("end, loaded, end, failed");
      })
  );

  it.live("as a listbox leaves the keyboard to its owner", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(VirtualListCases.listbox);
      const listbox = root.querySelector<HTMLElement>('[role="listbox"]');

      expect(listbox?.getAttribute("aria-label")).toBe("Tokens");
      expect(listbox?.id).toBe("tokens");
      expect(listbox?.parentElement?.getAttribute("tabindex")).toBe("-1");
      expect(root.querySelector('[role="region"]')).toBeNull();
      yield* step(() =>
        expect
          .poll(() =>
            root
              .querySelector('[aria-selected="true"]')
              ?.textContent?.startsWith("Ethereum 2")
          )
          .toBe(true)
      );
      yield* step(() => userEvent.tab());
      expect(listbox?.contains(focusedElement())).toBe(false);
    })
  );

  it.live(
    "as a listbox draws each option's actions over it from outside, as it scrolls",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(VirtualListCases.listboxActions);
        const listbox = root.querySelector<HTMLElement>('[role="listbox"]');
        const scroller = listbox?.parentElement;
        if (listbox == null || scroller == null) throw new Error("No list");
        const options = () => [
          ...listbox.querySelectorAll<HTMLElement>('[role="option"]'),
        ];
        const buttons = () => [
          ...root.querySelectorAll<HTMLElement>(
            'button[aria-label="Copy address"]'
          ),
        ];
        // The options whose copy button is not drawn over the room the
        // option keeps for it, by its address.
        const misplaced = () =>
          options().flatMap((option) => {
            const room = option.querySelector("[aria-hidden]:has(svg)");
            const button = buttons().find((candidate) =>
              candidate.closest(`[data-row-key="${option.dataset["key"]}"]`)
            );
            if (room === null || button === undefined) return [option.id];
            const [at, kept] = [button, room].map((element) =>
              element.getBoundingClientRect()
            );
            const off =
              Math.abs((at?.left ?? 0) - (kept?.left ?? 1)) +
              Math.abs((at?.top ?? 0) - (kept?.top ?? 1));
            return off < 1 ? [] : [option.id];
          });
        yield* step(() =>
          expect.poll(() => options().length).toBeGreaterThan(3)
        );
        yield* step(() => expect.poll(misplaced).toEqual([]));
        expect(listbox.querySelectorAll("button")).toHaveLength(0);
        expect(buttons()).toHaveLength(options().length);

        scroller.scrollTop = 1500;
        yield* step(() => frames(3));
        yield* step(() => settles(scroller));
        expect(options()[0]?.textContent).not.toMatch(/^Validator 1Address/);
        yield* step(() => expect.poll(misplaced).toEqual([]));
        expect(buttons()).toHaveLength(options().length);
      })
  );

  it.live(
    "as a listbox keeps its group titles out of the options, which name their group",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(VirtualListCases.listbox);
        const options = () => [...root.querySelectorAll('[role="option"]')];
        yield* step(() =>
          expect.poll(() => options().length).toBeGreaterThan(5)
        );

        // Only the items are options; the titles are shown, not announced
        // as a row of the list, and each option names its group instead.
        for (const option of options()) {
          const [, group] =
            option.textContent?.match(/^(Ethereum|Solana) \d+/u) ?? [];
          const description = option.getAttribute("aria-describedby");
          expect(
            description === null
              ? null
              : (option.getRootNode() as ShadowRoot).getElementById(description)
                  ?.textContent
          ).toBe(group);
        }
        const title = [...root.querySelectorAll("[data-index]")].find(
          (row) => row.textContent === "Ethereum"
        );
        expect(title?.getAttribute("aria-hidden")).toBe("true");

        // Placed among the options alone, over both groups' titles.
        const place = (name: string) => {
          const option = options().find(
            (each) => each.textContent?.startsWith(name) === true
          );
          return [
            option?.getAttribute("aria-posinset"),
            option?.getAttribute("aria-setsize"),
          ];
        };
        expect(place("Ethereum 1")).toEqual(["1", "40"]);
        const scroller = root.querySelector('[role="listbox"]')?.parentElement;
        if (scroller == null) throw new Error("No list");
        scroller.scrollTop = scroller.scrollHeight;
        yield* step(() =>
          expect.poll(() => place("Solana 20")).toEqual(["40", "40"])
        );
      })
  );
});
