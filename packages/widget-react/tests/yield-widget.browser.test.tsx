import {
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
  type YieldWidgetEventDetails,
  type YieldWidgetEventNames,
  type YieldWidgetProperty,
  yieldWidgetEvents,
  yieldWidgetProperties,
} from "@stakekit/widget";
import { createRef, version } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import {
  YieldWidget,
  type YieldWidgetConfigurationProps,
  type YieldWidgetEventProps,
  type YieldWidgetProps,
} from "../src/index.tsx";

declare const __REACT_MAJOR__: string;

const element = () => {
  const found = document.querySelector("yield-widget");
  if (found === null) throw new Error("No <yield-widget> in the document");
  return found;
};

/** Counts the writes to `field` on `target`, still applying each. */
const countWrites = (
  target: YieldWidgetElement,
  field: YieldWidgetProperty
) => {
  const accessor = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(target),
    field
  );
  const writes: Array<unknown> = [];
  Object.defineProperty(target, field, {
    configurable: true,
    get: () => accessor?.get?.call(target),
    set: (value: unknown) => {
      writes.push(value);
      accessor?.set?.call(target, value);
    },
  });
  return writes;
};

const callbackProp = (name: string) =>
  `on${name.charAt(0).toUpperCase()}${name.slice(1)}`;

describe(`<YieldWidget> on React ${__REACT_MAJOR__}`, () => {
  it("runs on the React version under test", () => {
    expect(version.split(".")[0]).toBe(__REACT_MAJOR__);
  });

  it("renders <yield-widget> and sets its props as element properties", async () => {
    const appearance = { colorScheme: "dark" } as const;
    const mapWalletFn: YieldWidgetConfiguration["mapWalletFn"] = (wallets) =>
      wallets;
    const screen = await render(
      <YieldWidget
        apiKey="key"
        layout="dashboard"
        appearance={appearance}
        mapWalletFn={mapWalletFn}
        className="host-widget"
      />
    );

    const widget = element();
    expect(widget).toBeInstanceOf(customElements.get("yield-widget"));
    expect(widget.className).toBe("host-widget");
    expect(widget.apiKey).toBe("key");
    expect(widget.layout).toBe("dashboard");
    expect(widget.appearance).toBe(appearance);
    expect(widget.mapWalletFn).toBe(mapWalletFn);
    expect(widget.hideGasFee).toBeUndefined();

    // An unchanged prop is not written again; a changed one is; a removed one
    // is set to undefined.
    const appearanceWrites = countWrites(widget, "appearance");
    const layoutWrites = countWrites(widget, "layout");
    await screen.rerender(
      <YieldWidget apiKey="key" layout="dashboard" hideGasFee />
    );
    expect(layoutWrites).toEqual([]);
    expect(appearanceWrites).toEqual([undefined]);
    expect(widget.appearance).toBeUndefined();
    expect(widget.mapWalletFn).toBeUndefined();
    expect(widget.hideGasFee).toBe(true);
    expect(element()).toBe(widget);
  });

  it("calls the latest event callback with the event's detail", async () => {
    const first =
      vi.fn<(detail: YieldWidgetEventDetails["chainState"]) => void>();
    const latest =
      vi.fn<(detail: YieldWidgetEventDetails["chainState"]) => void>();
    const screen = await render(
      <YieldWidget apiKey="key" onChainState={first} />
    );
    await screen.rerender(<YieldWidget apiKey="key" onChainState={latest} />);

    const detail = { selectedChainId: 1, chainIds: [1, 10] };
    element().dispatchEvent(new CustomEvent("yield-chain-state", { detail }));

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledExactlyOnceWith(detail);
  });

  it("renders chainPicker and footer into their slots", async () => {
    const screen = await render(
      <YieldWidget
        apiKey="key"
        chainPicker={<select aria-label="Network" />}
        footer={<button type="button">Contact support</button>}
      />
    );

    // The widget shows its chain-picker slot only while a wallet that can
    // switch chains is connected; the footer slot always.
    const picker = element().querySelector("select[aria-label='Network']");
    expect(picker?.parentElement?.slot).toBe("chain-picker");
    expect(picker?.parentElement?.parentElement).toBe(element());
    const footer = screen
      .getByRole("button", { name: "Contact support" })
      .element();
    expect(footer.parentElement?.assignedSlot?.name).toBe("footer");

    // Without a chainPicker the widget keeps its own picker: nothing is slotted.
    await screen.rerender(<YieldWidget apiKey="key" />);
    expect(element().children).toHaveLength(0);
  });

  it("forwards the ref to the element, whose methods reach the widget", async () => {
    const ref = createRef<YieldWidgetElement>();
    const onConfigWarning =
      vi.fn<(detail: YieldWidgetEventDetails["configWarning"]) => void>();
    await render(
      <YieldWidget ref={ref} apiKey="key" onConfigWarning={onConfigWarning} />
    );

    expect(ref.current).toBe(element());
    // No wallet is connected, so the widget refuses the switch.
    ref.current?.switchChain(10);
    await vi.waitFor(() => {
      expect(onConfigWarning).toHaveBeenCalledWith(
        expect.objectContaining({ path: "switchChain" })
      );
    });
  });

  it("removes the element on unmount, so another widget can mount", async () => {
    const onError = vi.fn();
    const first = await render(<YieldWidget apiKey="key" />);
    // Two at once: the second is refused.
    const second = await render(<YieldWidget apiKey="key" onError={onError} />);
    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledOnce();
    });
    await second.unmount();
    await first.unmount();
    expect(document.querySelector("yield-widget")).toBeNull();

    const onErrorAfter = vi.fn();
    const onConfigWarning = vi.fn();
    const ref = createRef<YieldWidgetElement>();
    await render(
      <YieldWidget
        ref={ref}
        apiKey="key"
        onError={onErrorAfter}
        onConfigWarning={onConfigWarning}
      />
    );
    // A refused widget ignores its methods; this one answers them.
    ref.current?.openHelp("unknown" as never);
    await vi.waitFor(() => {
      expect(onConfigWarning).toHaveBeenCalled();
    });
    expect(onErrorAfter).not.toHaveBeenCalled();
  });

  it("hydrates server HTML, then renders the element with its props", async () => {
    const props: YieldWidgetProps = {
      apiKey: "key",
      layout: "dashboard",
      footer: <button type="button">Contact support</button>,
    };
    const container = document.createElement("div");
    container.innerHTML = renderToString(<YieldWidget {...props} />);
    document.body.append(container);
    // The server renders nothing for the element to upgrade too early.
    expect(container.innerHTML).toBe("");

    // A hydration mismatch is a console error.
    const consoleError = vi.spyOn(console, "error");
    const root = hydrateRoot(container, <YieldWidget {...props} />);
    try {
      await vi.waitFor(() => {
        expect(element().layout).toBe("dashboard");
      });
      expect(element().apiKey).toBe("key");
      expect(container.querySelector("[slot='footer'] button")).not.toBeNull();
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      root.unmount();
      container.remove();
      consoleError.mockRestore();
    }
  });
});

