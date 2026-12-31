/**
 * The kit parts that look their own elements up through `document` and so
 * fail inside the Widget's open shadow root (spec §6): Menu, a Combobox with
 * its input in the popup, NumberField's wheel scrubbing, the Tabs indicator
 * and the Drawer backdrop's swipe progress. Each check runs in the light DOM,
 * where it passes, and in an open shadow root, where it is expected to fail.
 * When an Effect upgrade fixes a part, its shadow-root check turns red: then
 * drop the workaround (the `effect-ui/no-unsupported-kit-part` lint rule, the
 * measured indicator in `src/ui/components/tabs.ts`, `FadeScrim` in
 * `src/ui/components/modal.ts`) and delete its check here.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Combobox, Drawer, Menu, NumberField, Tabs } from "effect/ui/kit";
import { userEvent } from "vitest/browser";

import { focusedElement } from "../journeys/support/focus.ts";

type Placement = "light DOM" | "open shadow root";

/**
 * A host on the page to mount in: its container sits in an open shadow root
 * unless `placement` is the light DOM; removed when the test's scope closes.
 */
const stage = (placement: Placement) =>
  Effect.gen(function* () {
    const host = yield* Effect.acquireRelease(
      Effect.sync(() =>
        document.body.appendChild(document.createElement("div"))
      ),
      (element) => Effect.sync(() => element.remove())
    );
    const root =
      placement === "light DOM" ? host : host.attachShadow({ mode: "open" });
    return {
      container: root.appendChild(document.createElement("div")),
      element: <E extends HTMLElement = HTMLElement>(testId: string): E => {
        const element = root.querySelector<E>(`[data-testid="${testId}"]`);
        if (element === null) throw new Error(`No element ${testId}`);
        return element;
      },
    };
  });

const step = <A>(run: () => Promise<A>) => Effect.promise(run);

const menuItems = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
];

const MenuPage = Html.component({
  name: "MenuPage",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: UiSchema.TaggedEnum({ Toggled: { open: Schema.Boolean } }),
}).make({
  init: () => ({ open: false }),
  update: { Toggled: (_, { open }) => ({ open }) },
  view: (h, model) =>
    Menu(h, {
      props: { open: model.open, items: menuItems },
      onEmit: {
        RequestedOpen: () => ({ _tag: "Toggled", open: true }) as const,
        RequestedClose: () => ({ _tag: "Toggled", open: false }) as const,
        Picked: () => undefined,
        Highlighted: () => undefined,
        RequestedQuery: () => undefined,
        Settled: () => undefined,
      },
      view: (menu) =>
        h.div(
          menu
            .trigger({ element: h.button.attr("data-testid", "trigger") })
            .children("Actions"),
          menu.positioner(h.div).children(
            menu.popup(h.div).children(
              ...menuItems.map(({ label, value }) =>
                menu
                  .item({
                    element: h.div.attr("data-testid", value),
                    value,
                  })
                  .children(label)
              )
            )
          )
        ),
    }),
});

const comboboxItems = [
  { value: "apple", label: "Apple" },
  { value: "cherry", label: "Cherry" },
];

