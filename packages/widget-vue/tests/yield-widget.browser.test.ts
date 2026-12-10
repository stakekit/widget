import {
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
  yieldWidgetEvents,
  yieldWidgetProperties,
} from "@stakekit/widget";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import {
  type App,
  createApp,
  h,
  nextTick,
  reactive,
  ref,
  type VNode,
} from "vue";

import { YieldWidget, type YieldWidgetExposed } from "../src/index.ts";

let app: App | undefined;

const mount = (render: () => VNode) => {
  const container = document.createElement("div");
  document.body.append(container);
  app = createApp({ render });
  app.mount(container);
  return container;
};

const widgetElement = () => {
  const element = document.querySelector("yield-widget");
  if (!element) throw new Error("No <yield-widget> rendered");
  return element;
};

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
});

describe("YieldWidget", () => {
  it("declares every Host Configuration field as a prop and every event as an emit", () => {
    expect(Object.keys(YieldWidget.props)).toEqual([...yieldWidgetProperties]);
    expect(Object.keys(YieldWidget.emits ?? {})).toEqual(
      Object.values(yieldWidgetEvents)
    );
  });

  it("renders <yield-widget> with its props set as element properties", () => {
    const appearance = { colorScheme: "dark" } as const;
    const mapWalletFn: NonNullable<YieldWidgetConfiguration["mapWalletFn"]> = (
      wallet
    ) => wallet;
    mount(() =>
      h(YieldWidget, {
        apiKey: "key",
        layout: "dashboard",
        appearance,
        mapWalletFn,
        "hide-gas-fee": "",
      })
    );

    const element = widgetElement();
    expect(element).toBeInstanceOf(customElements.get("yield-widget"));
    expect(element.apiKey).toBe("key");
    expect(element.layout).toBe("dashboard");
    expect(element.appearance).toBe(appearance);
    expect(element.mapWalletFn).toBe(mapWalletFn);
    // A bare boolean attribute is `true`, as in `<YieldWidget hide-gas-fee />`.
    expect(element.hideGasFee).toBe(true);
    expect(element.hideNetworkLogo).toBeUndefined();
  });

  it("sets a changed prop, unsets a removed one and leaves unset ones alone", async () => {
    const state = reactive<{
      layout?: "dashboard" | "compact";
      apiKey: string;
    }>({ apiKey: "key", layout: "dashboard" });
    mount(() => h(YieldWidget, { ...state }));
    const element = widgetElement();
    // A host write to a property the component leaves unset survives renders.
    element.hideGasFee = true;

    state.apiKey = "other";
    await nextTick();
    expect(element.apiKey).toBe("other");
    expect(element.layout).toBe("dashboard");
    expect(element.hideGasFee).toBe(true);

    delete state.layout;
    await nextTick();
    expect(element.layout).toBeUndefined();
    expect(element.hideGasFee).toBe(true);
  });

  it("emits each yield-* event under its wrapper name with the event's detail", async () => {
    const onChainState = vi.fn();
    const onConfigError = vi.fn();
    const onTrack = vi.fn();
    mount(() =>
      h(YieldWidget, {
        apiKey: "key",
        // Rejected by the element: its yield-config-error reaches onConfigError.
        layout: "sideways" as "dashboard",
        onChainState,
        onConfigError,
        onTrack,
      })
    );
    const element = widgetElement();
    const chainState = { selectedChainId: 1, chainIds: [1, 10] };
    element.dispatchEvent(
      new CustomEvent("yield-chain-state", { detail: chainState })
    );

    expect(onChainState).toHaveBeenCalledWith(chainState);
    await vi.waitFor(() => {
      expect(onConfigError).toHaveBeenCalledWith({
        issues: [expect.objectContaining({ path: "layout" })],
      });
    });
    expect(onTrack).not.toHaveBeenCalled();
  });

  it("puts the chain-picker and footer slots into the element's slots", async () => {
    mount(() =>
      h(
        YieldWidget,
        { apiKey: "key" },
        {
          "chain-picker": () => h("select", { "aria-label": "Network" }),
          footer: () => [h("button", { type: "button" }, "Contact support")],
        }
      )
    );
    const element = widgetElement();
    // Each slot's content sits in one `display: contents` box per slot.
    expect(
      [...element.children].map((child) => [
        child.slot,
        child instanceof HTMLElement ? child.style.display : null,
        child.innerHTML,
      ])
    ).toEqual([
      ["chain-picker", "contents", '<select aria-label="Network"></select>'],
      ["footer", "contents", '<button type="button">Contact support</button>'],
    ]);
    // The footer slot renders without API data (the chain picker's needs it).
    await expect
      .element(page.getByRole("button", { name: "Contact support" }))
      .toBeVisible();
    expect(
      element.shadowRoot
        ?.querySelector<HTMLSlotElement>("slot[name='footer']")
        ?.assignedElements()
    ).toEqual([element.children[1]]);
  });

  it("reaches the element and its methods through a template ref", async () => {
    const widget = ref<YieldWidgetExposed | null>(null);
    mount(() => h(YieldWidget, { ref: widget, apiKey: "key" }));
    const element = widgetElement();
    const switchChain = vi.spyOn(element, "switchChain");

    expect(widget.value?.element).toBe(element);
    widget.value?.switchChain(10);
    expect(switchChain).toHaveBeenCalledWith(10);

    widget.value?.openHelp("getInTouch");
    await expect
      .element(page.getByRole("dialog", { name: "Need help?" }))
      .toBeVisible();
  });

  it("removes the element on unmount, so another widget can mount", async () => {
    mount(() => h(YieldWidget, { apiKey: "key" }));
    const first = widgetElement();
    app?.unmount();
    app = undefined;
    expect(first.isConnected).toBe(false);

    const onError = vi.fn();
    mount(() => h(YieldWidget, { apiKey: "key", onError }));
    const second: YieldWidgetElement = widgetElement();
    expect(second).not.toBe(first);
    await expect
      .element(page.getByRole("dialog", { name: "Need help?" }))
      .not.toBeInTheDocument();
    second.openHelp("getInTouch");
    await expect
      .element(page.getByRole("dialog", { name: "Need help?" }))
      .toBeVisible();
    expect(onError).not.toHaveBeenCalled();
  });
});
