import { HttpResponse, http } from "msw";
import { onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";

import { yieldApiRoute } from "../mocks/api-routes.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import type { TestWorker } from "./support/test-extend.ts";
import { describe, expect, it, vi } from "./support/test-extend.ts";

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

  it("returns to the page it left", async ({ worker }) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    reportHealth(worker, "OK");
    const app = await mountWidget();
    const activity = app.getByRole("tab", { name: "Activity" });
    await activity.click();
    await expect.element(activity).toHaveAttribute("aria-selected", "true");

    reportHealth(worker, "FAIL");
    await vi.advanceTimersByTimeAsync(31_000);
    await expectMaintenanceInPlaceOfLayout(app);
    reportHealth(worker, "OK");
    await app.getByRole("button", { name: "Try again" }).click();

    await expectLayoutBack(app);
    await expect.element(activity).toHaveAttribute("aria-selected", "true");
  });

  it("opens help meanwhile, which stays closed once closed", async ({
    worker,
  }) => {
    reportHealth(worker, "FAIL");
    const tracked = vi.fn();
    const app = await mountWidget(
      {},
      {
        listeners: { "yield-track": ({ detail }) => tracked(detail.event) },
      }
    );
    await expectMaintenanceInPlaceOfLayout(app);

    await app.openHelp("getInTouch");
    const dialog = app.getByRole("dialog", { name: "Need help?" });
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();

    reportHealth(worker, "OK");
    await app.getByRole("button", { name: "Try again" }).click();
    await expectLayoutBack(app);
    await expect.element(dialog).not.toBeInTheDocument();
    expect(
      tracked.mock.calls.filter(([event]) => event === "Help modal opened")
    ).toHaveLength(1);
  });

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

/** Every endpoint answers 503 until the worker's handlers are reset. */
const failEveryEndpoint = (worker: TestWorker) =>
  worker.use(http.all("*", () => new HttpResponse(null, { status: 503 })));

/** Mounts the Widget; `failures` hears each `yield-error` it reports. */
const mountListening = async () => {
  const failures = vi.fn();
  const app = await mountWidget({}, { listeners: { "yield-error": failures } });
  return { app, failures };
};

/** The wallets give up on the enabled networks after a few retries. */
const walletsFailed = { timeout: 10_000 };

describe("An outage while the Widget starts", () => {
  it("starts the wallets again from the unavailable notice", async ({
    worker,
  }) => {
    failEveryEndpoint(worker);
    reportHealth(worker, "OK");
    const { app, failures } = await mountListening();
    const unavailable = app.getByTestId("widget-unavailable");
    const tryAgain = app.getByRole("button", { name: "Try again" });
    await expect.element(unavailable, walletsFailed).toBeInTheDocument();
    expect(failures).toHaveBeenCalledOnce();

    // The API is still down: the next attempt fails too, and is reported.
    await tryAgain.click();
    await expect.element(unavailable).not.toBeInTheDocument();
    await expect.element(unavailable, walletsFailed).toBeInTheDocument();
    expect(failures).toHaveBeenCalledTimes(2);

    worker.resetHandlers();
    await tryAgain.click();

    await expect
      .element(app.getByRole("button", { name: "Connect wallet" }))
      .toBeInTheDocument();
    await expect.element(unavailable).not.toBeInTheDocument();
  }, 30_000);

  it("starts the wallets again once maintenance ends", async ({ worker }) => {
    failEveryEndpoint(worker);
    const { app, failures } = await mountListening();
    await expect
      .element(app.getByTestId("under-maintenance"), walletsFailed)
      .toBeInTheDocument();
    await expect.poll(() => failures.mock.calls.length, walletsFailed).toBe(1);

    worker.resetHandlers();
    await app.getByRole("button", { name: "Try again" }).click();

    await expectLayoutBack(app);
    await expect
      .element(app.getByRole("button", { name: "Connect wallet" }))
      .toBeInTheDocument();
    await expect
      .element(app.getByTestId("widget-unavailable"))
      .not.toBeInTheDocument();
  }, 30_000);
});
