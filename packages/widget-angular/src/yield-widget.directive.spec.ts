import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  type SKAppearance,
  type SKLayout,
  type YieldWidgetConfiguration,
  type YieldWidgetEventDetails,
  yieldWidgetEvents,
  yieldWidgetProperties,
} from "@stakekit/widget";
import { describe, expect, it, vi } from "vitest";

import { YieldWidgetDirective } from "./yield-widget.directive";

type Received = {
  readonly name: keyof YieldWidgetEventDetails;
  readonly detail: unknown;
};

@Component({
  imports: [YieldWidgetDirective],
  template: `
    @if (shown()) {
      <yield-widget
        #widget="yieldWidget"
        [apiKey]="apiKey()"
        [layout]="layout()"
        [appearance]="appearance()"
        [mapWalletFn]="mapWalletFn()"
        variant="default"
        (track)="received.push({ name: 'track', detail: $event })"
        (pageView)="received.push({ name: 'pageView', detail: $event })"
        (mountAnimationComplete)="
          received.push({ name: 'mountAnimationComplete', detail: $event })
        "
        (chainState)="received.push({ name: 'chainState', detail: $event })"
        (configError)="received.push({ name: 'configError', detail: $event })"
        (configWarning)="
          received.push({ name: 'configWarning', detail: $event })
        "
        (error)="received.push({ name: 'error', detail: $event })"
      >
        <span slot="chain-picker">Picker</span>
        <button
          slot="footer"
          type="button"
          (click)="widget.openHelp('getInTouch')"
        >
          Contact support
        </button>
      </yield-widget>
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly widget = viewChild.required(YieldWidgetDirective);
  readonly apiKey = signal("test-key");
  readonly layout = signal<SKLayout | undefined>(undefined);
  readonly appearance = signal<SKAppearance | undefined>({
    colorScheme: "dark",
  });
  readonly mapWalletFn = signal<YieldWidgetConfiguration["mapWalletFn"]>(
    (wallet) => wallet
  );
  readonly received: Array<Received> = [];
}

const render = async () => {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement.querySelector("yield-widget");
  if (!(element instanceof HTMLElement)) throw new Error("No <yield-widget>");
  return { fixture, host: fixture.componentInstance, element };
};

describe("YieldWidgetDirective", () => {
  it("renders the defined <yield-widget> and sets its bound inputs as properties", async () => {
    const { fixture, host } = await render();
    const element = host.widget().element;

    expect(element).toBeInstanceOf(customElements.get("yield-widget") ?? Error);
    expect(element.apiKey).toBe("test-key");
    expect(element.appearance).toBe(host.appearance());
    expect(element.mapWalletFn).toBe(host.mapWalletFn());
    // A static attribute binds the input too.
    expect(element.variant).toBe("default");

    const appearance: SKAppearance = { colorScheme: "light" };
    const mapWalletFn: YieldWidgetConfiguration["mapWalletFn"] = (wallet) =>
      wallet;
    host.appearance.set(appearance);
    host.mapWalletFn.set(mapWalletFn);
    host.layout.set("dashboard");
    await fixture.whenStable();
    expect(element.appearance).toBe(appearance);
    expect(element.mapWalletFn).toBe(mapWalletFn);
    expect(element.layout).toBe("dashboard");
  });

  it("leaves a property alone until its input is defined, and clears it when the input becomes undefined", async () => {
    const { fixture, host } = await render();
    const element = host.widget().element;
    // `layout` is bound but undefined: the element keeps what it was given.
    expect(element.layout).toBeUndefined();
    element.layout = "dashboard";
    host.apiKey.set("other-key");
    await fixture.whenStable();
    expect(element.layout).toBe("dashboard");
    expect(element.apiKey).toBe("other-key");

    host.layout.set("compact");
    await fixture.whenStable();
    expect(element.layout).toBe("compact");

    host.layout.set(undefined);
    await fixture.whenStable();
    expect(element.layout).toBeUndefined();
  });

  it("emits each yield-* event's detail from its output", async () => {
    const { host, element } = await render();
    const sent = Object.entries(yieldWidgetEvents).map(([type, name]) => {
      const detail = { sentAs: type };
      element.dispatchEvent(
        new CustomEvent(type, { detail, bubbles: true, composed: true })
      );
      return { name, detail };
    });

    // The widget may emit its own events too; each one sent arrives once.
    for (const { name, detail } of sent) {
      expect(
        host.received.filter((each) => each.detail === detail),
        name
      ).toEqual([{ name, detail }]);
    }
  });

  it("keeps slotted children in the element's chain-picker and footer slots", async () => {
    const { element } = await render();
    const picker = element.querySelector("[slot='chain-picker']");
    const footer = element.querySelector("[slot='footer']");
    expect(picker?.parentElement).toBe(element);
    expect(footer?.parentElement).toBe(element);
    // The widget renders its chain-picker slot on pages it loads from the API;
    // the footer slot is always there.
    await vi.waitFor(() => expect(footer?.assignedSlot?.name).toBe("footer"), {
      timeout: 10_000,
    });
  });

  it("calls the element's switchChain and openHelp", async () => {
    const { host, element } = await render();
    const widget = host.widget();
    const switchChain = vi.spyOn(widget.element, "switchChain");
    const openHelp = vi.spyOn(widget.element, "openHelp");

    widget.switchChain(10);
    expect(switchChain).toHaveBeenCalledWith(10);

    element.querySelector<HTMLButtonElement>("[slot='footer']")?.click();
    expect(openHelp).toHaveBeenCalledWith("getInTouch");
  });

  it("removes the element, and stops emitting, when it leaves the view", async () => {
    const { fixture, host, element } = await render();
    expect(element.isConnected).toBe(true);

    host.shown.set(false);
    await fixture.whenStable();
    expect(element.isConnected).toBe(false);
    // Its outputs are gone with the view: an event after that reaches no one,
    // and Angular warns of no emit on a destroyed output.
    const consoleWarn = vi.spyOn(console, "warn");
    const detail = { event: "after destroy" };
    element.dispatchEvent(new CustomEvent("yield-track", { detail }));
    expect(host.received.some((each) => each.detail === detail)).toBe(false);
    expect(consoleWarn).not.toHaveBeenCalled();
  });

  it("declares one input per Host Configuration field and one output per yield-* event", () => {
    const definition: unknown = Reflect.get(YieldWidgetDirective, "ɵdir");
    const declared = (key: "inputs" | "outputs") =>
      Object.entries(Reflect.get(Object(definition), key) ?? {});

    expect(new Set(declared("inputs").map(([name]) => name))).toEqual(
      new Set(yieldWidgetProperties)
    );
    expect(new Set(declared("outputs").map(([, name]) => name))).toEqual(
      new Set(Object.values(yieldWidgetEvents))
    );
  });
});
