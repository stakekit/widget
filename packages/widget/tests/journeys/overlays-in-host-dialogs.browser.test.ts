/**
 * The Widget's popups inside a host's own modal dialog, and where they render.
 *
 * Rewritten from the old journey for `<yield-widget>`: the cases that rendered
 * Design System parts without the Widget (a Select and a Tooltip inside a
 * host dialog, a Select's list stacked above a Modal) move to the Design
 * System's Cases (09); the `portalContainer` cases go with the option
 * (spec §2), as does the `data-sk-portal` container the popups rendered into.
 */
import { HttpResponse, http } from "msw";
import { page, userEvent } from "vitest/browser";

import { legacyApiRoute, yieldApiRoute } from "../mocks/api-routes.ts";
import { setup as stakingSetup } from "./staking-flow/setup.ts";
import { focusedElement } from "./support/focus.ts";
import { mountWidget } from "./support/mount-widget.ts";
import {
  hostDialogLibraries,
  renderHostDialog,
} from "./support/react-hosts/host-dialogs.ts";
import type { TestWorker } from "./support/test-extend.ts";
import { describe, expect, it, vi } from "./support/test-extend.ts";

/** The geo-block notice's title for the blocked country below. */
const geoBlockTitle = "Not available in Austria";

/** Answers the Widget's first request with a geo block, so it opens its help dialog. */
const geoBlock = (worker: TestWorker) =>
  worker.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json(
        {
          code: 403,
          countryCode: "AT",
          message: "Access denied",
          regionCode: "AT-9",
          type: "GEO_LOCATION",
        },
        { status: 403 }
      )
    )
  );

const hostDialog = () => document.querySelector("[data-host-dialog]");

/**
 * The element inside the host dialog a Widget mounts into. The Widget shares
 * no context with the host dialog: published builds carry their own runtime.
 */
const widgetMount = async () => {
  await expect
    .poll(() => document.querySelector("[data-widget-mount]"))
    .not.toBeNull();
  const mount = document.querySelector("[data-widget-mount]");
  if (!(mount instanceof HTMLElement)) throw new Error("No Widget mount");
  return mount;
};

const expectFocusWithin = async (element: Element) =>
  expect.poll(() => element.contains(focusedElement())).toBe(true);

/** Turns the wheel over `pane` once it overflows, and waits for its scroll. */
const expectWheelScrolls = async (pane: Element) => {
  await expect.poll(() => pane.scrollHeight > pane.clientHeight).toBe(true);
  await userEvent.wheel(pane, { delta: { y: 200 } });
  await expect.poll(() => pane.scrollTop).toBeGreaterThan(0);
};

/** ETH, then more tokens than the token picker shows at once. */
const longTokenList = Array.from({ length: 60 }, (_, index) => ({
  token: {
    network: "ethereum",
    decimals: 18,
    ...(index === 0
      ? { name: "Ethereum", symbol: "ETH", coinGeckoId: "ethereum" }
      : {
          name: `Token ${index}`,
          symbol: `TKN${index}`,
          address: `0x${index.toString(16).padStart(40, "0")}`,
        }),
  },
  availableYields: ["ethereum-eth-native-staking"],
}));

