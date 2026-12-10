import {
  defineYieldWidget,
  type YieldWidgetElement,
  type YieldWidgetEventNames,
  type YieldWidgetProperty,
  yieldWidgetEvents,
  yieldWidgetProperties,
} from "@stakekit/widget";
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type YieldWidgetCallbackProps,
  type YieldWidgetConfigurationProps,
  type YieldWidgetProps,
  YieldWidget,
} from "../src/index.ts";
import { callbackName } from "../src/props.ts";

// The exports `mount` returns; `unmount` takes them back.
const mounted: Array<Record<string, unknown>> = [];

const render = (props: YieldWidgetProps) => {
  const component = mount(YieldWidget, { target: document.body, props });
  mounted.push(component);
  flushSync();
  const element = document.querySelector("yield-widget");
  if (!element) throw new Error("No <yield-widget> rendered");
  return { component, element };
};

afterEach(() => {
  for (const component of mounted.splice(0)) void unmount(component);
  flushSync();
});

/**
 * The next task: the element flushes the writes of a task, and dispatches
 * what follows from them, in microtasks, so they are done by then.
 */
const settle = () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(() => resolve());
  return promise;
};

const setterSpy = (property: YieldWidgetProperty) =>
  vi.spyOn(defineYieldWidget().prototype, property, "set");

const button = (label: string) =>
  createRawSnippet(() => ({
    render: () => `<button type="button">${label}</button>`,
  }));

describe("YieldWidget", () => {
  it("writes each defined prop as an element property, objects and functions as they are", async () => {
    const appearance = { colorScheme: "dark" } as const;
    const mapWalletFn = () => ({ type: "generic" }) as never;
    const onConfigError = vi.fn();
    const { element } = render({
      apiKey: "key",
      layout: "dashboard",
      appearance,
      mapWalletFn,
      onConfigError,
    });

    expect(element).toBeInstanceOf(customElements.get("yield-widget"));
    expect(element.apiKey).toBe("key");
    expect(element.layout).toBe("dashboard");
    expect(element.appearance).toBe(appearance);
    expect(element.mapWalletFn).toBe(mapWalletFn);
    // Written before the element checked its first Host Configuration.
    await settle();
    expect(onConfigError).not.toHaveBeenCalled();
  });

  it("never writes a prop that was left out", () => {
    const language = setterSpy("language");
    const { element } = render({ apiKey: "key" });

    expect(language).not.toHaveBeenCalled();
    expect(element.language).toBeUndefined();
  });

  it("leaves a property it never wrote to the attribute that set it", () => {
    // Defined already, so the attribute sets the property before the
    // component's effects run.
    defineYieldWidget();
    const { element } = render({
      apiKey: "key",
      // Not a typed prop: an attribute the component passes through.
      ...({ "hide-gas-fee": "" } as object),
    });

    expect(element.getAttribute("hide-gas-fee")).toBe("");
    expect(element.hideGasFee).toBe(true);
  });

  it("writes only the prop that changed, and clears one that becomes undefined", () => {
    const props: YieldWidgetProps = $state({ apiKey: "key" });
    const apiKey = setterSpy("apiKey");
    const { element } = render(props);
    expect(apiKey).toHaveBeenCalledTimes(1);

    props.layout = "dashboard";
    flushSync();
    expect(element.layout).toBe("dashboard");
    expect(apiKey).toHaveBeenCalledTimes(1);

    props.layout = undefined;
    flushSync();
    expect(element.layout).toBeUndefined();
  });

  it("passes other attributes to the element", () => {
    const { element } = render({ apiKey: "key", id: "earn", class: "wide" });

    expect(element.id).toBe("earn");
    expect(element.className).toBe("wide");
    expect(element.hasAttribute("apiKey")).toBe(false);
  });

  it("calls an event's callback with its detail", async () => {
    const onConfigWarning = vi.fn();
    const { component } = render({ apiKey: "key", onConfigWarning });

    component.switchChain(999);
    await settle();

    expect(onConfigWarning).toHaveBeenCalledWith({
      path: "switchChain",
      message: "999 is not a chain the widget can switch to",
    });
  });

  it("calls the callback the props hold when the event fires", () => {
    const first = vi.fn();
    const second = vi.fn();
    const props: YieldWidgetProps = $state({ apiKey: "key", onTrack: first });
    const { element } = render(props);

    props.onTrack = second;
    flushSync();
    element.dispatchEvent(new CustomEvent("yield-track", { detail: "t" }));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("t");
  });

  it("renders the chainPicker and footer snippets into their slots", () => {
    const { element } = render({
      apiKey: "key",
      chainPicker: button("Networks"),
      footer: button("Contact support"),
    });

    expect(
      element.querySelector("[slot='chain-picker'] button")?.textContent
    ).toBe("Networks");
    expect(element.querySelector("[slot='footer'] button")?.textContent).toBe(
      "Contact support"
    );
  });

  it("reaches the element's methods through the component and bind:element", async () => {
    const onConfigWarning = vi.fn();
    // What `bind:element` compiles to: a prop with a getter and a setter.
    let bound: YieldWidgetElement | undefined = $state();
    const { component, element } = render({
      apiKey: "key",
      onConfigWarning,
      get element() {
        return bound;
      },
      set element(value) {
        bound = value;
      },
    });

    expect(bound).toBe(element);
    // An unknown topic is reported, so the call is observable without the API.
    component.openHelp("unknown" as never);
    await settle();

    expect(onConfigWarning).toHaveBeenCalledWith(
      expect.objectContaining({ path: "openHelp" })
    );
  });

  it("removes the element on unmount, releasing the page's Widget Instance", async () => {
    const { component } = render({ apiKey: "key" });
    await settle();

    await unmount(component);
    mounted.splice(0);
    flushSync();
    expect(document.querySelector("yield-widget")).toBeNull();

    // A second widget on the page would be refused with `yield-error`.
    await settle();
    const onError = vi.fn();
    render({ apiKey: "key", onError });
    await settle();
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("drift guard", () => {
  it("declares one prop per Host Configuration field and one callback per event", () => {
    expectTypeOf<
      keyof YieldWidgetConfigurationProps
    >().toEqualTypeOf<YieldWidgetProperty>();
    expectTypeOf<
      keyof YieldWidgetCallbackProps
    >().toEqualTypeOf<`on${Capitalize<YieldWidgetEventNames[keyof YieldWidgetEventNames]>}`>();
  });

  it("writes every property in yieldWidgetProperties", () => {
    const values = Object.fromEntries(
      yieldWidgetProperties.map((property) => [property, { property }])
    );
    // One sentinel object per property, whatever its type.
    const { element } = render(values as unknown as YieldWidgetProps);

    for (const property of yieldWidgetProperties) {
      expect(Reflect.get(element, property), property).toBe(values[property]);
    }
  });

  it("calls a callback for every event in yieldWidgetEvents", () => {
    const entries = Object.entries(yieldWidgetEvents);
    const callbacks = Object.fromEntries(
      entries.map(([, name]) => [callbackName(name), vi.fn()])
    );
    const { element } = render({ apiKey: "key", ...callbacks });

    for (const [type, name] of entries) {
      element.dispatchEvent(new CustomEvent(type, { detail: { type } }));
      expect(callbacks[callbackName(name)], type).toHaveBeenCalledWith({
        type,
      });
    }
  });
});

// `YieldWidgetElement` is the type `bind:element` gives.
expectTypeOf<YieldWidgetProps["element"]>().toEqualTypeOf<
  YieldWidgetElement | undefined
>();
