import { afterEach } from "vitest";
import { cdp } from "vitest/browser";

import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

// The Earn call-to-action is a Design System primary button: it fills with
// `accent` and outlines with `focusRing`, whose defaults differ by scheme.
const lightFocusRing = "rgb(74, 96, 255)";
const darkFocusRing = "rgb(140, 155, 255)";
const lightAccent = "rgb(74, 96, 255)";
const darkAccent = "rgb(76, 98, 255)";

const emulateColorScheme = (value: "light" | "dark" | "") =>
  cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value }],
  });

const earnCallToAction = async (app: MountedWidget) => {
  const cta = app.getByRole("button", { name: "Connect wallet" });
  // Disabled, it sits on the surface; enabled, it fills with the accent.
  await expect.element(cta).toBeEnabled();
  const element = cta.element();
  // Its colors transition once it becomes enabled.
  await Promise.all(element.getAnimations().map((motion) => motion.finished));
  return element;
};

const colors = (element: Element) => {
  const style = getComputedStyle(element);
  return { background: style.backgroundColor, focusRing: style.outlineColor };
};

describe("Host appearance", () => {
  afterEach(async () => {
    await emulateColorScheme("");
  });

  it("renders the light default without a theme or appearance", async () => {
    const app = await mountWidget();

    expect(colors(await earnCallToAction(app))).toEqual({
      background: lightAccent,
      focusRing: lightFocusRing,
    });

    await app.unmount();
  });

  // Was "gives an unchanged legacy darkTheme the new dark default": `theme`
  // is removed (spec §2); the dark default is reached through `appearance`.
  it("renders the dark default for a dark color scheme", async () => {
    const app = await mountWidget({ appearance: { colorScheme: "dark" } });

    expect(colors(await earnCallToAction(app))).toEqual({
      background: darkAccent,
      focusRing: darkFocusRing,
    });

    await app.unmount();
  });

  // Was "lets an appearance accent override a legacy one": without `theme`
  // (spec §2) the appearance accent has no legacy accent to override.
  it("fills and outlines with an appearance accent", async () => {
    const app = await mountWidget({
      appearance: { colors: { light: { accent: "#0E7C66" } } },
    });

    expect(colors(await earnCallToAction(app))).toEqual({
      background: "rgb(14, 124, 102)",
      // The focus ring follows a host accent in light.
      focusRing: "rgb(14, 124, 102)",
    });

    await app.unmount();
  });

  it("follows an emulated operating-system preference change without a remount", async () => {
    await emulateColorScheme("light");
    const app = await mountWidget({ appearance: { colorScheme: "system" } });
    const cta = await earnCallToAction(app);

    expect(colors(cta).focusRing).toBe(lightFocusRing);

    await emulateColorScheme("dark");
    await expect.poll(() => colors(cta).focusRing).toBe(darkFocusRing);

    await emulateColorScheme("light");
    await expect.poll(() => colors(cta).focusRing).toBe(lightFocusRing);
    expect(cta.isConnected).toBe(true);

    await app.unmount();
  });

  it("re-themes a mounted Widget when appearance changes", async () => {
    const app = await mountWidget({
      appearance: { colors: { light: { accent: "#0E7C66" } } },
    });
    const cta = await earnCallToAction(app);

    expect(colors(cta).background).toBe("rgb(14, 124, 102)");

    await app.update({
      appearance: {
        colorScheme: "dark",
        colors: { dark: { accent: "#7C3AED" } },
      },
    });

    await expect.poll(() => colors(cta).background).toBe("rgb(124, 58, 237)");
    expect(cta.isConnected).toBe(true);

    await app.unmount();
  });
});