/**
 * The drift guard: the component's props are the element's properties and
 * events, as `@stakekit/widget` lists them.
 */
describe("props follow the element's contract", () => {
  it("declares one prop per property and one callback per event", () => {
    expectTypeOf<
      keyof YieldWidgetConfigurationProps
    >().toEqualTypeOf<YieldWidgetProperty>();
    expectTypeOf<
      keyof YieldWidgetEventProps
    >().toEqualTypeOf<`on${Capitalize<YieldWidgetEventNames[keyof YieldWidgetEventNames]>}`>();
  });

  it("sets every listed property and calls back for every listed event", async () => {
    const values = Object.fromEntries(
      yieldWidgetProperties.map((field) => [field, { field }])
    );
    const callbacks = Object.fromEntries(
      Object.values(yieldWidgetEvents).map((name) => [
        callbackProp(name),
        vi.fn(),
      ])
    );
    await render(
      <YieldWidget
        {...(values as unknown as YieldWidgetConfigurationProps)}
        {...callbacks}
      />
    );

    const widget = element();
    for (const field of yieldWidgetProperties) {
      expect(Reflect.get(widget, field), field).toBe(values[field]);
    }
    for (const [type, name] of Object.entries(yieldWidgetEvents)) {
      const detail = { type };
      widget.dispatchEvent(new CustomEvent(type, { detail }));
      expect(callbacks[callbackProp(name)], type).toHaveBeenCalledWith(detail);
    }
  });
});
