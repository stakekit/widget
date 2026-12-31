import { HttpResponse, http } from "msw";

import { yieldApiRoute } from "../mocks/api-routes.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import type { TestWorker } from "./support/test-extend.ts";
import { describe, expect, it } from "./support/test-extend.ts";

/** Health polls every 30 s; one poll and the request after it fit in here. */
const healthPollTimeout = 35_000;

/** Answers health checks with `status` until called again. */
const reportHealth = (worker: TestWorker, status: "FAIL" | "OK") =>
  worker.use(
    http.get(yieldApiRoute("/health"), () =>
      HttpResponse.json({ status, timestamp: "2026-07-23T00:00:00.000Z" })
    )
  );

const expectMaintenanceInPlaceOfLayout = async (app: MountedWidget) => {
  await expect
    .element(app.getByTestId("under-maintenance"))
    .toBeInTheDocument();
  await expect.element(app.getByRole("tablist")).not.toBeInTheDocument();
};

const expectLayoutBack = async (
  app: MountedWidget,
  options?: { readonly timeout: number }
) => {
  await expect.element(app.getByRole("tablist"), options).toBeInTheDocument();
  await expect
    .element(app.getByTestId("under-maintenance"))
    .not.toBeInTheDocument();
};

describe("Under maintenance", () => {
  it("shows maintenance instead of Dashboard routes", async ({ worker }) => {
    reportHealth(worker, "FAIL");

    const app = await mountWidget({ layout: "dashboard" });

    await expectMaintenanceInPlaceOfLayout(app);
    await expect.element(app.getByText("Manage")).not.toBeInTheDocument();

    await app.unmount();
  });

  for (const layout of ["compact", "dashboard"] as const) {
    it(`brings the ${layout} Layout back once health recovers and "Try again" checks`, async ({
      worker,
    }) => {
      reportHealth(worker, "FAIL");
      const app = await mountWidget({ layout });
      await expectMaintenanceInPlaceOfLayout(app);

      reportHealth(worker, "OK");
      await app.getByRole("button", { name: "Try again" }).click();

      await expectLayoutBack(app);
    });
  }

  it(
    "brings the Layout back on the next health poll",
    async ({ worker }) => {
      reportHealth(worker, "FAIL");
      const app = await mountWidget();
      await expectMaintenanceInPlaceOfLayout(app);

      reportHealth(worker, "OK");

      await expectLayoutBack(app, { timeout: healthPollTimeout });
    },
    healthPollTimeout + 10_000
  );
});
