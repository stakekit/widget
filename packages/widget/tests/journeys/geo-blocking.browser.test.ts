/**
 * Geo-blocking (spec §7): any API response that blocks the user's region
 * opens the geo-block notice from the shell's global modals, over the Layout,
 * in both Layouts. "Got it" closes it onto the Layout, whose tabs keep working
 * without a wallet. The notice's copy per sanctions list is in
 * `help-modal-content`.
 */
import { HttpResponse, http } from "msw";

import { yieldApiRoute } from "../mocks/api-routes.ts";
import { mountWidget } from "./support/mount-widget.ts";
import type { TestWorker } from "./support/test-extend.ts";
import { describe, expect, it } from "./support/test-extend.ts";

/** Answers `path` with the API's geo block for California. */
const blockCalifornia = (worker: TestWorker, path: string) =>
  worker.use(
    http.get(yieldApiRoute(path), () =>
      HttpResponse.json(
        {
          code: 403,
          countryCode: "US",
          message: "Access denied",
          regionCode: "US-CA",
          tags: ["Pending Litigation"],
          type: "GEO_LOCATION",
        },
        { status: 403 }
      )
    )
  );

describe("Geo-blocking", () => {
  for (const layout of ["compact", "dashboard"] as const) {
    it(`opens the notice for a blocked region over the ${layout} Layout`, async ({
      worker,
    }) => {
      blockCalifornia(worker, "/v1/networks");
      const app = await mountWidget({ layout });

      const notice = app.getByRole("dialog", {
        name: "Not available in California",
      });
      await expect.element(notice).toBeVisible();
      await expect
        .element(
          notice.getByText(
            "This feature is not available in California while litigation on staking cryptocurrencies is pending."
          )
        )
        .toBeVisible();

      await notice.getByRole("button", { name: "Got it" }).click();

      await expect.element(notice).not.toBeInTheDocument();
      await expect.element(app.getByRole("tablist")).toBeVisible();
    });
  }

  // The Dashboard groups Earn by category, and has no category to list here.
  for (const { layout, tabs, reported } of [
    {
      layout: "compact",
      tabs: ["Manage", "Activity", "Earn"],
      reported: ["Earn", "Positions", "Activity", "Earn"],
    },
    {
      layout: "dashboard",
      tabs: ["Manage", "Activity"],
      reported: ["Positions", "Activity"],
    },
  ] as const) {
    it(`says on every page of the ${layout} Layout that the region is blocked`, async ({
      worker,
    }) => {
      blockCalifornia(worker, "/v1/networks");
      const views: Array<string> = [];
      const app = await mountWidget(
        { layout },
        {
          listeners: {
            "yield-page-view": (event) => views.push(event.detail.page),
          },
        }
      );
      await app
        .getByRole("dialog")
        .getByRole("button", { name: "Got it" })
        .click();
      await expect.element(app.getByRole("dialog")).not.toBeInTheDocument();

      for (const tab of [null, ...tabs]) {
        if (tab !== null) {
          await app.getByRole("tab", { name: tab, exact: true }).click();
          await expect
            .element(app.getByRole("tab", { name: tab, selected: true }))
            .toBeVisible();
        }
        await expect
          .element(
            app.getByRole("heading", { name: "Not available in California" })
          )
          .toBeVisible();
        await expect
          .element(
            app.getByText(
              "This feature is not available in California while litigation on staking cryptocurrencies is pending."
            )
          )
          .toBeVisible();
        await expect
          .poll(() => app.root.querySelectorAll('[aria-busy="true"]').length)
          .toBe(0);
      }
      await expect.poll(() => views).toEqual(reported);
      await expect
        .element(app.getByRole("button", { name: "Connect wallet" }))
        .not.toBeInTheDocument();
    });
  }

  it("keeps the tabs working without a wallet behind the notice", async ({
    worker,
  }) => {
    blockCalifornia(worker, "/v1/networks");
    const app = await mountWidget();

    const notice = app.getByRole("dialog", {
      name: "Not available in California",
    });
    await notice.getByRole("button", { name: "Got it" }).click();
    await expect.element(notice).not.toBeInTheDocument();

    await app.getByRole("tab", { name: "Manage", exact: true }).click();
    await expect
      .element(
        app.getByRole("tab", { name: "Manage", exact: true, selected: true })
      )
      .toBeVisible();
    await app.getByRole("tab", { name: "Earn", exact: true }).click();
    await expect
      .element(
        app.getByRole("tab", { name: "Earn", exact: true, selected: true })
      )
      .toBeVisible();
    // The wallets never start, so nothing offers to connect one.
    await expect
      .element(app.getByRole("button", { name: "Connect wallet" }))
      .not.toBeInTheDocument();
  });

  it("opens the notice when a request after the first is blocked", async ({
    worker,
  }) => {
    blockCalifornia(worker, "/v1/yields");
    const app = await mountWidget();

    await expect
      .element(app.getByRole("dialog", { name: "Not available in California" }))
      .toBeVisible();
    // The wallets run, so the pages say themselves what they can't show.
    await expect
      .element(app.getByTestId("region-unavailable"))
      .not.toBeInTheDocument();
  });
});