const ComboboxPage = Html.component({
  name: "ComboboxPage",
  model: Schema.Struct({ open: Schema.Boolean, inputValue: Schema.String }),
  message: UiSchema.TaggedEnum({
    Toggled: { open: Schema.Boolean },
    Typed: { inputValue: Schema.String },
  }),
}).make({
  init: () => ({ open: false, inputValue: "" }),
  update: {
    Toggled: ($, { open }) => ({ ...$.model, open }),
    Typed: ($, { inputValue }) => ({ ...$.model, inputValue }),
  },
  view: (h, model) =>
    Combobox(h, {
      props: {
        open: model.open,
        inputValue: model.inputValue,
        value: null,
        items: comboboxItems,
        inputInPopup: true,
      },
      onEmit: {
        RequestedOpen: () => ({ _tag: "Toggled", open: true }) as const,
        RequestedClose: () => ({ _tag: "Toggled", open: false }) as const,
        RequestedInputValue: ({ inputValue }) =>
          ({ _tag: "Typed", inputValue }) as const,
        Picked: () => undefined,
        Highlighted: () => undefined,
        Settled: () => undefined,
      },
      view: (combobox) =>
        h.div(
          combobox.label(h.div).children("Fruit"),
          combobox
            .trigger(h.button.attr("data-testid", "trigger"))
            .children("Pick a fruit"),
          combobox
            .positioner(h.div)
            .children(
              combobox
                .popup(h.div)
                .children(
                  combobox.input(h.input.attr("data-testid", "input")),
                  combobox
                    .list(h.div)
                    .children(
                      ...combobox.items.map(({ label, value }) =>
                        combobox.item({ element: h.div, value }).children(label)
                      )
                    )
                )
            )
        ),
    }),
});

const NumberFieldPage = Html.component({
  name: "NumberFieldPage",
  model: Schema.Struct({ value: Schema.NullOr(Schema.Number) }),
  message: UiSchema.TaggedEnum({
    Updated: { value: Schema.NullOr(Schema.Number) },
  }),
}).make({
  init: () => ({ value: 5 }),
  update: { Updated: (_, { value }) => ({ value }) },
  view: (h, model) =>
    NumberField(h, {
      props: { value: model.value, allowWheelScrub: true },
      onEmit: {
        Updated: ({ value }) => ({ _tag: "Updated", value }) as const,
        Committed: () => undefined,
      },
      view: (numberField) =>
        numberField
          .root(h.div)
          .children(numberField.input(h.input.attr("data-testid", "input"))),
    }),
});

const tabValues = ["first", "second"];

const TabsPage = Html.component({
  name: "TabsPage",
  model: Schema.Struct({ tab: Schema.String }),
  message: UiSchema.TaggedEnum({ Selected: { value: Schema.String } }),
}).make({
  init: () => ({ tab: "second" }),
  update: { Selected: (_, { value }) => ({ tab: value }) },
  view: (h, model) =>
    Tabs(h, {
      props: { value: model.tab, tabs: tabValues.map((value) => ({ value })) },
      onEmit: {
        Selected: ({ value }) => ({ _tag: "Selected", value }) as const,
      },
      view: (tabs) =>
        tabs.root(h.div).children(
          tabs
            .list(h.div.attr("style", "position: relative; display: flex"))
            .children(
              ...tabValues.map((value, index) =>
                tabs
                  .tab({
                    element: h.button
                      .attr("data-testid", value)
                      .attr("style", `width: ${40 + index * 20}px`),
                    value,
                  })
                  .children(value)
              ),
              tabs.indicator(h.span.attr("data-testid", "indicator"))
            )
        ),
    }),
});

const DrawerPage = Html.component({
  name: "DrawerPage",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: UiSchema.TaggedEnum({ Toggled: { open: Schema.Boolean } }),
}).make({
  init: () => ({ open: true }),
  update: { Toggled: (_, { open }) => ({ open }) },
  view: (h, model) =>
    Drawer(h, {
      props: { open: model.open },
      onEmit: {
        RequestedOpen: () => ({ _tag: "Toggled", open: true }) as const,
        RequestedClose: () => ({ _tag: "Toggled", open: false }) as const,
        Settled: () => undefined,
        Snapped: () => undefined,
      },
      view: (drawer) =>
        h.div(
          drawer
            .portal(h.div)
            ?.children(
              drawer.backdrop(h.div.attr("data-testid", "backdrop")),
              drawer
                .popup(
                  h.div
                    .attr("data-testid", "sheet")
                    .attr("style", "height: 200px")
                )
                .children(drawer.title(h.h2).children("Filters"))
            )
        ),
    }),
});

