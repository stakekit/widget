import { page } from "vitest/browser";

import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

const hostContent = () => {
  const paragraph = document.createElement("p");
  paragraph.textContent = "host content";
  return paragraph;
};

describe("Invalid initial Host Configuration", () => {
  it("shows the widget-unavailable notice and keeps the host rendered", async () => {
    const app = await mountWidget(
      // Borrow requires the dashboard Layout.
      { borrowEnabled: true, layout: "compact" },
      { slots: { footer: hostContent() } }
    );

    const notice = app.getByTestId("widget-unavailable");
    await expect
      .element(notice.getByText("Something went wrong"))
      .toBeInTheDocument();
    await expect.element(app.getByText("host content")).toBeInTheDocument();

    await app.unmount();
  });

  it("shows the notice in the host's appearance and layout", async () => {
    await page.viewport(1200, 900);
    const app = await mountWidget({
      apiKey: "",
      appearance: {
        colorScheme: "dark",
        colors: { dark: { background: "#102030" } },
      },
      layout: "dashboard",
    });

    await expect
      .element(app.getByTestId("widget-unavailable"))
      .toBeInTheDocument();
    const frame = app.frame();
    if (frame === null) throw new Error("The Widget frame is missing.");
    expect(getComputedStyle(frame).backgroundColor).toBe("rgb(16, 32, 48)");
    expect(getComputedStyle(frame).colorScheme).toBe("dark");
    expect(frame.dataset.layout).toBe("Dashboard");
  });
});
