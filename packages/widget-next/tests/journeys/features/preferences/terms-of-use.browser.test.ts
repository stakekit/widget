import { mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

/** The documented storage key (spec §2), written out so a rename fails here. */
const tosAccepted = "sk-widget@1//tosAccepted";

const agreement = "I have read and agree to the Terms of Use";

/**
 * A Utila host requires its users to acknowledge the terms of use: the
 * dialog asks once per device, before the user goes on, and each answer is
 * reported to the host.
 */
const renderUtila = async () => {
  const tracked: Array<string> = [];
  const app = await mountWidget(
    { variant: "utila" },
    {
      listeners: {
        "yield-track": (event) => tracked.push(event.detail.event),
      },
    }
  );
  return { app, tracked };
};

describe("Terms of use", () => {
  it("asks once per device: accepting waits for the agreement and is remembered", async () => {
    localStorage.removeItem(tosAccepted);
    const { app, tracked } = await renderUtila();

    const dialog = app.getByRole("dialog");
    await expect
      .element(dialog.getByRole("heading", { name: "Terms of use" }))
      .toBeVisible();
    const accept = app.getByRole("button", { name: "I accept" });
    await expect.element(accept).toBeDisabled();

    await app.getByRole("checkbox", { name: agreement }).click();
    await expect.element(accept).toBeEnabled();
    await accept.click();

    await expect.element(dialog).not.toBeInTheDocument();
    expect(localStorage.getItem(tosAccepted)).toBe("true");
    expect(tracked).toEqual(
      expect.arrayContaining(["Terms modal opened", "Terms modal accepted"])
    );
    await app.unmount();

    // Mounted again on this device, nothing asks: once the help the host
    // opens shows, the stored answer has long been read.
    const again = await renderUtila();
    await again.app.openHelp("whatIsStakeKit");
    await expect
      .element(again.app.getByRole("heading", { name: "What is Yield.xyz?" }))
      .toBeVisible();
    await expect
      .element(again.app.getByRole("checkbox", { name: agreement }))
      .not.toBeInTheDocument();
    await again.app.unmount();
  });

  it("closing the dialog acknowledges the terms too", async () => {
    localStorage.removeItem(tosAccepted);
    const { app, tracked } = await renderUtila();

    const dialog = app.getByRole("dialog");
    await expect
      .element(dialog.getByRole("heading", { name: "Terms of use" }))
      .toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();

    await expect.element(dialog).not.toBeInTheDocument();
    expect(localStorage.getItem(tosAccepted)).toBe("true");
    expect(tracked).toContain("Terms modal declined");
    await app.unmount();
  });

  it("links the complete terms from the dialog", async () => {
    localStorage.removeItem(tosAccepted);
    const { app } = await renderUtila();

    const link = app
      .getByRole("dialog")
      .getByRole("link", { name: /docs\.yield\.xyz\/docs\/terms-of-use/ });
    await expect
      .element(link)
      .toHaveAttribute("href", "https://docs.yield.xyz/docs/terms-of-use");
    await app.unmount();
  });
});