function menuOpensByKeyboard(placement: Placement) {
  return Effect.gen(function* () {
    const page = yield* stage(placement);
    const app = yield* BrowserHost.mountEffect(MenuPage, {}, page.container);
    page.element("trigger").focus();
    yield* step(() => userEvent.keyboard("{ArrowDown}"));
    expect(app.model()?.open).toBe(true);
    yield* step(() => expect.poll(focusedElement).toBe(page.element("apple")));
  });
}

function comboboxOpensWithInputInPopup(placement: Placement) {
  return Effect.gen(function* () {
    const page = yield* stage(placement);
    const app = yield* BrowserHost.mountEffect(
      ComboboxPage,
      {},
      page.container
    );
    yield* step(() => userEvent.click(page.element("trigger")));
    // The gap is a popup that closes right after it opens, an absence
    // no event signals: give it time to close before checking.
    yield* Effect.sleep("200 millis");
    expect(app.model()?.open).toBe(true);
    expect(focusedElement()).toBe(page.element("input"));
  });
}

function numberFieldStepsByWheel(placement: Placement) {
  return Effect.gen(function* () {
    const page = yield* stage(placement);
    const app = yield* BrowserHost.mountEffect(
      NumberFieldPage,
      {},
      page.container
    );
    const input = page.element<HTMLInputElement>("input");
    input.focus();
    yield* step(() => userEvent.wheel(input, { direction: "up" }));
    yield* step(() => expect.poll(() => app.model()?.value).toBe(6));
  });
}

function tabsIndicatorMeasures(placement: Placement) {
  return Effect.gen(function* () {
    const page = yield* stage(placement);
    yield* BrowserHost.mountEffect(TabsPage, {}, page.container);
    const indicator = page.element("indicator");
    yield* step(() =>
      expect
        .poll(() => ({
          left: indicator.style.getPropertyValue("--active-tab-left"),
          width: indicator.style.getPropertyValue("--active-tab-width"),
        }))
        .toEqual({ left: "40px", width: "60px" })
    );
  });
}

function drawerSwipeFadesBackdrop(placement: Placement) {
  return Effect.gen(function* () {
    const page = yield* stage(placement);
    yield* BrowserHost.mountEffect(DrawerPage, {}, page.container);
    const sheet = page.element("sheet");
    const drag = (type: string, clientY: number) =>
      sheet.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          button: 0,
          buttons: 1,
          cancelable: true,
          clientY,
          composed: true,
          pointerId: 1,
          pointerType: "mouse",
        })
      );
    yield* step(() => expect.poll(() => sheet.checkVisibility()).toBe(true));
    drag("pointerdown", 0);
    drag("pointermove", 100);
    expect(sheet.style.getPropertyValue("--drawer-swipe-movement-y")).toBe(
      "100px"
    );
    expect(
      page.element("backdrop").style.getPropertyValue("--drawer-swipe-progress")
    ).toBe("0.5");
  });
}

/**
 * Each check runs in the light DOM, as a control that proves it holds where
 * `document` lookups work, and in an open shadow root as a known kit gap.
 */
describe.each([
  [
    "Menu: ArrowDown on the trigger opens it with focus on the first item",
    menuOpensByKeyboard,
  ],
  [
    "Combobox with its input in the popup: a trigger press opens it with focus in the input",
    comboboxOpensWithInputInPopup,
  ],
  [
    "NumberField: the wheel over the focused input steps the value",
    numberFieldStepsByWheel,
  ],
  [
    "Tabs: the indicator gets the selected tab's offset and width",
    tabsIndicatorMeasures,
  ],
  [
    "Drawer: a swipe reports its progress on the backdrop",
    drawerSwipeFadesBackdrop,
  ],
] as const)("%s", (_name, check) => {
  it.live("in the light DOM", () => check("light DOM"));
  it.live.fails("in an open shadow root (kit gap)", () =>
    check("open shadow root")
  );
});
