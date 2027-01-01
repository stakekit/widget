import { afterEach, describe, expect, it, vi } from "vitest";

import { defineYieldWidget } from "../../../src/app/element/define.ts";
import {
  mountYieldWidget,
  type RecordedEvent,
  settle,
  withoutMountAnimation,
} from "../../support/mount-yield-widget.ts";
import { leaveApiUnanswered } from "../../support/unanswered-api.ts";

leaveApiUnanswered();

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
  it("replaces earlier fields, then batches patches and direct writes in order", async () => {
    const widget = await mountYieldWidget(
      { hideGasFee: true },
      {
        setup(element) {
          element.config = { ...base, layout: "dashboard", language: "en" };
          element.update({ language: "fr" });
          element.setAttribute("layout", "compact");
        },
      }
    );
    const { element } = widget;
    expect(element.hideGasFee).toBeUndefined();
    const snapshot = element.config;
    expect(widget.frame()?.dataset.layout).toBe("Compact");
    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");

    element.config = { ...base, layout: "dashboard" };
    element.update({ hideGasFee: true });
    element.hideGasFee = false;
    await settle();
    expect(snapshot.language).toBe("fr");
    expect(element.language).toBeUndefined();
    expect(element.hideGasFee).toBe(false);
    expect(widget.frame()?.dataset.layout).toBe("Dashboard");

    element.update({ layout: undefined });
    await settle();
    expect(widget.frame()?.dataset.layout).toBe("Compact");
    expect(withoutMountAnimation(widget.events)).toEqual([]);
  });

  it("applies a rejected patch with the write that makes the whole valid", async () => {
    const widget = await mountYieldWidget({
      ...base,
      layout: "dashboard",
      borrowEnabled: true,
      language: "en",
    });
    widget.element.update({ layout: "compact", language: "fr" });
    await settle();
    const rejected = {
      issues: [{ path: "layout", message: 'Borrow needs layout "dashboard"' }],
    };
    expect(ofType(widget.events, "yield-config-error")).toEqual([rejected]);
    const language = () =>
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang");
    expect(language()).toBe("en");
    expect(widget.element.config).toMatchObject({
      layout: "compact",
      language: "fr",
    });

    // Moving the element writes nothing, so it reports nothing.
    document.body
      .appendChild(document.createElement("section"))
      .append(widget.element);
    await settle();
    expect(ofType(widget.events, "yield-config-error")).toEqual([rejected]);

    widget.element.update({ hideGasFee: true });
    await settle();
    expect(ofType(widget.events, "yield-config-error")).toEqual([
      rejected,
      rejected,
    ]);

    widget.element.update({ layout: "dashboard" });
    await settle();
    expect(language()).toBe("fr");
    expect(widget.frame()?.dataset.layout).toBe("Dashboard");
    expect(ofType(widget.events, "yield-config-error")).toHaveLength(2);
  });

  it("rejects fixed fields in untyped patches even before the first flush", async () => {
    const widget = await mountYieldWidget(base, {
      setup(element) {
        // @ts-expect-error A script host can pass fields that typed patches exclude.
        element.update({ apiKey: "other" });
      },
    });
    expect(widget.element.apiKey).toBe("key");
    expect(
      ofType(widget.events, "yield-config-error")[0]?.issues[0]?.path
    ).toBe("apiKey");
  });

  it("reports malformed configuration from a script host and recovers", async () => {
    const widget = await mountYieldWidget(
      {},
      {
        setup(element) {
          Reflect.set(element, "config", null);
        },
      }
    );
    expect(
      ofType(widget.events, "yield-config-error")[0]?.issues[0]?.path
    ).toBe("config");
    widget.element.config = base;
    await settle();
    expect(widget.frame()?.dataset.layout).toBe("Compact");
  });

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
    expect(withoutMountAnimation(widget.events)).toEqual([]);

    widget.element.removeAttribute("layout");
    widget.element.setAttribute("hide-gas-fee", "false");
    await settle();
    expect(widget.frame()?.dataset.layout).toBe("Compact");
    expect(widget.element.layout).toBeUndefined();
    expect(widget.element.hideGasFee).toBe(false);
  });

  it("reads the empty values frameworks write for an unset binding as unset", async () => {
    const widget = await mountYieldWidget({
      ...base,
      language: "fr",
      layout: "dashboard",
      initialChain: 10,
    });

    // Vue, over two strings and a number.
    await widget.update({ language: "", layout: "", initialChain: 0 });
    expect(widget.frame()?.dataset.layout).toBe("Compact");
    expect(widget.element.config).toEqual(base);

    // Preact, over a number.
    await widget.update({ initialChain: 10 });
    await widget.update({ initialChain: "" });
    expect(widget.element.config).toEqual(base);
    expect(withoutMountAnimation(widget.events)).toEqual([]);
  });

  it("reads an empty boolean as Vue's bare attribute, or as Preact unsetting it", async () => {
    const widget = await mountYieldWidget({ ...base, hideGasFee: "" });
    expect(widget.element.hideGasFee).toBe(true);

    for (const bound of [true, false]) {
      await widget.update({ hideGasFee: bound });
      await widget.update({ hideGasFee: "" });
      expect(widget.element.hideGasFee).toBeUndefined();

      // The same writes in one batch.
      widget.element.hideGasFee = bound;
      await widget.update({ hideGasFee: "" });
      expect(widget.element.hideGasFee).toBeUndefined();
    }
    expect(withoutMountAnimation(widget.events)).toEqual([]);
  });

  it("reads an empty object or function field as unset, and applies later updates", async () => {
    const widget = await mountYieldWidget({
      ...base,
      tokenIconMapping: { ETH: "https://icons.test/eth.svg" },
    });
    await widget.update({
      appearance: "",
      chainIconMapping: "",
      customTranslations: "",
      mapWalletFn: "",
      preferredTokenYieldsPerNetwork: "",
      tokenIconMapping: "",
      validatorsConfig: "",
      walletPolicy: "",
      yieldCategoryOrder: "",
      yieldProviderOrder: "",
    });
    expect(widget.element.config).toEqual(base);

    await widget.update({ language: "fr" });
    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");
    expect(withoutMountAnimation(widget.events)).toEqual([]);
  });

  it("reports an empty host wallet as invalid", async () => {
    const widget = await mountYieldWidget({ ...base, externalProviders });
    await widget.update({ externalProviders: "" });

    expect(ofType(widget.events, "yield-config-error")).toEqual([
      { issues: [{ path: "externalProviders", message: "invalid value" }] },
    ]);
  });

  it("rejects an empty value in `update()` and `config`", async () => {
    const widget = await mountYieldWidget(base);
    // @ts-expect-error A script host can pass a value that typed patches exclude.
    widget.element.update({ language: "" });
    await settle();
    Reflect.set(widget.element, "config", { ...base, layout: "" });
    await settle();
    Reflect.set(widget.element, "config", { ...base, tokenIconMapping: "" });
    await settle();

    expect(ofType(widget.events, "yield-config-error")).toEqual([
      { issues: [{ path: "language", message: "invalid value" }] },
      { issues: [{ path: "layout", message: "invalid value" }] },
      { issues: [{ path: "tokenIconMapping", message: "invalid value" }] },
    ]);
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

    expect(withoutMountAnimation(widget.events)).toEqual([]);
    expect(widget.frame()?.dataset.layout).toBe("Dashboard");
    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");
  });

  it("takes the box the page gives it, and hides with `hidden`", async () => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.width = "700px";
    const style = document.createElement("style");
    style.textContent = "yield-widget { width: 360px; margin: 24px auto }";
    container.append(style);
    const { element } = await mountYieldWidget(base, { container });

    const box = element.getBoundingClientRect();
    expect(box.width).toBe(360);
    expect(box.left - container.getBoundingClientRect().left).toBe(170);
    expect(box.height).toBeGreaterThan(0);

    element.hidden = true;
    expect(element.checkVisibility()).toBe(false);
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

    expect(withoutMountAnimation(widget.events)).toEqual([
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

    await widget.update({ apiKey: "other", institutionalWallets: true });
    await widget.update({ apiKey: "another", hideGasFee: true });

    expect(withoutMountAnimation(widget.events)).toEqual([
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
          path: "institutionalWallets",
          message:
            "is read when the wallets start; replace the element to change it",
        },
      },
    ]);
    // The host reads back what it wrote.
    expect(widget.element.apiKey).toBe("another");
  });

  it("keeps the latest host wallet when a replacement omits it", async () => {
    const widget = await mountYieldWidget({ ...base, externalProviders });
    const current = {
      type: "generic",
      provider: wallet,
      currentAddress: "",
    } as const;
    widget.element.update({ externalProviders: current });
    await settle();
    widget.element.config = base;
    await settle();
    expect(
      ofType(widget.events, "yield-config-error")[0]?.issues[0]?.path
    ).toBe("externalProviders");
    expect(widget.element.externalProviders).toBe(current);
    widget.element.update({ language: "fr" });
    await settle();
    expect(ofType(widget.events, "yield-config-error")).toHaveLength(1);
    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");
  });

  it("refuses to add externalProviders after mount", async () => {
    const widget = await mountYieldWidget(base);

    await widget.update({ externalProviders });

    expect(withoutMountAnimation(widget.events)).toEqual([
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

    expect(withoutMountAnimation(widget.events)).toEqual([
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
    expect(withoutMountAnimation(widget.events)).toEqual([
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

describe("logging", () => {
  /** The messages logged while `run` runs. */
  const logged = async (run: () => Promise<void>) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await run();
      return log.mock.calls.map((args) => args.join(" "));
    } finally {
      log.mockRestore();
    }
  };

  it("logs an invalid initial Host Configuration as an error", async () => {
    const lines = await logged(async () => {
      await mountYieldWidget({ ...base, borrowEnabled: true });
    });

    expect(lines).toContainEqual(
      expect.stringMatching(/ERROR .*Initial Widget Configuration is invalid/)
    );
  });

  it("logs rejected updates and ignored values as warnings", async () => {
    const widget = await mountYieldWidget(base);

    const lines = await logged(async () => {
      await widget.update({ yieldGrouping: "nested" as "flat" });
      await widget.update({ yieldGrouping: undefined, apiKey: "other" });
      await widget.update({
        apiKey: "key",
        appearance: { colors: { light: { accent: 4 } } },
      });
    });

    expect(lines).toEqual([
      expect.stringMatching(/WARN .*Widget Configuration update rejected/),
      expect.stringMatching(/WARN .*Host Configuration values ignored/),
      expect.stringMatching(/WARN .*Host Configuration values ignored/),
    ]);
  });
});

describe("chain state and methods", () => {
  it("warns on switchChain without a connected wallet", async () => {
    const widget = await mountYieldWidget(base);

    await widget.switchChain(1);

    expect(withoutMountAnimation(widget.events)).toEqual([
      {
        type: "yield-config-warning",
        detail: {
          path: "switchChain",
          message: "1 is not a chain the widget can switch to",
        },
      },
    ]);
  });
});

describe("part", () => {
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
  it("closes the Widget Instance on removal and starts a fresh one when inserted again", async () => {
    const widget = await mountYieldWidget(base);
    await widget.update({ apiKey: "other" });

    await widget.unmount();
    expect(widget.root.querySelector("[data-sk-root]")).toBeNull();

    document.body.append(widget.element);
    await settle();
    await widget.update({ apiKey: "another" });

    expect(widget.root.querySelector("[data-sk-root]")).not.toBeNull();
    // A fresh Widget Instance: the mount values reset.
    expect(
      ofType(widget.events, "yield-config-warning").map(({ path }) => path)
    ).toEqual(["apiKey", "apiKey"]);
  });

  it("starts from what was last accepted when inserted again after a rejected update", async () => {
    const widget = await mountYieldWidget({ ...base, language: "fr" });
    await widget.update({ language: "de" });
    await widget.unmount();

    document.body.append(widget.element);
    await settle();

    expect(
      widget.root.querySelector('[data-testid="widget-unavailable"]')
    ).toBeNull();
    expect(
      widget.root.querySelector("[data-sk-root]")?.getAttribute("lang")
    ).toBe("fr");
    expect(ofType(widget.events, "yield-config-error")).toEqual([
      { issues: [{ path: "language", message: "invalid value" }] },
    ]);
  });

  it("refuses a second widget in the document", async () => {
    await mountYieldWidget(base);
    const second = await mountYieldWidget(base);

    expect(
      second.root.querySelector('[data-testid="widget-refused"]')?.textContent
    ).toContain("Only one widget per page");
    expect(withoutMountAnimation(second.events)).toEqual([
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
    expect(withoutMountAnimation(second.events)).toHaveLength(1);
  });

  it("lets the next element connected after the first is removed mount", async () => {
    const first = await mountYieldWidget(base);
    await first.unmount();

    const next = await mountYieldWidget(base);

    expect(withoutMountAnimation(next.events)).toEqual([]);
    expect(next.frame()?.dataset.layout).toBe("Compact");
  });
});
