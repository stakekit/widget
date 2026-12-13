import { http } from "msw";
import { onTestFinished } from "vitest";
import { page } from "vitest/browser";

import { yieldApiRoute } from "../mocks/api-routes.ts";
import { mockWalletListFactory } from "./support/mock-connector.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
} from "./support/test-extend.ts";

const account = "0x0000000000000000000000000000000000000001";

/**
 * Holds Wallet Bootstrap on the enabled networks until `release`, then lets
 * the usual fixture answer.
 */
const holdWalletBootstrap = async (worker: TestWorker) => {
  await page.viewport(1280, 1000);
  const networks = Promise.withResolvers<void>();
  onTestFinished(() => networks.resolve());
  worker.use(
    http.get(yieldApiRoute("/v1/networks"), async () => {
      await networks.promise;
    })
  );
  return { release: () => networks.resolve() };
};

const tabListOf = (app: MountedWidget) => {
  const list = app
    .hook("tabs-section")
    ?.querySelector<HTMLElement>('[role="tablist"]');
  if (!list) throw new Error("No tab list");
  return list;
};

/**
 * How far the pill track runs past its last tab, less its own padding: zero
 * while it hugs its tabs, the row's free space while it spans the row.
 */
const slackAfterTabs = (list: HTMLElement) => {
  const tabs = list.querySelectorAll('[role="tab"]');
  const last = tabs.item(tabs.length - 1);
  return (
    list.getBoundingClientRect().right -
    last.getBoundingClientRect().right -
    Number.parseFloat(getComputedStyle(list).paddingRight)
  );
};

const heightsOf = (elements: Iterable<Element>) =>
  Array.from(elements, (element) => element.getBoundingClientRect().height);

describe("Dashboard tabs' row", () => {
  it("keeps the tabs' width and the pills' place while a wallet restores", async ({
    worker,
  }) => {
    const bootstrap = await holdWalletBootstrap(worker);
    const app = await mountWidget(
      { layout: "dashboard", yieldGrouping: "flat" },
      { wallets: mockWalletListFactory({ accounts: [account] }) }
    );
    const list = tabListOf(app);

    // Loading: the track hugs its tabs from the first render, with a
    // skeleton per pill to come, as tall as the pills.
    await expect.poll(() => app.hook("header-loading")).not.toBeNull();
    expect(slackAfterTabs(list)).toBeCloseTo(0, 0);
    const loading = app.hook("header-loading");
    const skeletonHeights = heightsOf(loading?.children ?? []);
    expect(skeletonHeights).toHaveLength(2);
    expect(loading?.getBoundingClientRect().left).toBeGreaterThan(
      list.getBoundingClientRect().right
    );
    const listLeft = list.getBoundingClientRect().left;

    bootstrap.release();

    // Ready: the pills take the skeletons' place at their height; the
    // tabs neither moved nor stretched.
    const chain = app.getByTestId("wallet-chain-trigger");
    const accountPill = app.getByTestId("wallet-account-trigger");
    await expect.element(chain).toBeVisible();
    await expect.element(accountPill).toBeVisible();
    expect(app.hook("header-loading")).toBeNull();
    expect(heightsOf([chain.element(), accountPill.element()])).toEqual(
      skeletonHeights
    );
    expect(slackAfterTabs(list)).toBeCloseTo(0, 0);
    expect(list.getBoundingClientRect().left).toBe(listLeft);
  });

  it("leaves no controls' place once a wallet settles disconnected", async ({
    worker,
  }) => {
    const bootstrap = await holdWalletBootstrap(worker);
    const app = await mountWidget({
      layout: "dashboard",
      yieldGrouping: "flat",
      hideChainSelector: true,
    });
    const list = tabListOf(app);

    // The hidden network selector gets no skeleton.
    await expect.poll(() => app.hook("header-loading")).not.toBeNull();
    expect(app.hook("header-loading")?.children).toHaveLength(1);

    bootstrap.release();

    await expect
      .element(app.getByRole("button", { name: "Connect wallet" }))
      .toBeEnabled();
    await expect.poll(() => app.hook("header-loading")).toBeNull();
    expect(app.hook("header")).toBeNull();
    // Still hugging its tabs, with no blank row beside or under them.
    expect(slackAfterTabs(list)).toBeCloseTo(0, 0);
    const bar = list.parentElement?.parentElement;
    expect(bar?.getBoundingClientRect().height).toBe(
      list.getBoundingClientRect().height
    );
  });

  it("keeps no place for hidden wallet selectors", async ({ worker }) => {
    await holdWalletBootstrap(worker);
    const app = await mountWidget({
      layout: "dashboard",
      yieldGrouping: "flat",
      hideAccountAndChainSelector: true,
    });
    const list = tabListOf(app);

    await expect.poll(() => slackAfterTabs(list)).toBeCloseTo(0, 0);
    expect(app.hook("header-loading")).toBeNull();
  });
});
