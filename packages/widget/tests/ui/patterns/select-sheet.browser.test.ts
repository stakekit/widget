import { afterEach, describe, expect, it } from "@effect/vitest";
import axe from "axe-core";
import { Effect } from "effect";
import { MessageLog } from "effect/ui";
import { page, userEvent } from "vitest/browser";

import { SelectSheetCases } from "../../../src/ui/patterns/select-sheet.cases.ts";
import { stubClipboard } from "../../support/clipboard.ts";
import { frames, settles } from "../../support/list-rows.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const dialog = (shadow: ShadowRoot, name: string) => {
  const found = [
    ...shadow.querySelectorAll<HTMLElement>('[role="dialog"]'),
  ].find((element) => element.textContent?.includes(name) === true);
  return found ?? null;
};

/** Whether the sheet shows: drawn, and not hidden for another surface. */
const shows = (shadow: ShadowRoot, name: string) =>
  dialog(shadow, name)?.checkVisibility({ visibilityProperty: true }) === true;

// The first frame schedules the entrance, so getAnimations() alone can be
// empty before it starts. Await the actual transition, not a polling deadline.
const waitForEntrance = (sheet: Element) =>
  Effect.promise(async (signal) => {
    while (sheet.isConnected && sheet.hasAttribute("data-starting-style")) {
      signal.throwIfAborted();
      await frames(1);
    }
    await Promise.all(
      sheet.getAnimations().map((animation) => animation.finished)
    );
    expect(sheet.isConnected).toBe(true);
  });

const byRole = (root: ParentNode, role: string, name: RegExp | string) => {
  const matches = [
    ...root.querySelectorAll<HTMLElement>(`[role="${role}"], ${role}`),
  ].filter((element) => {
    const text = (
      element.getAttribute("aria-label") ??
      element.textContent ??
      ""
    ).trim();
    return typeof name === "string" ? text === name : name.test(text);
  });
  if (matches.length !== 1)
    throw new Error(`${matches.length} ${role} elements named ${name}`);
  return matches[0] as HTMLElement;
};

const options = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled])'),
];

const searchField = (shadow: ShadowRoot) => {
  const field = shadow.querySelector<HTMLInputElement>('input[type="search"]');
  if (field === null) throw new Error("No search field");
  return field;
};

/** The option the search field's `aria-activedescendant` points at. */
const activeOption = (shadow: ShadowRoot) => {
  const id = searchField(shadow).getAttribute("aria-activedescendant");
  return id === null ? null : shadow.getElementById(id);
};

const opener = (shadow: ShadowRoot) => {
  const button = shadow.querySelector<HTMLElement>('[data-testid="opener"]');
  if (button === null) throw new Error("No opener");
  return button;
};

const visibleSheet = (shadow: ShadowRoot, name: string) =>
  Effect.gen(function* () {
    yield* step(() => expect.poll(() => shows(shadow, name)).toBe(true));
    const sheet = dialog(shadow, name);
    if (sheet === null) throw new Error(`No ${name} sheet`);
    return sheet;
  });

/** Use the keyboard: WebKit leaves a pressed button unfocused. */
const openSheet = (shadow: ShadowRoot, name = "Select a token") =>
  Effect.gen(function* () {
    opener(shadow).focus();
    yield* step(() => userEvent.keyboard("{Enter}"));
    return yield* visibleSheet(shadow, name);
  });

const picked = (shadow: ShadowRoot) =>
  shadow.querySelector('[data-testid="picked"]')?.textContent ?? "";

/** The text each `mark` in `option` holds, in order. */
const marksIn = (option: HTMLElement) =>
  Array.from(option.querySelectorAll("mark"), (mark) => mark.textContent);

/** The text of the element `element`'s `aria-describedby` points at. */
const describedBy = (shadow: ShadowRoot, element: HTMLElement) =>
  shadow.getElementById(element.getAttribute("aria-describedby") ?? "")
    ?.textContent;

/** The innermost element in `root` whose text is `text`. */
const textElement = (root: Element, text: string) => {
  const found = [...root.querySelectorAll<HTMLElement>("*")].find(
    (element) =>
      element.textContent === text &&
      [...element.children].every((child) => child.textContent !== text)
  );
  if (found === undefined) throw new Error(`No ${text}`);
  return found;
};

/**
 * Whether `element`'s outline, by its offset and width, lies inside the
 * scrolling `container`'s box.
 */
const outlineWithin = (element: HTMLElement, container: HTMLElement) => {
  const style = getComputedStyle(element);
  if (style.outlineStyle === "none") return false;
  const reach =
    Number.parseFloat(style.outlineOffset) +
    Number.parseFloat(style.outlineWidth);
  const box = element.getBoundingClientRect();
  const bounds = container.getBoundingClientRect();
  return (
    box.top - reach >= bounds.top - 0.5 &&
    box.bottom + reach <= bounds.bottom + 0.5 &&
    box.left - reach >= bounds.left - 0.5 &&
    box.right + reach <= bounds.right + 0.5
  );
};

const byRoleOrNull = (root: ParentNode, role: string, name: string) =>
  [...root.querySelectorAll<HTMLElement>(`[role="${role}"]`)].find(
    (element) => element.textContent?.trim() === name
  ) ?? null;

/** A sheet that starts open, at rest, with the region its list scrolls in. */
const openedList = (shadow: ShadowRoot, title: string) =>
  Effect.gen(function* () {
    const sheet = yield* visibleSheet(shadow, title);
    yield* waitForEntrance(sheet);
    const scroller = byRole(sheet, "listbox", "Tokens").parentElement;
    if (scroller === null) throw new Error("No scrolling region");
    yield* step(() => settles(scroller));
    return { sheet, scroller };
  });

const scrollTo = (scroller: HTMLElement, top: number) =>
  step(async () => {
    scroller.scrollTop = top;
    await frames(3);
    await settles(scroller);
  });

/** The first option in view and how far its top lies from the list's. */
const topOption = (scroller: HTMLElement) => {
  const { top } = scroller.getBoundingClientRect();
  const option = options(scroller).find(
    (each) => each.getBoundingClientRect().bottom > top + 1
  );
  return option === undefined
    ? null
    : {
        key: option.dataset["key"],
        offset: Math.round(option.getBoundingClientRect().top - top),
      };
};

const sortTrigger = (shadow: ShadowRoot) => {
  const trigger = shadow.querySelector<HTMLElement>('[data-testid="sort"]');
  if (trigger === null) throw new Error("No sort trigger");
  return trigger;
};

/** The hint a tooltip shows, if one shows: an open popover but the sheet. */
const shownHint = (shadow: ShadowRoot) =>
  [...shadow.querySelectorAll<HTMLElement>("[popover]")].find(
    (element) =>
      element.matches(":popover-open") &&
      element.querySelector('[role="dialog"]') === null
  );

