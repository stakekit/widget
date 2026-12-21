/**
 * What a Zerion host gets as before (spec §7): Zerion's own token icons in
 * place of the API's, and a copy of every page view and event in Zerion's
 * Mixpanel project, beside the `yield-track` and `yield-page-view` events.
 */
import { HttpResponse, http } from "msw";

import type { WidgetConfigChanges } from "./support/contract.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { serveImagesFrom } from "./support/served-images.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
} from "./support/test-extend.ts";
import { waitForMs } from "./support/wait.ts";

const zerionIcons = "https://token-icons.s3.amazonaws.com";
const apiIcons = "https://assets.stakek.it";

const expectEarnTokenLogo = async (
  config: WidgetConfigChanges,
  src: string
) => {
  const app = await mountWidget(config);
  const trigger = app.getByTestId("select-token");
  await expect.element(trigger).toBeVisible();
  // The network badge can finish loading before the token. Once both are
  // rendered the token must be the first image, not just any matching image.
  await expect
    .poll(() => trigger.element().querySelector("img")?.getAttribute("src"))
    .toBe(src);
  await app.unmount();
};

type MixpanelEvent = {
  readonly event: string;
  readonly properties: Readonly<Record<string, unknown>>;
};

/** Mixpanel's batches, read as its API reads them: a form's `data` JSON. */
const mixpanelEvents = (worker: TestWorker) => {
  const events: Array<MixpanelEvent> = [];
  worker.use(
    http.post("https://api-js.mixpanel.com/track/", async ({ request }) => {
      const data = new URLSearchParams(await request.text()).get("data");
      events.push(...(JSON.parse(data ?? "[]") as Array<MixpanelEvent>));
      return HttpResponse.json(1);
    })
  );
  return events;
};

/** Zerion's Mixpanel project. */
const token = "2cbed59baa70c46f7cadef7b05eb1bc3";

/** Mixpanel sends a batch every five seconds. */
const mixpanelBatch = { timeout: 10_000 };

describe("Zerion host Mixpanel copy", () => {
  // First in the file: Mixpanel loads only for a Zerion host, and once
  // loaded in the page it sends whatever an earlier Zerion mount queued.
  it("sends nothing to Mixpanel for other hosts", async ({ worker }) => {
    const sent = mixpanelEvents(worker);
    const app = await mountWidget({ variant: "default" });

    await app.getByTestId("select-token").click();
    await expect
      .element(app.getByTestId("select-modal__container"))
      .toBeVisible();
    // Past the batch a Mixpanel would have sent.
    await waitForMs(6_000);

    expect(sent).toEqual([]);
  });

  it("copies page views and events to Zerion's Mixpanel project", async ({
    worker,
  }) => {
    const sent = mixpanelEvents(worker);
    const app = await mountWidget({ variant: "zerion" });

    await app.getByTestId("select-token").click();

    // Mixpanel keeps a batch it has not sent across mounts.
    await expect
      .poll(() => sent, mixpanelBatch)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "$mp_web_page_view",
            properties: expect.objectContaining({ page: "Earn", token }),
          }),
          expect.objectContaining({
            event: "Select token modal opened",
            properties: expect.objectContaining({ token }),
          }),
        ])
      );
  });
});
describe("Zerion host token icons", () => {
  it("shows Zerion's ETH icon for a Zerion host and the API's for others", async () => {
    await serveImagesFrom(zerionIcons, apiIcons);

    await expectEarnTokenLogo({ variant: "zerion" }, `${zerionIcons}/eth.png`);
    await expectEarnTokenLogo(
      { variant: "default" },
      `${apiIcons}/tokens/eth.svg`
    );
  });
});