describe.each(hostDialogLibraries)(
  "Widget popups inside a host %s dialog",
  (library) => {
    it("keeps focus, Escape and clicks inside the help Modal", async ({
      worker,
    }) => {
      geoBlock(worker);
      const onHostOpenChange = vi.fn();
      const host = await renderHostDialog(library, onHostOpenChange);
      const app = await mountWidget({}, { container: await widgetMount() });

      const modal = app.getByRole("dialog", {
        name: geoBlockTitle,
      });
      await expect.element(modal).toBeVisible();
      const modalElement = modal.element();

      await expectFocusWithin(modalElement);
      for (let presses = 0; presses < 4; presses++) {
        await userEvent.tab();
        await expectFocusWithin(modalElement);
      }

      await userEvent.click(
        modal.getByRole("heading", {
          level: 2,
          name: geoBlockTitle,
        })
      );
      await expect.element(modal).toBeInTheDocument();
      expect(hostDialog()).not.toBeNull();

      await userEvent.keyboard("{Escape}");
      await expect.poll(() => modalElement.isConnected).toBe(false);
      expect(hostDialog()).not.toBeNull();
      expect(onHostOpenChange).not.toHaveBeenCalledWith(false);

      await app.unmount();
      await host.unmount();
    });

    it("closes a Select, then its widget dialog, then the host dialog on Escape", async ({
      worker,
    }) => {
      await stakingSetup(worker);
      const onHostOpenChange = vi.fn();
      const host = await renderHostDialog(library, onHostOpenChange);
      const app = await mountWidget({}, { container: await widgetMount() });

      await app.getByTestId("select-opportunity").click();
      const yieldDialog = app.getByRole("dialog", { name: "Select a yield" });
      await expect.element(yieldDialog).toBeVisible();
      await yieldDialog
        .getByRole("combobox", { name: /^Sort yields/u })
        .click();
      const sortList = app.getByRole("listbox", { name: "Sort yields" });
      await expect.element(sortList).toBeVisible();

      await userEvent.keyboard("{Escape}");
      await expect.element(sortList).not.toBeInTheDocument();
      await expect.element(yieldDialog).toBeVisible();
      expect(hostDialog()).not.toBeNull();

      await userEvent.keyboard("{Escape}");
      await expect.element(yieldDialog).not.toBeInTheDocument();
      expect(hostDialog()).not.toBeNull();
      expect(onHostOpenChange).not.toHaveBeenCalled();

      await userEvent.keyboard("{Escape}");
      await expect.poll(() => hostDialog()).toBeNull();
      expect(onHostOpenChange).toHaveBeenCalledExactlyOnceWith(false);

      await app.unmount();
      await host.unmount();
    });
  }
);

// A Radix dialog's overlay locks the page's scroll from `document`, where a
// wheel inside the Widget seems to be over an element that never scrolls.
describe.each(hostDialogLibraries)(
  "The wheel over the Widget inside a host %s dialog",
  (library) => {
    it("scrolls the Dashboard's details pane", async () => {
      await page.viewport(1280, 1000);
      const host = await renderHostDialog(library, vi.fn());
      const app = await mountWidget(
        { layout: "dashboard" },
        { container: await widgetMount() }
      );

      const details = app.getByRole("region", { name: "Details" });
      await expect.element(details).toBeVisible();
      await expectWheelScrolls(details.element());

      await app.unmount();
      await host.unmount();
    });

    it("scrolls a picker's list", async ({ worker }) => {
      worker.use(
        http.get(legacyApiRoute("/v1/tokens"), () =>
          HttpResponse.json(longTokenList)
        )
      );
      const host = await renderHostDialog(library, vi.fn());
      const app = await mountWidget({}, { container: await widgetMount() });

      await app.getByTestId("select-token").click();
      const options = () =>
        app.root.querySelector('[role="listbox"]:has([data-index])');
      await expect.poll(options).not.toBeNull();
      const list = options()?.parentElement;
      if (list == null) throw new Error("No list");
      await expectWheelScrolls(list);

      await app.unmount();
      await host.unmount();
    });
  }
);

describe("Widget popups", () => {
  it("renders popups inside the Widget root by default", async ({ worker }) => {
    geoBlock(worker);
    const app = await mountWidget();

    const modal = app.getByRole("dialog", {
      name: geoBlockTitle,
    });
    await expect.element(modal).toBeVisible();
    await expect
      .element(modal.getByText("This feature is not available in Austria."))
      .toBeInTheDocument();
    const root = modal.element().closest("[data-sk-root]");
    expect(root).not.toBeNull();
    expect(root === null ? null : getComputedStyle(root).isolation).toBe(
      "isolate"
    );

    await app.unmount();
  });

  it("presents the Modal as a bottom sheet below a 520px viewport", async ({
    worker,
  }) => {
    geoBlock(worker);
    await page.viewport(400, 800);
    const app = await mountWidget();

    const modal = app.getByRole("dialog", {
      name: geoBlockTitle,
    });
    await expect.element(modal).toBeVisible();
    await expect
      .poll(() => Math.round(modal.element().getBoundingClientRect().bottom))
      .toBe(800);
    expect(modal.element().getBoundingClientRect().width).toBe(400);

    await app.unmount();
  });
});