afterEach(() => page.viewport(800, 900));

describe("SelectSheet", () => {
  // The Case check runs as a Case mounts, before a sheet has measured its
  // viewport and opened; this checks each sheet once it shows. A sheet that
  // starts closed opens from its opener; one that starts open takes no key,
  // as an Enter pressed into it would reach its focused close button.
  for (const [name, title, startsOpen] of [
    ["tokens", "Select a token", false],
    ["multiple", "Select validators", false],
    ["groups", "Select a validator", false],
    ["condensed", "Switch networks", true],
    ["loadError", "Select a token", true],
    ["loadingMore", "Select a token", true],
    ["groupHeaderWithLogo", "Select a market", true],
    ["copyDetail", "Select a validator", true],
    ["copyInListbox", "Select a validator", true],
    ["sortedYields", "Select a yield", true],
  ] as const) {
    it.live(`${name} has no accessibility violation once open`, () =>
      Effect.gen(function* () {
        const { host, shadow } = yield* mountOverlayCase(
          SelectSheetCases[name]
        );
        const sheet = yield* startsOpen
          ? visibleSheet(shadow, title)
          : openSheet(shadow, title);
        // Checked once it has faded in, so its colors are its own.
        yield* waitForEntrance(sheet);
        const { violations } = yield* Effect.promise(() =>
          axe.run(host, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          })
        );
        expect(
          violations.map(
            ({ id, nodes }) =>
              `${id}: ${nodes.map((node) => node.failureSummary ?? "").join("; ")}`
          )
        ).toEqual([]);
      })
    );
  }

  it.live("opens on its search field and the query narrows the options", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
      const sheet = yield* openSheet(shadow);
      const search = searchField(shadow);
      yield* step(() => expect.poll(() => focusedElement()).toBe(search));

      yield* step(() => userEvent.type(search, "usd"));
      const listbox = byRole(sheet, "listbox", "Tokens");
      yield* step(() =>
        expect
          .poll(() =>
            options(listbox).map(
              (option) => option.textContent?.split(" ")[0] ?? ""
            )
          )
          .toEqual([
            expect.stringMatching(/^USDC/),
            expect.stringMatching(/^USDT/),
            expect.stringMatching(/^USDC-1/),
            expect.stringMatching(/^USDT-1/),
            expect.stringMatching(/^USDC-2/),
            expect.stringMatching(/^USDT-2/),
            expect.stringMatching(/^USDC-3/),
            expect.stringMatching(/^USDT-3/),
            expect.stringMatching(/^USDC-4/),
            expect.stringMatching(/^USDT-4/),
          ])
      );

      yield* step(() => userEvent.type(search, "zzz"));
      yield* step(() =>
        expect
          .poll(() => sheet.querySelector("h3")?.textContent)
          .toBe("No tokens found")
      );
      // Focus stayed in the field, so the status mounted with it says so.
      expect(focusedElement()).toBe(search);
      expect(search.getAttribute("aria-expanded")).toBe("false");
      expect(sheet.querySelector('[role="status"]')?.textContent).toBe(
        "No tokens found. Try another name or symbol."
      );
    })
  );

  it.live(
    "holds its height as the matches change, the empty state where the options were",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
        const sheet = yield* openSheet(shadow);
        const search = searchField(shadow);
        const place = () => ({
          field: search.getBoundingClientRect().top,
          top: sheet.getBoundingClientRect().top,
          height: sheet.getBoundingClientRect().height,
        });
        yield* step(() => expect.poll(() => focusedElement()).toBe(search));
        // Measured once the sheet has finished entering.
        yield* waitForEntrance(sheet);
        const start = place();

        for (const query of ["usd", "zzzq", "ust"]) {
          yield* step(() => userEvent.clear(search));
          yield* step(() => userEvent.type(search, query));
          yield* step(() => expect.poll(place).toEqual(start));
        }
        yield* step(() => userEvent.clear(search));
        yield* step(() => userEvent.type(search, "zzzq"));
        yield* step(() =>
          expect.poll(() => sheet.querySelector("h3")).not.toBeNull()
        );
        expect(
          sheet.querySelector("h3")?.getBoundingClientRect().top
        ).toBeGreaterThan(search.getBoundingClientRect().bottom);
      })
  );

  it.live(
    "scrolls its list under the height cap; the field keeps a control's height",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
        const sheet = yield* openSheet(shadow);
        // The listbox's parent scrolls it.
        const scroller = byRole(sheet, "listbox", "Tokens").parentElement;
        if (scroller === null) throw new Error("No scroller");
        yield* step(() =>
          expect
            .poll(() => scroller.scrollHeight > scroller.clientHeight)
            .toBe(true)
        );
        const box = searchField(shadow).parentElement;
        const icon = box?.querySelector("svg");
        if (box == null || icon == null) throw new Error("No field box");
        // Its laid-out height, which the sheet's entering scale leaves be.
        expect(getComputedStyle(box).height).toBe("40px");
        const field = box.getBoundingClientRect();
        const glyph = icon.getBoundingClientRect();
        expect(glyph.left).toBeGreaterThanOrEqual(field.left);
        expect(glyph.right).toBeLessThanOrEqual(field.right);
        expect(glyph.top).toBeGreaterThanOrEqual(field.top);
        expect(glyph.bottom).toBeLessThanOrEqual(field.bottom);
      })
  );

  it.live(
    "moves through the options by the arrow keys; Enter chooses and focus returns",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
        yield* openSheet(shadow);
        const search = searchField(shadow);
        yield* step(() => expect.poll(() => focusedElement()).toBe(search));
        // It opens on the current choice, ETH.
        expect(activeOption(shadow)?.textContent).toMatch(/^ETH/);

        yield* step(() => userEvent.keyboard("{ArrowDown}{ArrowDown}"));
        yield* step(() => userEvent.keyboard("{ArrowUp}"));
        expect(activeOption(shadow)?.textContent).toMatch(/^USDC/);
        expect(focusedElement()).toBe(search);

        yield* step(() => userEvent.keyboard("{Enter}"));
        expect(picked(shadow)).toBe("USDC");
        yield* step(() =>
          expect.poll(() => dialog(shadow, "Select a token")).toBeNull()
        );
        expect(opener(shadow).textContent).toBe("Change token, USDC");
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(opener(shadow))
        );
      })
  );

  it.live("scrolls the active option into view past the visible rows", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
      const sheet = yield* openSheet(shadow);
      yield* step(() =>
        expect.poll(() => focusedElement()).toBe(searchField(shadow))
      );
      // From ETH, the first option, to the thirtieth.
      for (let presses = 0; presses < 29; presses++) {
        yield* step(() => userEvent.keyboard("{ArrowDown}"));
      }
      yield* step(() =>
        expect
          .poll(() => activeOption(shadow)?.textContent ?? "")
          .toMatch(/^stETH-2/)
      );
      const scroller = byRole(sheet, "listbox", "Tokens").parentElement;
      const active = activeOption(shadow);
      if (scroller === null || active === null) throw new Error("No option");
      yield* step(() =>
        expect
          .poll(
            () =>
              active.getBoundingClientRect().bottom <=
              scroller.getBoundingClientRect().bottom
          )
          .toBe(true)
      );
    })
  );

  it.live(
    "keeps the option the keys move up to clear of its group's pinned title",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.groupedTokens
        );
        const { scroller } = yield* openedList(shadow, "Select a token");
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(searchField(shadow))
        );
        for (let presses = 0; presses < 15; presses++) {
          yield* step(() => userEvent.keyboard("{ArrowDown}"));
        }
        yield* step(() => settles(scroller));
        expect(scroller.scrollTop).toBeGreaterThan(0);

        // The options whose top edge something else, the title, draws over.
        const covered: Array<string | undefined> = [];
        for (let presses = 0; presses < 15; presses++) {
          yield* step(() => userEvent.keyboard("{ArrowUp}"));
          yield* step(() => settles(scroller));
          const active = activeOption(shadow);
          if (active === null) throw new Error("No active option");
          const { left, top } = active.getBoundingClientRect();
          if (!active.contains(shadow.elementFromPoint(left + 40, top + 2)))
            covered.push(active.dataset["key"]);
        }
        expect(covered).toEqual([]);
        expect(activeOption(shadow)?.dataset["key"]).toBe("ETH");
      })
  );

  it.live("shows a changed query's matches from the top", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(
        SelectSheetCases.groupedTokens
      );
      const { sheet, scroller } = yield* openedList(shadow, "Select a token");
      const search = searchField(shadow);
      yield* scrollTo(scroller, 600);

      yield* step(() => userEvent.type(search, "usdt"));
      yield* step(() => expect.poll(() => options(sheet).length).toBe(5));
      yield* step(() => userEvent.keyboard("{Escape}"));
      yield* step(() =>
        expect.poll(() => options(sheet).length).toBeGreaterThan(5)
      );
      yield* step(() => settles(scroller));
      expect(scroller.scrollTop).toBe(0);
      expect(topOption(scroller)?.key).toBe("ETH");

      // Nor does a query start among its matches when typed deep in the list.
      yield* scrollTo(scroller, 1500);
      yield* step(() => userEvent.type(search, "t"));
      yield* step(() => settles(scroller));
      expect(scroller.scrollTop).toBe(0);
    })
  );

  it.live("shows a new order from the top", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.sortedTokens);
      const { scroller } = yield* openedList(shadow, "Select a token");
      yield* scrollTo(scroller, 600);

      sortTrigger(shadow).focus();
      yield* step(() => userEvent.keyboard("{Enter}"));
      yield* step(() =>
        expect
          .poll(() => byRoleOrNull(shadow, "option", "Highest rate"))
          .not.toBeNull()
      );
      yield* step(() =>
        userEvent.click(byRole(shadow, "option", "Highest rate"))
      );
      yield* step(() =>
        expect.poll(() => topOption(scroller)?.key).toBe("NEAR-4")
      );
      yield* step(() => settles(scroller));
      expect(scroller.scrollTop).toBe(0);
    })
  );

  it.live("keeps its scroll as a pointer toggles a choice", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(
        SelectSheetCases.severalTokens
      );
      const { sheet, scroller } = yield* openedList(shadow, "Select tokens");
      const usdc = byRole(sheet, "option", /^USDCEthereum/);
      const start = topOption(scroller);

      for (const selected of ["false", "true"]) {
        yield* step(() => userEvent.click(usdc));
        yield* step(() =>
          expect.poll(() => usdc.getAttribute("aria-selected")).toBe(selected)
        );
        yield* step(() => settles(scroller));
        expect(topOption(scroller)).toEqual(start);
      }
    })
  );

  it.live(
    "chooses nothing by Enter once a pointer drops the choice in view",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.severalTokens
        );
        const { sheet } = yield* openedList(shadow, "Select tokens");
        const search = searchField(shadow);
        yield* step(() => expect.poll(() => focusedElement()).toBe(search));

        yield* step(() =>
          userEvent.click(byRole(sheet, "option", /^USDCEthereum/))
        );
        expect(picked(shadow)).toBe("USDC");
        expect(focusedElement()).toBe(search);
        // The other choice is far down the list.
        expect(search.getAttribute("aria-activedescendant")).toBeNull();
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() => frames(3));

        expect(picked(shadow)).toBe("USDC");
      })
  );

  it.live("chooses by Enter only while the active option is in view", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.sortedTokens);
      const { scroller } = yield* openedList(shadow, "Select a token");
      const search = searchField(shadow);
      yield* step(() => expect.poll(() => focusedElement()).toBe(search));
      yield* step(() => userEvent.keyboard("{ArrowDown}{ArrowDown}"));
      const reached = activeOption(shadow)?.dataset["key"];
      expect(reached).toBe("USDC");

      yield* scrollTo(scroller, 1500);
      yield* step(() =>
        expect
          .poll(() => search.getAttribute("aria-activedescendant"))
          .toBeNull()
      );
      yield* step(() => userEvent.keyboard("{Enter}"));
      yield* step(() => frames(3));
      expect(picked(shadow)).toBe("");

      yield* scrollTo(scroller, 0);
      yield* step(() =>
        expect.poll(() => activeOption(shadow)?.dataset["key"]).toBe(reached)
      );
      yield* step(() => userEvent.keyboard("{Enter}"));
      expect(picked(shadow)).toBe(reached);
    })
  );

  it.live("keeps its place as a page adds options above the choice", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.pageAbove);
      const { sheet, scroller } = yield* openedList(shadow, "Select a token");
      // It opened on the choice, far down.
      expect(scroller.scrollTop).toBeGreaterThan(600);
      yield* scrollTo(scroller, 300);
      const place = topOption(scroller);

      yield* step(() => userEvent.click(byRole(sheet, "button", "Load")));
      yield* step(() =>
        expect.poll(() => scroller.scrollTop).toBeGreaterThan(300)
      );
      yield* step(() => settles(scroller));
      expect(topOption(scroller)).toEqual(place);
    })
  );

  it.live("clears the query on Escape, then closes", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
      yield* openSheet(shadow);
      const search = searchField(shadow);
      yield* step(() => expect.poll(() => focusedElement()).toBe(search));
      yield* step(() => userEvent.type(search, "dai"));

      yield* step(() => userEvent.keyboard("{Escape}"));
      expect(search.value).toBe("");
      expect(shows(shadow, "Select a token")).toBe(true);

      yield* step(() => userEvent.keyboard("{Escape}"));
      yield* step(() =>
        expect.poll(() => dialog(shadow, "Select a token")).toBeNull()
      );
      expect(picked(shadow)).toBe("closed");
    })
  );

  it.live("reopens with every option listed however it closed", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
      const sheet = yield* openSheet(shadow);
      yield* step(() => userEvent.type(searchField(shadow), "dai"));
      yield* step(() => expect.poll(() => options(sheet).length).toBe(5));
      const close = [...sheet.querySelectorAll("button")].find(
        (button) => button.getAttribute("aria-label") === "Close"
      );
      if (close === undefined) throw new Error("No close button");
      yield* step(() => userEvent.click(close));
      yield* step(() =>
        expect.poll(() => dialog(shadow, "Select a token")).toBeNull()
      );

      const reopened = yield* openSheet(shadow);
      expect(searchField(shadow).value).toBe("");
      yield* step(() =>
        expect.poll(() => options(reopened).length).toBeGreaterThan(5)
      );
    })
  );

  it.live(
    "marks each term of the query in an option's title and subtitle",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.highlights);
        const sheet = yield* openSheet(shadow, "Select a yield");
        const search = searchField(shadow);
        yield* step(() => expect.poll(() => focusedElement()).toBe(search));
        const option = (name: RegExp) => byRole(sheet, "option", name);
        const searchFor = (query: string, shown: number) =>
          Effect.gen(function* () {
            yield* step(() => userEvent.clear(search));
            if (query !== "") {
              yield* step(() =>
                userEvent.type(search, query.replaceAll("[", "[["))
              );
            }
            yield* step(() =>
              expect.poll(() => options(sheet).length).toBe(shown)
            );
          });
        // Its laid-out height, which the sheet's entering scale leaves be.
        const heightOf = (row: HTMLElement) => getComputedStyle(row).height;
        const rowHeight = heightOf(option(/^eETH/));

        // Case-insensitive, in the title and the subtitle, each occurrence.
        yield* searchFor("eth", 1);
        yield* step(() =>
          expect
            .poll(() => marksIn(option(/^eETH/)))
            .toEqual(["ETH", "Eth", "ETH"])
        );
        expect(heightOf(option(/^eETH/))).toBe(rowHeight);

        // Several terms, surrounding and repeated spaces aside.
        yield* searchFor("  usd   coin ", 1);
        yield* step(() =>
          expect
            .poll(() => marksIn(option(/^USDC Lending/)))
            .toEqual(["USD", "USD", "Coin"])
        );

        // Overlapping terms mark one run, the text whole.
        yield* searchFor("st staked", 1);
        yield* step(() =>
          expect.poll(() => marksIn(option(/^eETH/))).toEqual(["staked"])
        );

        // Pattern characters match as typed.
        yield* searchFor("a+ [beta] (vault)", 1);
        yield* step(() =>
          expect
            .poll(() => marksIn(option(/^A\+ \(Vault\)/)))
            .toEqual(["A+", "(Vault)", "[beta]"])
        );

        // A match in keywords the option never shows marks nothing.
        yield* searchFor("stablecoin", 1);
        yield* step(() =>
          expect.poll(() => marksIn(option(/^USDC Lending/))).toEqual([])
        );

        // A blank query lists every option and marks nothing.
        yield* searchFor("   ", 4);
        yield* step(() =>
          expect.poll(() => sheet.querySelectorAll("mark").length).toBe(0)
        );

        // The keys still choose a marked option.
        yield* searchFor("dot", 1);
        yield* step(() => userEvent.keyboard("{ArrowDown}"));
        yield* step(() =>
          expect
            .poll(() => marksIn(activeOption(shadow) ?? document.body))
            .toEqual(["DOT", "dot"])
        );
        yield* step(() => userEvent.keyboard("{Enter}"));
        expect(picked(shadow)).toBe("dot");
        yield* step(() =>
          expect.poll(() => dialog(shadow, "Select a yield")).toBeNull()
        );
      })
  );

  it.live("chooses by a pointer and marks the current choice selected", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
      const sheet = yield* openSheet(shadow);
      const eth = byRole(sheet, "option", /^ETHEthereum/);
      expect(eth.getAttribute("aria-selected")).toBe("true");
      // The current choice carries the selection ring, not the focus ring:
      // the search field's is the only focus ring.
      expect(getComputedStyle(eth).outlineStyle).toBe("solid");

      yield* step(() =>
        userEvent.click(byRole(sheet, "option", /^DAIEthereum/))
      );
      expect(picked(shadow)).toBe("DAI");
      yield* step(() =>
        expect.poll(() => dialog(shadow, "Select a token")).toBeNull()
      );
    })
  );

  it.live(
    "opens on the current choice deep in the list, scrolled into view",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.deepChoice);
        const sheet = yield* openSheet(shadow);
        const listbox = byRole(sheet, "listbox", "Tokens");
        const scroller = listbox.parentElement ?? listbox;
        const inView = () => {
          const option = [...listbox.querySelectorAll('[role="option"]')].find(
            (element) => element.textContent?.startsWith("SOL-3") === true
          );
          if (option === undefined) return false;
          const box = scroller.getBoundingClientRect();
          const optionBox = option.getBoundingClientRect();
          return (
            option.getAttribute("aria-selected") === "true" &&
            searchField(shadow).getAttribute("aria-activedescendant") ===
              option.id &&
            optionBox.top >= box.top &&
            optionBox.bottom <= box.bottom
          );
        };
        yield* step(() => expect.poll(inView).toBe(true));
      })
  );

  it.live("draws each option as a button without a search field", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(
        SelectSheetCases.withoutSearch
      );
      opener(shadow).focus();
      yield* step(() => userEvent.keyboard("{Enter}"));
      yield* step(() =>
        expect.poll(() => shows(shadow, "Select a token")).toBe(true)
      );
      const sheet = dialog(shadow, "Select a token");
      if (sheet === null) throw new Error("No sheet");
      expect(sheet.querySelector('[role="combobox"]')).toBeNull();
      const sol = [...sheet.querySelectorAll("button")].find((button) =>
        button.textContent?.startsWith("SOL")
      );
      if (sol === undefined) throw new Error("No SOL button");
      expect(sol.getAttribute("aria-pressed")).toBe("false");
      yield* step(() => userEvent.click(sol));
      expect(picked(shadow)).toBe("SOL");
    })
  );

  it.live(
    "lists titled groups, naming each option's group; the keys skip a disabled option",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.groups);
        const sheet = yield* openSheet(shadow, "Select a validator");
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(searchField(shadow))
        );
        expect(
          byRole(sheet, "option", /^Full validator/).getAttribute(
            "aria-disabled"
          )
        ).toBe("true");
        const figment = byRole(sheet, "option", /^Figment/);
        expect(describedBy(shadow, figment)).toBe("Preferred");
        const p2p = byRole(sheet, "option", /^P2P/);
        expect(describedBy(shadow, p2p)).toBe("All validators");

        yield* step(() => userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}"));
        expect(picked(shadow)).toBe("chorus");
      })
  );

  it.live("names what loads, in place of the options or over them", () =>
    Effect.gen(function* () {
      const loading = yield* mountOverlayCase(SelectSheetCases.loading);
      yield* step(() =>
        expect
          .poll(() =>
            loading.shadow
              .querySelector('[role="status"][aria-label="Loading tokens"]')
              ?.checkVisibility()
          )
          .toBe(true)
      );

      const replacing = yield* mountOverlayCase(
        SelectSheetCases.loadingWithOptions
      );
      yield* step(() =>
        expect
          .poll(() =>
            replacing.shadow
              .querySelector('[role="status"][aria-label="Loading tokens"]')
              ?.checkVisibility()
          )
          .toBe(true)
      );
      expect(
        options(replacing.shadow).some((option) =>
          option.textContent?.startsWith("ETH")
        )
      ).toBe(true);
    })
  );

  it.live("asks once for more as the last option scrolls into view", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.loadMore);
      yield* step(() => expect.poll(() => picked(shadow)).toBe("end"));
      // The caller loads nothing more, so it isn't asked again for the same rows.
      yield* Effect.sleep("100 millis");
      expect(picked(shadow)).toBe("end");
    })
  );

  it.live("shows a spinner and asks no more while more load", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.loadingMore);
      yield* step(() =>
        expect
          .poll(() =>
            shadow.querySelector(
              '[role="status"][aria-label="Loading more tokens"]'
            )
          )
          .not.toBeNull()
      );
      yield* Effect.sleep("100 millis");
      expect(picked(shadow)).toBe("");
      // While more may load, the options' set size is unknown.
      const eth = byRole(shadow, "option", /^ETH/);
      expect(eth.getAttribute("aria-setsize")).toBe("-1");
    })
  );

  it.live("shows an error with a retry when the options failed to load", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.loadError);
      yield* step(() =>
        expect
          .poll(() => shadow.querySelector('[role="alert"]')?.textContent ?? "")
          .toContain("Couldn't load tokens")
      );
      expect(shadow.textContent).not.toContain("No tokens found");
      const retry = [...shadow.querySelectorAll("button")].find(
        (button) => button.textContent === "Try again"
      );
      if (retry === undefined) throw new Error("No retry");
      yield* step(() => userEvent.click(retry));
      expect(picked(shadow)).toBe("retry");
    })
  );

  it.live(
    "toggles several choices, staying open; each option reads its details",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.multiple);
        const sheet = yield* openSheet(shadow, "Select validators");
        const listbox = byRole(sheet, "listbox", "Validators");
        expect(listbox.getAttribute("aria-multiselectable")).toBe("true");
        expect(byRole(listbox, "option", /^Figment/).textContent).toMatch(
          /Commission\s*5%/
        );
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(searchField(shadow))
        );

        // It opens on the first choice; Down then Enter checks Chorus One.
        yield* step(() => userEvent.keyboard("{ArrowDown}{Enter}"));
        expect(picked(shadow)).toBe("chorus");
        expect(shows(shadow, "Select validators")).toBe(true);
        expect(
          byRole(listbox, "option", /^Chorus One/).getAttribute("aria-selected")
        ).toBe("true");
        expect(
          byRole(listbox, "option", /^Figment/).getAttribute("aria-selected")
        ).toBe("true");

        yield* step(() =>
          userEvent.click(byRole(listbox, "option", /^Figment/))
        );
        expect(
          byRole(listbox, "option", /^Figment/).getAttribute("aria-selected")
        ).toBe("false");
        expect(shows(shadow, "Select validators")).toBe(true);

        yield* step(() =>
          userEvent.click(byRole(sheet, "button", "Confirm 1"))
        );
        expect(picked(shadow)).toBe("chorus, figment, confirm");
      })
  );

  it.live("toggles several choices as buttons without a search field", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(
        SelectSheetCases.multipleWithoutSearch
      );
      opener(shadow).focus();
      yield* step(() => userEvent.keyboard("{Enter}"));
      yield* step(() =>
        expect.poll(() => shows(shadow, "Select validators")).toBe(true)
      );
      const p2p = () =>
        [...shadow.querySelectorAll("button")].find((button) =>
          button.textContent?.startsWith("P2P")
        );
      expect(p2p()?.getAttribute("aria-pressed")).toBe("false");
      const button = p2p();
      if (button === undefined) throw new Error("No P2P button");
      yield* step(() => userEvent.click(button));
      expect(picked(shadow)).toBe("p2p");
      expect(shows(shadow, "Select validators")).toBe(true);
      expect(p2p()?.getAttribute("aria-pressed")).toBe("true");
    })
  );

  it.live("stacks its footer buttons and renders its test ids", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(
        SelectSheetCases.footerAndTestIds
      );
      const sheet = yield* openSheet(shadow, "Select validators");
      expect(sheet.getAttribute("data-testid")).toBe("sheet");
      expect(
        sheet.querySelector('[data-testid="sheet-title"]')?.textContent
      ).toBe("Select validators");
      expect(
        sheet
          .querySelector('[data-testid="sheet-search"]')
          ?.getAttribute("role")
      ).toBe("combobox");
      expect(
        sheet
          .querySelector('[data-testid="validator-figment"]')
          ?.getAttribute("role")
      ).toBe("option");
      const confirm = byRole(sheet, "button", "Confirm");
      const viewAll = byRole(sheet, "button", "View all");
      expect(confirm.hasAttribute("disabled")).toBe(true);
      expect(viewAll.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        confirm.getBoundingClientRect().top
      );
      yield* step(() => userEvent.click(viewAll));
      expect(picked(shadow)).toBe("view all");
    })
  );

  it.live(
    "copies a detail's full value from the button after its row, choosing nothing",
    () =>
      Effect.gen(function* () {
        const writeText = yield* stubClipboard;
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.copyDetail);
        yield* step(() =>
          expect.poll(() => shows(shadow, "Select a validator")).toBe(true)
        );
        const copy = byRole(shadow, "button", "Copy address");
        yield* step(() => userEvent.click(copy));
        yield* step(() =>
          expect
            .poll(() => writeText.mock.calls[0]?.[0])
            .toBe("cosmosvaloper1abcdefghijklmnopqrstuvwxyz0123456789")
        );
        expect(picked(shadow)).toBe("");
        const figment = [...shadow.querySelectorAll("button")].find((button) =>
          button.textContent?.startsWith("Figment")
        );
        expect(figment?.getAttribute("aria-pressed")).toBe("false");
      })
  );

  it.live(
    "copies an option's detail from beside it, by a pointer or the keys, choosing nothing",
    () =>
      Effect.gen(function* () {
        const writeText = yield* stubClipboard;
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.copyInListbox
        );
        yield* step(() =>
          expect.poll(() => shows(shadow, "Select a validator")).toBe(true)
        );
        const sheet = dialog(shadow, "Select a validator");
        if (sheet === null) throw new Error("No sheet");
        const listbox = byRole(sheet, "listbox", "Validators");
        const copies = () => [
          ...sheet.querySelectorAll<HTMLElement>(
            'button[aria-label="Copy address"]'
          ),
        ];
        yield* step(() => expect.poll(() => copies().length).toBe(2));
        // The listbox holds its options alone.
        expect(listbox.querySelectorAll("button")).toHaveLength(0);
        const [figmentCopy, p2pCopy] = copies();
        const p2p = byRole(listbox, "option", /^P2P/);
        if (figmentCopy === undefined || p2pCopy === undefined)
          throw new Error("No copy buttons");
        // Each draws where its option keeps the room for it, by the address.
        const room = p2p.querySelector("[aria-hidden]:has(svg)");
        if (room === null) throw new Error("No room for the copy button");
        yield* step(() =>
          expect
            .poll(() => {
              const [button, kept] = [p2pCopy, room].map((element) =>
                element.getBoundingClientRect()
              );
              return (
                Math.abs((button?.left ?? 0) - (kept?.left ?? 1)) +
                Math.abs((button?.top ?? 0) - (kept?.top ?? 1))
              );
            })
            .toBeLessThan(1)
        );

        yield* step(() => userEvent.click(p2pCopy));
        yield* step(() =>
          expect
            .poll(() => writeText.mock.calls.at(-1)?.[0])
            .toBe("cosmosvaloper1p2porg000000000000000000000000000000")
        );
        yield* step(() =>
          expect
            .poll(() =>
              [...sheet.querySelectorAll('[role="status"]')].some(
                (status) => status.textContent === "Copied"
              )
            )
            .toBe(true)
        );
        expect(picked(shadow)).toBe("");
        expect(p2p.getAttribute("aria-selected")).toBe("false");

        // The keys' active option's copy button is the list's one tab stop.
        const search = searchField(shadow);
        search.focus();
        yield* step(() => userEvent.keyboard("{ArrowDown}{ArrowDown}"));
        expect(activeOption(shadow)).toBe(p2p);
        yield* step(() => userEvent.tab());
        expect(focusedElement()).toBe(p2pCopy);
        yield* step(() => userEvent.tab({ shift: true }));
        expect(focusedElement()).toBe(search);
        yield* step(() => userEvent.keyboard("{ArrowUp}"));
        yield* step(() => userEvent.tab());
        expect(focusedElement()).toBe(figmentCopy);
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() =>
          expect
            .poll(() => writeText.mock.calls.at(-1)?.[0])
            .toBe("cosmosvaloper1abcdefghijklmnopqrstuvwxyz0123456789")
        );
        expect(picked(shadow)).toBe("");
      })
  );

  it.live(
    "draws each option's copy button over its room while the sheet is scaled",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.copyInListbox
        );
        yield* step(() =>
          expect.poll(() => shows(shadow, "Select a validator")).toBe(true)
        );
        const sheet = dialog(shadow, "Select a validator");
        if (sheet === null) throw new Error("No sheet");
        // The sheet draws in the top layer, apart from any scale on the host
        // page; scaled itself, as by a host's zoom or its entering motion,
        // it lays out the same and draws smaller.
        sheet.style.scale = "0.8";
        // Searching moves P2P to the top, so its button is placed anew.
        yield* step(() => userEvent.type(searchField(shadow), "P2P"));
        yield* step(() => expect.poll(() => options(sheet).length).toBe(1));
        const listbox = byRole(sheet, "listbox", "Validators");
        // Whether each copy button's center lies in the room its option
        // keeps for it.
        const centered = () =>
          [
            ...sheet.querySelectorAll<HTMLElement>(
              'button[aria-label="Copy address"]'
            ),
          ].map((button) => {
            const control = button.closest<HTMLElement>("[data-row-key]");
            const room = listbox.querySelector(
              `[data-key="${control?.dataset["rowKey"] ?? ""}"] [data-row-action-anchor]`
            );
            if (room === null) return false;
            const box = button.getBoundingClientRect();
            const kept = room.getBoundingClientRect();
            const x = box.left + box.width / 2;
            const y = box.top + box.height / 2;
            return (
              x >= kept.left &&
              x <= kept.right &&
              y >= kept.top &&
              y <= kept.bottom
            );
          });
        yield* step(() => expect.poll(centered).toEqual([true]));
      })
  );

  it.live(
    "shows a badge's hint over it on hover, and while the keys reach its option",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.sortedYields
        );
        yield* step(() =>
          expect.poll(() => shows(shadow, "Select a yield")).toBe(true)
        );
        const sheet = dialog(shadow, "Select a yield");
        if (sheet === null) throw new Error("No sheet");
        const badge = textElement(byRole(sheet, "option", /^Morpho/), "Risk A");
        expect(shownHint(shadow)).toBeUndefined();

        yield* step(() => userEvent.hover(badge));
        yield* step(() =>
          expect
            .poll(() => shownHint(shadow)?.textContent)
            .toBe("Rated by Credora")
        );
        // Read with the row already, so not again from the tooltip.
        expect(
          shownHint(shadow)?.closest('[aria-hidden="true"]')
        ).not.toBeNull();
        yield* step(() => userEvent.unhover(badge));
        yield* step(() => expect.poll(() => shownHint(shadow)).toBeUndefined());

        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(searchField(shadow))
        );
        yield* step(() => userEvent.keyboard("{ArrowDown}"));
        expect(activeOption(shadow)?.textContent).toMatch(/^Aave/);
        expect(shownHint(shadow)).toBeUndefined();
        yield* step(() => userEvent.keyboard("{ArrowDown}"));
        yield* step(() =>
          expect
            .poll(() => shownHint(shadow)?.textContent)
            .toBe("Rated by Credora")
        );
        yield* step(() => userEvent.keyboard("{ArrowUp}"));
        yield* step(() => expect.poll(() => shownHint(shadow)).toBeUndefined());

        // A press on the badge is a press on its option.
        yield* step(() => userEvent.click(badge));
        expect(picked(shadow)).toBe("morpho");
      })
  );

  it.live(
    "draws the active option's focus ring inside the scrolling list",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
        const sheet = yield* openSheet(shadow);
        const listbox = byRole(sheet, "listbox", "Tokens");
        const scroller = listbox.parentElement ?? listbox;
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(searchField(shadow))
        );
        yield* step(() => userEvent.keyboard("{ArrowDown}"));
        const second = byRole(listbox, "option", /^USDCEthereum/);
        expect(outlineWithin(second, scroller)).toBe(true);

        yield* step(() => userEvent.keyboard("{ArrowUp}"));
        const first = byRole(listbox, "option", /^ETHEthereum/);
        yield* step(() =>
          expect.poll(() => outlineWithin(first, scroller)).toBe(true)
        );
      })
  );

  it.live(
    "keeps its flat rows inside the sheet's padding, flush with the title",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
        const sheet = yield* openSheet(shadow);
        const title = sheet.querySelector("h2");
        const close = byRole(sheet, "button", "Close");
        const option = byRole(sheet, "option", /^ETHEthereum/);
        if (title === null) throw new Error("No title");
        yield* step(() =>
          expect
            .poll(() =>
              Math.abs(
                option.getBoundingClientRect().left -
                  title.getBoundingClientRect().left
              )
            )
            .toBeLessThanOrEqual(1)
        );
        // The list reserves its scrollbar's width (none for overlay
        // scrollbars), so the rows end that much short of the close button.
        const scroller = byRole(sheet, "listbox", "Tokens").parentElement;
        const gutter =
          scroller === null ? 0 : scroller.offsetWidth - scroller.clientWidth;
        expect(
          Math.abs(
            option.getBoundingClientRect().right +
              gutter -
              close.getBoundingClientRect().right
          )
        ).toBeLessThanOrEqual(1);
        expect(
          option.firstElementChild?.getBoundingClientRect().left ?? 0
        ).toBeGreaterThan(title.getBoundingClientRect().left);
      })
  );

  it.live(
    "heads a group with its avatar, its label in normal case and its caption at the end",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.groupHeaderWithLogo
        );
        yield* step(() =>
          expect.poll(() => shows(shadow, "Select a market")).toBe(true)
        );
        const sheet = dialog(shadow, "Select a market");
        if (sheet === null) throw new Error("No sheet");
        const label = textElement(sheet, "USDC");
        const caption = textElement(sheet, "from 0.02%");
        expect(getComputedStyle(label).textTransform).toBe("none");
        const labelBox = label.getBoundingClientRect();
        const captionBox = caption.getBoundingClientRect();
        expect(
          Math.abs(
            labelBox.top +
              labelBox.height / 2 -
              (captionBox.top + captionBox.height / 2)
          )
        ).toBeLessThanOrEqual(2);
        expect(captionBox.left).toBeGreaterThan(labelBox.right);
        // The caption ends where the rows' values do.
        const value = textElement(sheet, "0.02%");
        expect(
          Math.abs(captionBox.right - value.getBoundingClientRect().right)
        ).toBeLessThanOrEqual(1);
      })
  );

  it.live(
    "is a compact picker when condensed, and stays open after a choice",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.condensed);
        yield* step(() =>
          expect.poll(() => shows(shadow, "Switch networks")).toBe(true)
        );
        const sheet = dialog(shadow, "Switch networks");
        if (sheet === null) throw new Error("No sheet");
        yield* waitForEntrance(sheet);
        expect(sheet.getBoundingClientRect().width).toBe(400);
        expect(sheet.textContent).toContain(
          "Your wallet is on another network."
        );
        const search = searchField(shadow);
        yield* step(() => expect.poll(() => focusedElement()).toBe(search));
        expect(
          getComputedStyle(byRole(sheet, "button", "Close")).outlineStyle
        ).toBe("none");

        const edge = sheet.querySelector("h2")?.getBoundingClientRect().left;
        for (const option of options(sheet)) {
          expect(option.getBoundingClientRect().height).toBeLessThanOrEqual(40);
          expect(
            Math.abs(option.getBoundingClientRect().left - (edge ?? 0))
          ).toBeLessThanOrEqual(1);
          expect(option.firstElementChild?.getBoundingClientRect().width).toBe(
            24
          );
        }

        const current = byRole(sheet, "option", /^Ethereum/);
        expect(current.getAttribute("aria-selected")).toBe("true");
        expect(getComputedStyle(current).backgroundColor).not.toMatch(
          /^rgba\(\d+, \d+, \d+, 0\)$/
        );
        expect(getComputedStyle(current).outlineStyle).not.toBe("none");
        expect(current.querySelector("svg")).toBeNull();

        yield* step(() => userEvent.type(search, "arb"));
        yield* step(() => expect.poll(() => options(sheet).length).toBe(1));
        yield* step(() => userEvent.keyboard("{ArrowDown}{Enter}"));
        expect(picked(shadow)).toBe("Arbitrum One");
        expect(shows(shadow, "Switch networks")).toBe(true);
      })
  );

  it.live("hides without closing while suspended, and shows again", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.suspended);
      yield* step(() =>
        expect.poll(() => shows(shadow, "Select a token")).toBe(true)
      );
      const sheet = dialog(shadow, "Select a token");
      if (sheet === null) throw new Error("No sheet");
      yield* step(() => userEvent.click(byRole(sheet, "button", "Ask")));
      yield* step(() =>
        expect.poll(() => shows(shadow, "Select a token")).toBe(false)
      );
      expect(picked(shadow)).toBe("");

      const resume = shadow.querySelector<HTMLElement>(
        '[data-testid="resume"]'
      );
      if (resume === null) throw new Error("No resume button");
      yield* step(() => userEvent.click(resume));
      yield* step(() =>
        expect.poll(() => shows(shadow, "Select a token")).toBe(true)
      );
    })
  );

  it.live("announces a badge marked to announce", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(
        SelectSheetCases.announcedBadge
      );
      yield* step(() =>
        expect.poll(() => shows(shadow, "Switch networks")).toBe(true)
      );
      const sheet = dialog(shadow, "Switch networks");
      const statuses = [...(sheet?.querySelectorAll('[role="status"]') ?? [])];
      expect(statuses.map((status) => status.textContent)).toEqual([
        "Confirm in wallet",
      ]);
    })
  );

  it.live("ends an option with its status, keeping the row's height", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.endStatus);
      yield* step(() =>
        expect.poll(() => shows(shadow, "Switch networks")).toBe(true)
      );
      const sheet = dialog(shadow, "Switch networks");
      const statuses = [
        ...(sheet?.querySelectorAll('[role="option"] [role="status"]') ?? []),
      ];
      expect(statuses.map((status) => status.textContent)).toEqual([
        "Confirm in wallet",
        "Couldn't switch. Try again",
      ]);
      const rows = [...(sheet?.querySelectorAll('[role="option"]') ?? [])];
      expect(rows.map((row) => row.getAttribute("aria-busy"))).toEqual([
        "true",
        null,
        "true",
        null,
      ]);
      expect(
        new Set(rows.map((row) => row.getBoundingClientRect().height)).size
      ).toBe(1);
    })
  );

  it.live(
    "puts a sort beside the search field and reads a badge's hint with its row",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.sortedYields
        );
        yield* step(() =>
          expect.poll(() => shows(shadow, "Select a yield")).toBe(true)
        );
        const sheet = dialog(shadow, "Select a yield");
        if (sheet === null) throw new Error("No sheet");
        const search = searchField(shadow);
        const sort = sortTrigger(shadow);
        const searchBox = search.getBoundingClientRect();
        const sortBox = sort.getBoundingClientRect();
        expect(
          Math.abs(
            searchBox.top +
              searchBox.height / 2 -
              (sortBox.top + sortBox.height / 2)
          )
        ).toBeLessThanOrEqual(2);
        expect(byRole(sheet, "option", /^Morpho/).textContent).toContain(
          "Rated by Credora"
        );

        sort.focus();
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() =>
          expect
            .poll(() => byRoleOrNull(shadow, "option", "Highest rate"))
            .not.toBeNull()
        );
        yield* step(() =>
          userEvent.click(byRole(shadow, "option", "Highest rate"))
        );
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(sortTrigger(shadow))
        );
        expect(
          options(byRole(sheet, "listbox", "Yields"))[0]?.textContent
        ).toMatch(/^Morpho/);
      })
  );

  it.live(
    "chooses nothing by Enter after a new order until the keys move",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.sortedTokens
        );
        yield* openedList(shadow, "Select a token");
        const search = searchField(shadow);
        yield* step(() => expect.poll(() => focusedElement()).toBe(search));

        yield* step(() => userEvent.keyboard("{ArrowDown}{ArrowDown}"));
        expect(activeOption(shadow)?.dataset["key"]).toBe("USDC");

        sortTrigger(shadow).focus();
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() =>
          expect
            .poll(() => byRoleOrNull(shadow, "option", "Highest rate"))
            .not.toBeNull()
        );
        yield* step(() =>
          userEvent.click(byRole(shadow, "option", "Highest rate"))
        );
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(sortTrigger(shadow))
        );
        search.focus();
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() => frames(3));
        expect(picked(shadow)).toBe("");

        yield* step(() => userEvent.keyboard("{ArrowDown}{Enter}"));
        expect(picked(shadow)).toBe("NEAR-4");
      })
  );

  // Last: WebKit keeps the narrow viewport's media rules in the adopted
  // shadow sheet after the viewport widens again.
  it.live(
    "returns focus to a pointer-opened sheet's trigger after dismissal",
    () =>
      Effect.gen(function* () {
        yield* step(() => page.viewport(400, 800));
        const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
        const trigger = opener(shadow);
        yield* step(() => userEvent.click(trigger));
        yield* step(() =>
          expect.poll(() => shows(shadow, "Select a token")).toBe(true)
        );
        yield* step(() => userEvent.click(byRole(shadow, "button", "Close")));
        yield* step(() => expect.poll(() => focusedElement()).toBe(trigger));
      })
  );

  it.live("searches the same in a bottom sheet below 520px", () =>
    Effect.gen(function* () {
      yield* step(() => page.viewport(400, 800));
      const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
      const sheet = yield* openSheet(shadow);
      yield* step(() =>
        expect
          .poll(() => Math.round(sheet.getBoundingClientRect().bottom))
          .toBe(800)
      );
      const search = searchField(shadow);
      yield* step(() => expect.poll(() => focusedElement()).toBe(search));
      yield* step(() => userEvent.type(search, "dai"));
      yield* step(() =>
        expect
          .poll(() => options(sheet).map((option) => option.id !== ""))
          .toEqual([true, true, true, true, true])
      );
    })
  );

  for (const [width, kind] of [
    [800, "dialog"],
    [400, "sheet"],
  ] as const) {
    it.live(
      `as a ${kind}, starts a short list right under its search field`,
      () =>
        Effect.gen(function* () {
          yield* step(() => page.viewport(width, 900));
          const { shadow } = yield* mountOverlayCase(SelectSheetCases.tokens);
          const sheet = yield* openSheet(shadow);
          const search = searchField(shadow);
          yield* step(() => userEvent.type(search, "usdt-4"));
          yield* step(() => expect.poll(() => options(sheet).length).toBe(1));
          const [row] = options(sheet);
          const listArea = byRole(sheet, "listbox", "Tokens").parentElement
            ?.parentElement;
          // The search control, inside what holds it in the body.
          const field = [...(listArea?.parentElement?.children ?? [])].find(
            (child) => child.contains(search)
          )?.firstElementChild;
          if (row === undefined || field == null)
            throw new Error("No row or search field");
          // Apart by the body's gap alone: nothing grows between them.
          expect(
            Math.round(
              row.getBoundingClientRect().top -
                field.getBoundingClientRect().bottom
            )
          ).toBe(12);
        })
    );
  }

  it.live(
    "scrolled, draws only the rows coming into view and leaves the sheet as it is",
    () =>
      Effect.gen(function* () {
        // What each step mounts, and what the sheet's Modal is sent.
        const work = { mounted: 0, modal: [] as Array<string> };
        const log: MessageLog.MessageLog = {
          enabled: true,
          record: (entry) => {
            if (entry._tag === "Mounted") work.mounted += 1;
            if (
              entry._tag === "Update" &&
              entry.component.definition.name === "Modal"
            ) {
              work.modal.push(
                String(Reflect.get(Object(entry.message), "_tag"))
              );
            }
          },
        };
        const { shadow } = yield* mountOverlayCase(
          SelectSheetCases.tokens
        ).pipe(Effect.provideService(MessageLog.MessageLog, log));
        const sheet = yield* openSheet(shadow);
        const scroller = byRole(sheet, "listbox", "Tokens").parentElement;
        if (scroller === null) throw new Error("No scrolling region");
        yield* step(() => settles(scroller));
        const rows = () =>
          new Map(
            [...scroller.querySelectorAll<HTMLElement>("[data-key]")].map(
              (row) => [row.dataset["key"], row] as const
            )
          );

        // A wheel's steps down the list, past where the rendered rows start
        // to leave at the top.
        const steps: Array<{
          kept: boolean;
          entered: number;
          mounted: number;
          modal: ReadonlyArray<string>;
        }> = [];
        for (let top = 150; top <= 1500; top += 150) {
          const before = rows();
          work.mounted = 0;
          work.modal = [];
          scroller.scrollTop = top;
          yield* step(() => frames(3));
          yield* step(() => settles(scroller));
          const after = rows();
          const stayed = [...after].filter(([key]) => before.has(key));
          steps.push({
            // Every row still rendered is the element it was.
            kept: stayed.every(([key, row]) => before.get(key) === row),
            entered: after.size - stayed.length,
            mounted: work.mounted,
            modal: work.modal,
          });
        }
        // A row mounts its token's and its network's avatar.
        expect(steps).toEqual(
          steps.map(({ entered }) => ({
            kept: true,
            entered,
            mounted: entered * 2,
            modal: [],
          }))
        );
      })
  );
});
