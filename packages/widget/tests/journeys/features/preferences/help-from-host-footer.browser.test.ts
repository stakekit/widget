import { onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";

import { focusedElement } from "../../support/focus.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

/**
 * A host footer row with a `gap`, its help button between links, slotted
 * below the frame; the button opens the Widget's help through `openHelp`.
 *
 * Rewritten from "HelpModal as SKApp children": `HelpModal` and `children`
 * are removed (spec §2). The cases that pinned `HelpModal`'s own trigger in
 * the host's row (its inline theme root adding no box, the trigger inside
 * `data-sk-root`) and its popup inside the host's footer and the
 * `data-sk-portal` container went with them.
 */
const renderFooter = async () => {
  const footer = document.createElement("footer");
  footer.dataset.testid = "host-footer";
  footer.style.cssText = "align-items: center; display: flex; gap: 8px";
  const terms = document.createElement("span");
  terms.dataset.testid = "terms";
  terms.textContent = "Terms";
  const help = document.createElement("button");
  help.type = "button";
  help.textContent = "Help";
  const privacy = document.createElement("span");
  privacy.dataset.testid = "privacy";
  privacy.textContent = "Privacy";
  footer.append(terms, help, privacy);

  const app = await mountWidget(
    { appearance: { colorScheme: "dark" } },
    { slots: { footer } }
  );
  help.addEventListener("click", () => void app.openHelp("whatIsStakeKit"));
  return app;
};

describe("The host's footer", () => {
  it("keeps the page's text styles, which the Widget does not take", async () => {
    const page = document.createElement("div");
    page.style.cssText =
      "color: rgb(1, 2, 3); font: italic 25px/40px serif; text-align: center";
    document.body.append(page);
    onTestFinished(() => page.remove());
    const footer = document.createElement("p");
    footer.textContent = "Support";

    const app = await mountWidget({}, { container: page, slots: { footer } });

    const footerStyle = getComputedStyle(footer);
    expect(footerStyle.color).toBe("rgb(1, 2, 3)");
    expect(footerStyle.fontFamily).toBe("serif");
    expect(footerStyle.fontSize).toBe("25px");
    expect(footerStyle.lineHeight).toBe("40px");
    const frame = app.frame();
    if (frame === null) throw new Error("The Widget frame is missing.");
    const frameStyle = getComputedStyle(frame);
    expect(frameStyle.fontSize).toBe("14px");
    expect(frameStyle.fontStyle).toBe("normal");
    expect(frameStyle.textAlign).toBe("start");
  });
});

describe("Help dialog opened from the host's footer", () => {
  it("themes and translates the dialog while the host's footer stays", async () => {
    const app = await renderFooter();

    const trigger = app.getByTestId("host-footer").getByRole("button");
    await expect.element(trigger).toBeVisible();

    await trigger.click();

    const dialog = app.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    // Translated though it opens outside the Widget's frame, while the host
    // chrome beside it stays mounted.
    await expect
      .element(dialog.getByRole("heading", { name: "What is Yield.xyz?" }))
      .toBeVisible();
    await expect.element(app.getByTestId("terms")).toHaveTextContent("Terms");
    // The dialog paints the same `background` role as the Widget's frame.
    const frame = app.frame();
    if (frame === null) throw new Error("The Widget frame is missing.");
    expect(getComputedStyle(dialog.element()).backgroundColor).toBe(
      getComputedStyle(frame).backgroundColor
    );

    await app.unmount();
  });

  it("opens and closes without moving the host's footer items, focusing the dialog", async () => {
    const app = await renderFooter();

    const trigger = app.getByTestId("host-footer").getByRole("button");
    await expect.element(trigger).toBeVisible();
    const privacy = app.getByTestId("privacy").element();
    const privacyLeft = privacy.getBoundingClientRect().left;

    await trigger.click();

    const dialog = app.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    // The open dialog adds no item to the host's row, so no gap moves the
    // links after the trigger.
    expect(privacy.getBoundingClientRect().left).toBe(privacyLeft);
    // Opened with the mouse, the dialog itself takes focus, so the close
    // button shows no focus ring.
    expect(focusedElement()).toBe(dialog.element());

    await userEvent.keyboard("{Escape}");

    await expect.element(dialog).not.toBeInTheDocument();
    expect(privacy.getBoundingClientRect().left).toBe(privacyLeft);

    await app.unmount();
  });
});
