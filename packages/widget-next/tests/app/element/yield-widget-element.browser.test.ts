import { afterEach, describe, expect, it } from "vitest";

import { defineYieldWidget } from "../../../src/app/element/define.ts";
import {
  mountYieldWidget,
  type RecordedEvent,
  settle,
} from "../../support/mount-yield-widget.ts";

const base = { apiKey: "key" };

const wallet = {
  signMessage: async () => ({ type: "cancelled" as const }),
  switchChain: async () => {},
  sendTransaction: async () => ({ type: "cancelled" as const }),
};

/** A host wallet on Ethereum that can switch to Optimism and Arbitrum. */
const externalProviders = {
  type: "generic",
  currentAddress: "0x0000000000000000000000000000000000000001",
  currentChain: 1,
  supportedChainIds: [1, 10, 42161],
  provider: wallet,
};

const ofType = <K extends RecordedEvent["type"]>(
  events: ReadonlyArray<RecordedEvent>,
  type: K
) =>
  events.flatMap((event) =>
    event.type === type
      ? [event.detail as Extract<RecordedEvent, { type: K }>["detail"]]
      : []
  );

afterEach(() => {
  document.body.replaceChildren();
});

describe("Host Configuration properties and attributes", () => {
  it("renders from properties and kebab-case attributes", async () => {
    const widget = await mountYieldWidget(base, {
      setup: (element) => {
        element.setAttribute("language", "fr");
        element.setAttribute("layout", "dashboard");
        element.setAttribute("hide-gas-fee", "");
      },
    });

    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");
    expect(widget.frame()?.dataset.layout).toBe("Dashboard");
    expect(widget.element.hideGasFee).toBe(true);
    expect(widget.element.language).toBe("fr");
    expect(widget.events).toEqual([]);

    widget.element.removeAttribute("layout");
    widget.element.setAttribute("hide-gas-fee", "false");
    await settle();
    expect(widget.frame()?.dataset.layout).toBe("Compact");
    expect(widget.element.layout).toBeUndefined();
    expect(widget.element.hideGasFee).toBe(false);
  });

  it("passes object and function properties by reference", async () => {
    const tokenIconMapping = () => "https://icons.test/token.svg";
    const appearance = { colorScheme: "dark" as const };
    const widget = await mountYieldWidget({
      ...base,
      tokenIconMapping,
      appearance,
    });

    expect(widget.element.tokenIconMapping).toBe(tokenIconMapping);
    expect(widget.element.appearance).toBe(appearance);
  });

  it("checks the writes of one task as one Widget Configuration", async () => {
    const widget = await mountYieldWidget(base);

    // Alone, the second write is invalid; the third makes the batch valid.
    widget.element.layout = "dashboard";
    widget.element.language = "de" as "en";
    widget.element.language = "fr";
    await settle();

    expect(widget.events).toEqual([]);
    expect(widget.frame()?.dataset.layout).toBe("Dashboard");
    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");
  });

  it("mounts once, after the writes of the task that connected it", async () => {
    defineYieldWidget();
    const element = document.createElement("yield-widget");
    const errors: Array<unknown> = [];
    element.addEventListener("yield-config-error", (event) =>
      errors.push(event)
    );

    // A host that connects first and writes after, in the same task: the
    // language is invalid until its last write.
    document.body.append(element);
    element.apiKey = "key";
    element.language = "de" as "en";
    element.language = "en";
    await settle();

    expect(errors).toEqual([]);
    expect(
      element.shadowRoot?.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("en");
  });

  it("rejects an invalid update whole and keeps what applied", async () => {
    const widget = await mountYieldWidget({ ...base, language: "fr" });

    widget.element.layout = "dashboard";
    widget.element.yieldGrouping = "nested" as "flat";
    await settle();

    expect(widget.events).toEqual([
      {
        type: "yield-config-error",
        detail: {
          issues: [{ path: "yieldGrouping", message: "invalid value" }],
        },
      },
    ]);
    expect(widget.frame()?.dataset.layout).toBe("Compact");
    expect(
      widget.root.querySelector('[data-testid="widget-unavailable"]')
    ).toBeNull();
  });

  it("keeps mount-fixed and Wallet Topology fields, warning once each", async () => {
    const widget = await mountYieldWidget(base);

    await widget.update({ apiKey: "other", isSafe: true });
    await widget.update({ apiKey: "another", hideGasFee: true });

    expect(widget.events).toEqual([
      {
        type: "yield-config-warning",
        detail: {
          path: "apiKey",
          message: "is read at mount; replace the element to change it",
        },
      },
      {
        type: "yield-config-warning",
        detail: {
          path: "isSafe",
          message:
            "is read when the wallets start; replace the element to change it",
        },
      },
    ]);
    // The host reads back what it wrote.
    expect(widget.element.apiKey).toBe("another");
  });

  it("refuses to add externalProviders after mount", async () => {
    const widget = await mountYieldWidget(base);

    await widget.update({ externalProviders });

    expect(widget.events).toEqual([
      {
        type: "yield-config-error",
        detail: {
          issues: [
            {
              path: "externalProviders",
              message:
                "cannot be added or removed after mount; replace the element to change it",
            },
          ],
        },
      },
    ]);
  });

  it("warns once about an invalid appearance value and applies the rest", async () => {
    const widget = await mountYieldWidget({
      ...base,
      appearance: { colors: { light: { accent: 4 } } },
    });
    await widget.update({ layout: "dashboard" });

    expect(widget.events).toEqual([
      {
        type: "yield-config-warning",
        detail: {
          path: "appearance.colors.light.accent",
          message: "invalid value dropped",
        },
      },
    ]);
    expect(widget.frame()?.dataset.layout).toBe("Dashboard");
  });
});

describe("Invalid initial Host Configuration", () => {
  it("shows the widget-unavailable notice, reports the issues and keeps the footer", async () => {
    const footer = document.createElement("p");
    footer.textContent = "host content";
    const widget = await mountYieldWidget(
      // Borrow requires the dashboard Layout.
      { ...base, borrowEnabled: true, layout: "compact" },
      { slots: { footer } }
    );

    const notice = widget.root.querySelector(
      '[data-testid="widget-unavailable"]'
    );
    expect(notice?.textContent).toContain("Something went wrong");
    expect(
      widget.root
        .querySelector<HTMLSlotElement>('slot[name="footer"]')
        ?.assignedElements()
    ).toEqual([footer]);
    expect(footer.checkVisibility()).toBe(true);
    expect(widget.events).toEqual([
      {
        type: "yield-config-error",
        detail: {
          issues: [
            { path: "layout", message: 'Borrow needs layout "dashboard"' },
          ],
        },
      },
    ]);
  });

  it("mounts the widget once a valid Host Configuration arrives", async () => {
    const widget = await mountYieldWidget({ language: "fr" });
    expect(
      widget.root.querySelector('[data-testid="widget-unavailable"]')
    ).not.toBeNull();
    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");

    await widget.update(base);

    expect(
      widget.root.querySelector('[data-testid="widget-unavailable"]')
    ).toBeNull();
    expect(widget.frame()?.dataset.layout).toBe("Compact");
  });
});

describe("chain state and methods", () => {
  it("dispatches yield-chain-state after the flush that sets it and after switchChain", async () => {
    const widget = await mountYieldWidget({ ...base, externalProviders });

    await widget.switchChain(10);
    // The host wallet reports the chain it switched to.
    await widget.update({
      externalProviders: {
        ...externalProviders,
        currentChain: 10,
        supportedChainIds: [1, 10],
      },
    });

    expect(ofType(widget.events, "yield-chain-state")).toEqual([
      { selectedChainId: 1, chainIds: [1, 10, 42161] },
      { selectedChainId: 10, chainIds: [1, 10, 42161] },
      { selectedChainId: 10, chainIds: [1, 10] },
    ]);
  });

  it("warns on switchChain to a chain the wallet cannot switch to", async () => {
    const widget = await mountYieldWidget({ ...base, externalProviders });

    await widget.switchChain(137);

    expect(widget.events.at(-1)).toEqual({
      type: "yield-config-warning",
      detail: {
        path: "switchChain",
        message: "137 is not a chain the widget can switch to",
      },
    });
  });

  it("warns on switchChain without a connected wallet", async () => {
    const widget = await mountYieldWidget(base);

    await widget.switchChain(1);

    expect(widget.events).toEqual([
      {
        type: "yield-config-warning",
        detail: {
          path: "switchChain",
          message: "1 is not a chain the widget can switch to",
        },
      },
    ]);
  });

  it("accepts openHelp for each help topic and warns on another", async () => {
    const widget = await mountYieldWidget(base);

    await widget.openHelp("getInTouch");
    await widget.openHelp("whatIsStakeKit");
    await widget.openHelp("faq" as "getInTouch");

    expect(widget.events).toEqual([
      {
        type: "yield-config-warning",
        detail: {
          path: "openHelp",
          message: "faq is not a help topic: use getInTouch or whatIsStakeKit",
        },
      },
    ]);
  });
});

describe("slots and part", () => {
  it("projects the chain-picker slot inside the frame and the footer below it", async () => {
    const picker = document.createElement("select");
    const footer = document.createElement("button");
    footer.textContent = "Get in touch";
    const widget = await mountYieldWidget(base, {
      slots: { "chain-picker": picker, footer },
    });

    const frame = widget.frame();
    const chainSlot = widget.root.querySelector<HTMLSlotElement>(
      'slot[name="chain-picker"]'
    );
    const footerSlot = widget.root.querySelector<HTMLSlotElement>(
      'slot[name="footer"]'
    );
    expect(chainSlot?.assignedElements()).toEqual([picker]);
    expect(frame?.contains(chainSlot ?? null)).toBe(true);
    expect(footerSlot?.assignedElements()).toEqual([footer]);
    expect(frame?.contains(footerSlot ?? null)).toBe(false);
    expect(footer.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      frame?.getBoundingClientRect().bottom ?? Infinity
    );
  });

  it("exposes the frame as the only part", async () => {
    const widget = await mountYieldWidget(base);

    expect([...widget.root.querySelectorAll("[part]")]).toEqual([
      widget.frame(),
    ]);
    expect(widget.root.mode).toBe("open");
  });

  it("does not delegate focus", async () => {
    const widget = await mountYieldWidget(base);

    expect(widget.root.delegatesFocus).toBe(false);
  });
});

describe("Widget Instance lifecycle", () => {
  it("keeps the root across a synchronous move", async () => {
    const widget = await mountYieldWidget({ ...base, externalProviders });
    await widget.switchChain(10);
    const content = widget.root.firstElementChild;

    document.body
      .appendChild(document.createElement("section"))
      .append(widget.element);
    await settle();
    await widget.switchChain(42161);

    expect(widget.root.firstElementChild).toBe(content);
    expect(ofType(widget.events, "yield-chain-state").at(-1)).toEqual({
      selectedChainId: 42161,
      chainIds: [1, 10, 42161],
    });
  });

  it("closes the Widget Instance on removal and starts a fresh one when inserted again", async () => {
    const widget = await mountYieldWidget({ ...base, externalProviders });
    await widget.switchChain(10);
    await widget.update({ apiKey: "other" });

    await widget.unmount();
    expect(widget.root.querySelector("[data-sk-root]")).toBeNull();

    document.body.append(widget.element);
    await settle();
    await widget.update({ apiKey: "another" });

    expect(widget.root.querySelector("[data-sk-root]")).not.toBeNull();
    // A fresh Widget Instance: the chain selection and the mount values reset.
    expect(ofType(widget.events, "yield-chain-state")).toEqual([
      { selectedChainId: 1, chainIds: [1, 10, 42161] },
      { selectedChainId: 10, chainIds: [1, 10, 42161] },
      { selectedChainId: 1, chainIds: [1, 10, 42161] },
    ]);
    expect(
      ofType(widget.events, "yield-config-warning").map(({ path }) => path)
    ).toEqual(["apiKey", "apiKey"]);
  });

  it("refuses a second widget in the document and keeps the first working", async () => {
    const first = await mountYieldWidget({ ...base, externalProviders });
    const second = await mountYieldWidget(base);

    expect(
      second.root.querySelector('[data-testid="widget-refused"]')?.textContent
    ).toContain("Only one widget per page");
    expect(second.events).toEqual([
      {
        type: "yield-error",
        detail: {
          message:
            "Only one <yield-widget> per document is supported; this one does not render the widget.",
        },
      },
    ]);
    // A refused element applies no configuration.
    await second.update({ language: "de" as "en" });
    expect(second.events).toHaveLength(1);

    await first.switchChain(10);
    expect(
      ofType(first.events, "yield-chain-state").at(-1)?.selectedChainId
    ).toBe(10);
  });

  it("lets the next element connected after the first is removed mount", async () => {
    const first = await mountYieldWidget(base);
    await first.unmount();

    const next = await mountYieldWidget(base);

    expect(next.events).toEqual([]);
    expect(next.frame()?.dataset.layout).toBe("Compact");
  });
});
