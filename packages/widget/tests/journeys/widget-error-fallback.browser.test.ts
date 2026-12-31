import { onTestFinished } from "vitest";

import { setup } from "./external-provider/setup.ts";
import type { WidgetConfig } from "./support/contract.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it, vi } from "./support/test-extend.ts";

const externalProviders = {
  type: "generic",
  provider: {
    signMessage: async () => ({ type: "success", signature: "hash" }) as const,
    switchChain: async () => {},
    sendTransaction: async () => ({ type: "success", txHash: "hash" }) as const,
  },
  currentAddress: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
} satisfies WidgetConfig["externalProviders"];

/** Keeps the errors the failure reports out of the console, for one test. */
const silenceConsoleErrors = () => {
  // The browser setup already spies console.error to filter known noise.
  const consoleError = vi.spyOn(console, "error");
  const filter = consoleError.getMockImplementation();
  consoleError.mockImplementation(() => undefined);
  onTestFinished(() => {
    if (filter) consoleError.mockImplementation(filter);
    else consoleError.mockRestore();
  });
};

describe("Widget error fallback", () => {
  // Removing the external provider after Wallet Bootstrap is refused
  // (spec §2): the widget keeps its mount value and keeps working.
  it("keeps working and reports a yield-config-error when the host removes the external provider", async ({
    worker,
  }) => {
    setup(worker);
    const configErrors = vi.fn();
    const app = await mountWidget(
      { externalProviders },
      { listeners: { "yield-config-error": configErrors } }
    );

    await app.update({ externalProviders: undefined });

    await expect
      .poll(() => configErrors.mock.calls.map(([event]) => event.detail))
      .toContainEqual({
        issues: [expect.objectContaining({ path: "externalProviders" })],
      });
    await expect
      .element(app.getByTestId("widget-unavailable"))
      .not.toBeInTheDocument();

    await app.unmount();
  });

  it("shows the widget-unavailable notice when Wallet Runtime initialization throws", async ({
    worker,
  }) => {
    setup(worker);
    silenceConsoleErrors();

    const app = await mountWidget(
      {},
      {
        wallets: () => {
          throw new Error("wallet list factory failed");
        },
      }
    );

    await expect
      .element(
        app.getByTestId("widget-unavailable").getByText("Something went wrong")
      )
      .toBeInTheDocument();
    expect(app.root.textContent).not.toContain("wallet list factory failed");

    await app.unmount();
  });

  it("shows the widget-unavailable notice and reports a yield-error when the Layout fails", async ({
    worker,
  }) => {
    setup(worker);
    silenceConsoleErrors();
    const getAnimations = vi
      .spyOn(Element.prototype, "getAnimations")
      .mockImplementation(() => {
        throw new Error("getAnimations failed");
      });
    onTestFinished(() => getAnimations.mockRestore());
    const errors: Array<string> = [];

    const app = await mountWidget(
      {},
      {
        listeners: {
          "yield-error": ({ detail }) => errors.push(detail.message),
        },
      }
    );

    await expect
      .element(
        app.getByTestId("widget-unavailable").getByText("Something went wrong")
      )
      .toBeInTheDocument();
    expect(errors).toEqual(["The widget failed unexpectedly"]);

    await app.unmount();
  });

  // The old "shows the widget-unavailable notice when rendering fails outside
  // the routes" threw from `SKApp` children, which rendered inside the
  // Widget root. The element takes host content only as slotted DOM
  // (spec §2), which cannot fail inside the Widget.
});
