import { afterEach, describe, expect, it } from "vitest";
import { cdp } from "vitest/browser";

import { resolveColorRoles } from "../../src/ui/composition.ts";
import { color } from "../../src/ui/tokens/color.stylex.ts";
import {
  callToAction,
  gutter,
} from "../../src/ui/tokens/presentation.stylex.ts";
import { radius } from "../../src/ui/tokens/radius.stylex.ts";
import {
  type MountedYieldWidget,
  mountYieldWidget,
} from "../support/mount-yield-widget.ts";

const emulateColorScheme = (value: "light" | "dark" | "") =>
  cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value }],
  });

const themeRoot = (widget: MountedYieldWidget) => {
  const root = widget.root.querySelector("[data-sk-root]");
  if (root === null) throw new Error("The widget has no theme root");
  return root;
};

/** A StyleX variable's computed value on the widget's theme root. */
const variable = (widget: MountedYieldWidget, reference: string) =>
  getComputedStyle(themeRoot(widget))
    .getPropertyValue(reference.slice("var(".length, -")".length))
    .trim();

const { light, dark } = {
  light: resolveColorRoles("light", "default"),
  dark: resolveColorRoles("dark", "default"),
};

// The theme the element's root applies (spec §6), read on its theme root
// and its styles in the shadow root: no part draws with it yet, so the
// `appearance` journey, which reads the Earn call-to-action, waits for it.
describe("The widget's theme", () => {
  afterEach(async () => {
    await emulateColorScheme("");
  });

  it("is the light default without an appearance, styled in the shadow root", async () => {
    const widget = await mountYieldWidget({ apiKey: "key" });
    const frame = widget.frame();

    expect(variable(widget, color.accent)).toBe(light.accent);
    expect(getComputedStyle(themeRoot(widget)).colorScheme).toBe("light");
    expect(getComputedStyle(themeRoot(widget)).fontSize).toBe("14px");
    expect(frame && getComputedStyle(frame).borderTopLeftRadius).toBe("20px");

    await widget.unmount();
  });

  it("presents a dark color scheme", async () => {
    const widget = await mountYieldWidget({
      apiKey: "key",
      appearance: { colorScheme: "dark" },
    });

    expect(variable(widget, color.accent)).toBe(dark.accent);
    expect(variable(widget, color.focusRing)).toBe(dark.focusRing);
    expect(getComputedStyle(themeRoot(widget)).colorScheme).toBe("dark");

    await widget.unmount();
  });

  it("applies the host's appearance over the scheme", async () => {
    const widget = await mountYieldWidget({
      apiKey: "key",
      appearance: {
        colors: { light: { accent: "#0E7C66" } },
        radius: { shell: "4px" },
      },
    });
    const frame = widget.frame();

    expect(variable(widget, color.accent)).toBe("#0E7C66");
    // The focus ring follows a host accent in light.
    expect(variable(widget, color.focusRing)).toBe("#0E7C66");
    expect(variable(widget, radius.shell)).toBe("4px");
    expect(frame && getComputedStyle(frame).borderTopLeftRadius).toBe("4px");

    await widget.unmount();
  });

  it("follows the operating system's color scheme live under `system`", async () => {
    await emulateColorScheme("light");
    const widget = await mountYieldWidget({
      apiKey: "key",
      appearance: { colorScheme: "system" },
    });
    const root = themeRoot(widget);

    await expect.poll(() => variable(widget, color.accent)).toBe(light.accent);

    await emulateColorScheme("dark");
    await expect.poll(() => variable(widget, color.accent)).toBe(dark.accent);

    await emulateColorScheme("light");
    await expect.poll(() => variable(widget, color.accent)).toBe(light.accent);
    expect(themeRoot(widget)).toBe(root);

    await widget.unmount();
  });

  it("re-themes when the appearance changes", async () => {
    const widget = await mountYieldWidget({
      apiKey: "key",
      appearance: { colors: { light: { accent: "#0E7C66" } } },
    });
    const root = themeRoot(widget);

    await widget.update({
      appearance: {
        colorScheme: "dark",
        colors: { dark: { accent: "#7C3AED" } },
      },
    });

    await expect.poll(() => variable(widget, color.accent)).toBe("#7C3AED");
    expect(getComputedStyle(root).colorScheme).toBe("dark");
    expect(themeRoot(widget)).toBe(root);

    await widget.unmount();
  });

  it("presents the Host Profile's Appearance Preset and its fixed scheme", async () => {
    const widget = await mountYieldWidget({ apiKey: "key", variant: "porto" });

    expect(getComputedStyle(themeRoot(widget)).colorScheme).toBe("dark");
    expect(variable(widget, color.accent)).toBe(
      resolveColorRoles("light", "porto").accent
    );

    await widget.unmount();
  });

  it("presents the Layout's settings under the Host Profile's overrides", async () => {
    const widget = await mountYieldWidget({
      apiKey: "key",
      variant: "finery",
      layout: "dashboard",
    });
    const root = themeRoot(widget);

    // The Dashboard's gutter and call-to-action; Finery's surfaces and tabs.
    expect(variable(widget, gutter.size)).toBe("20px");
    expect(variable(widget, callToAction.height)).toBe("40px");
    expect(root.getAttribute("data-sk-surface-style")).toBe("elevated");
    expect(root.getAttribute("data-sk-tabs-indicator")).toBe("underline");

    await widget.unmount();
  });
});
