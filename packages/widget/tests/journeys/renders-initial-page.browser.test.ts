import { HttpResponse, http } from "msw";

import { YieldCategory } from "../../src/domain/earn/contract.ts";
import { yieldApiYieldDtoFixture } from "../fixtures/index.ts";
import { yieldApiRoute } from "../mocks/api-routes.ts";
import { mockDelay } from "../mocks/delay.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

const yieldCategoryYieldsHandler = () => {
  const stakeYield = yieldApiYieldDtoFixture({
    id: "ethereum-eth-native-staking",
  });
  const defiYield = yieldApiYieldDtoFixture({
    id: "ethereum-usdc-lending",
    mechanics: {
      ...stakeYield.mechanics,
      type: "lending",
    },
  });
  const rwaYield = yieldApiYieldDtoFixture({
    id: "ethereum-usdc-real-world-asset",
    mechanics: {
      ...stakeYield.mechanics,
      type: "real_world_asset",
    },
  });

  return http.get(yieldApiRoute("/v1/yields"), async () => {
    await mockDelay();

    const items = [stakeYield, defiYield, rwaYield];

    return HttpResponse.json({
      items,
      total: items.length,
      offset: 0,
      limit: items.length,
    });
  });
};

describe("Renders initial page", () => {
  it("starts Earn providers and project campaigns while wallet networks are pending", async ({
    worker,
  }) => {
    const networks = Promise.withResolvers<void>();
    const started = new Set<string>();
    worker.use(
      http.get(yieldApiRoute("/v1/networks"), async () => {
        started.add("networks");
        await networks.promise;
        return HttpResponse.json([{ id: "ethereum" }]);
      }),
      // Let the usual fixtures answer both project reads.
      http.get(yieldApiRoute("/v1/providers"), () => {
        started.add("providers");
      }),
      http.get(yieldApiRoute("/v1/campaigns"), () => {
        started.add("campaigns");
      })
    );

    try {
      await mountWidget();
      await expect
        .poll(() => started)
        .toEqual(new Set(["networks", "providers", "campaigns"]));
    } finally {
      networks.resolve();
    }
  });

  it("uses category dashboard yield grouping by default with Borrow disabled", async ({
    worker,
  }) => {
    worker.use(yieldCategoryYieldsHandler());

    const app = await mountWidget({ layout: "dashboard" });

    await expect.element(app.getByText("Stake")).toBeInTheDocument();
    await expect.element(app.getByText("DeFi")).toBeInTheDocument();
    await expect.element(app.getByText("RWA")).toBeInTheDocument();
    await expect.element(app.getByText("Manage")).toBeInTheDocument();
    await expect.element(app.getByText("Activity")).toBeInTheDocument();

    const tabsSection = app.hook("tabs-section");
    const tabsText = tabsSection?.textContent ?? "";

    expect(tabsText).toContain("Stake");
    expect(tabsText).toContain("DeFi");
    expect(tabsText).toContain("RWA");
    expect(tabsText).not.toContain("Borrow");
    expect(tabsText).not.toContain("Earn");

    await app.unmount();
  });

  it("supports flat dashboard yield grouping with Borrow disabled", async () => {
    const app = await mountWidget({
      layout: "dashboard",
      yieldGrouping: "flat",
    });

    const tabsSection = app.hook("tabs-section");
    const tabsText = tabsSection?.textContent ?? "";

    expect(tabsText).toContain("Earn");
    expect(tabsText).not.toContain("Borrow");
    expect(tabsText).toContain("Manage");
    expect(tabsText).toContain("Activity");

    await app.unmount();
  });

  it("uses the configured dashboard category tab order", async ({ worker }) => {
    worker.use(yieldCategoryYieldsHandler());

    const app = await mountWidget({
      borrowEnabled: true,
      layout: "dashboard",
      yieldCategoryOrder: [
        YieldCategory.Stake,
        YieldCategory.DeFi,
        YieldCategory.RWA,
      ],
    });

    await expect
      .element(app.getByText("Stake", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(app.getByText("DeFi", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(app.getByText("RWA", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(app.getByText("Borrow", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(app.getByText("Manage", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(app.getByText("Activity", { exact: true }))
      .toBeInTheDocument();

    const tabsSection = app.hook("tabs-section");
    const tabsText = tabsSection?.textContent ?? "";

    expect(tabsText.indexOf("Stake")).toBeLessThan(tabsText.indexOf("DeFi"));
    expect(tabsText.indexOf("DeFi")).toBeLessThan(tabsText.indexOf("RWA"));
    expect(tabsText.indexOf("RWA")).toBeLessThan(tabsText.indexOf("Borrow"));
    expect(tabsText.indexOf("Borrow")).toBeLessThan(tabsText.indexOf("Manage"));
    expect(tabsText.indexOf("Manage")).toBeLessThan(
      tabsText.indexOf("Activity")
    );

    await app.unmount();
  });

  it("updates the selected dashboard category after route tab changes", async ({
    worker,
  }) => {
    worker.use(yieldCategoryYieldsHandler());

    const app = await mountWidget({ borrowEnabled: true, layout: "dashboard" });
    const tab = (label: string) =>
      app.getByRole("tab", { name: label, exact: true });
    const clickTab = (label: string) => tab(label).click();

    // DeFi leads the default order and opens selected. Each category's tab
    // shows once its own token catalog answers, so the order is read once
    // every tab is in.
    await expect.element(tab("DeFi")).toHaveAttribute("aria-selected", "true");
    await expect.element(tab("Stake")).toBeInTheDocument();
    await expect.element(tab("RWA")).toBeInTheDocument();
    const tabsText = app.hook("tabs-section")?.textContent ?? "";
    expect(tabsText.indexOf("DeFi")).toBeLessThan(tabsText.indexOf("Stake"));
    expect(tabsText.indexOf("Stake")).toBeLessThan(tabsText.indexOf("RWA"));

    await clickTab("RWA");
    await expect.element(tab("RWA")).toHaveAttribute("aria-selected", "true");
    await expect.element(tab("DeFi")).toHaveAttribute("aria-selected", "false");

    await clickTab("Borrow");
    await expect
      .element(tab("Borrow"))
      .toHaveAttribute("aria-selected", "true");

    await clickTab("Stake");
    await expect.element(tab("Stake")).toHaveAttribute("aria-selected", "true");

    await clickTab("Manage");
    await expect
      .element(tab("Manage"))
      .toHaveAttribute("aria-selected", "true");

    await clickTab("DeFi");
    await expect.element(tab("DeFi")).toHaveAttribute("aria-selected", "true");

    await clickTab("Activity");
    await expect
      .element(tab("Activity"))
      .toHaveAttribute("aria-selected", "true");

    await clickTab("RWA");
    await expect.element(tab("RWA")).toHaveAttribute("aria-selected", "true");

    await app.unmount();
  });
});
