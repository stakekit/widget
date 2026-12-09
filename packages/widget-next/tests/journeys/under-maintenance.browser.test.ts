import { HttpResponse, http } from "msw";

import { yieldApiRoute } from "../mocks/api-routes.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

describe("Under maintenance", () => {
  it("shows maintenance instead of Dashboard routes", async ({ worker }) => {
    worker.use(
      http.get(yieldApiRoute("/health"), async () => {
        return HttpResponse.json({
          status: "FAIL",
          timestamp: "2026-07-23T00:00:00.000Z",
        });
      })
    );

    const app = await mountWidget({ layout: "dashboard" });

    await expect
      .element(app.getByTestId("under-maintenance"))
      .toBeInTheDocument();
    await expect.element(app.getByText("Manage")).not.toBeInTheDocument();

    await app.unmount();
  });
});
