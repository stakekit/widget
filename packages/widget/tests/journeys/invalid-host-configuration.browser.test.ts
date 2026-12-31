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
});
