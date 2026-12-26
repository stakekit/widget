import { HttpResponse, http } from "msw";
import { onTestFinished } from "vitest";

import { yieldApiActionDtoFixture } from "../../../fixtures/index.ts";
import { yieldApiRoute } from "../../../mocks/api-routes.ts";
import { mockWalletListFactory } from "../../support/mock-connector.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

const account = "0x0000000000000000000000000000000000000002";

const actions = {
  items: [
    yieldApiActionDtoFixture({
      address: account,
      createdAt: "2026-01-02T10:00:00.000Z",
      id: "loaded-stake",
      status: "SUCCESS",
      type: "STAKE",
    }),
  ],
  limit: 20,
  offset: 0,
  total: 1,
};

/** Shown to the user: rendered, visible and not transparent. */
const shown = (element: Element | null) =>
  element?.checkVisibility({
    opacityProperty: true,
    visibilityProperty: true,
  }) ?? false;

/**
 * Watches the Activity list every frame from now on: whether its skeleton
 * first stood in hidden, when it first showed, and when the rows first did.
 */
const watchActivityList = (root: ParentNode) => {
  const seen = {
    hiddenPlaceholder: false,
    receiptBeforeRows: false,
    skeletonShownAt: null as number | null,
    rowsShownAt: null as number | null,
  };
  const sample = (time: number) => {
    const skeleton = root.querySelector(
      '[data-testid="activity-page-skeleton"]'
    );
    if (
      shown(skeleton) &&
      root.querySelector('[data-testid="activity-details-panel"]')
    ) {
      seen.receiptBeforeRows = true;
    }
    if (skeleton !== null && seen.skeletonShownAt === null) {
      if (shown(skeleton)) seen.skeletonShownAt = time;
      else seen.hiddenPlaceholder = true;
    }
    if (
      seen.rowsShownAt === null &&
      Array.from(
        root.querySelectorAll('[data-testid^="activity-list-item"]')
      ).some(shown)
    ) {
      seen.rowsShownAt = time;
    }
    frame.id = requestAnimationFrame(sample);
  };
  const frame = { id: requestAnimationFrame(sample) };
  onTestFinished(() => cancelAnimationFrame(frame.id));
  return seen;
};

describe("Activity loading", () => {
  it("shows a quick feed without flashing its skeleton", async ({ worker }) => {
    worker.use(
      http.get(yieldApiRoute("/v1/actions"), () => HttpResponse.json(actions))
    );
    const app = await mountWidget(
      {},
      { wallets: mockWalletListFactory({ accounts: [account] }) }
    );
    const seen = watchActivityList(app.root);

    await app.getByRole("tab", { name: "Activity" }).click();
    await expect.poll(() => seen.rowsShownAt).not.toBeNull();

    expect(seen.skeletonShownAt).toBeNull();
  });

  it("reveals the skeleton of a slow feed, and holds it before the rows", async ({
    worker,
  }) => {
    const response = Promise.withResolvers<void>();
    worker.use(
      http.get(yieldApiRoute("/v1/actions"), async () => {
        await response.promise;
        return HttpResponse.json(actions);
      })
    );
    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: mockWalletListFactory({ accounts: [account] }) }
    );
    const seen = watchActivityList(app.root);

    await app.getByRole("tab", { name: "Activity" }).click();
    await expect.poll(() => seen.skeletonShownAt).not.toBeNull();
    // The skeleton held its place hidden before it showed.
    expect(seen.hiddenPlaceholder).toBe(true);

    response.resolve();
    await expect.poll(() => seen.rowsShownAt).not.toBeNull();
    await expect
      .element(app.getByTestId("activity-details-panel"))
      .toBeInTheDocument();
    expect(seen.receiptBeforeRows).toBe(false);

    // Once shown, the skeleton stays long enough to read as a state, not a
    // flash: at least 250ms, less a frame each side for the sampling.
    expect(
      (seen.rowsShownAt ?? 0) - (seen.skeletonShownAt ?? 0)
    ).toBeGreaterThanOrEqual(215);
    expect(
      shown(app.root.querySelector('[data-testid="activity-page-skeleton"]'))
    ).toBe(false);
  });
});
