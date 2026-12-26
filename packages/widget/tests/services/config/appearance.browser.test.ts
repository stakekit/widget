import { Result } from "effect";
import { describe, expect, it } from "vitest";

import type { SKAppearance } from "../../../src/public-api/types.ts";
import { decodeHostConfiguration } from "../../../src/services/config/host-decode.ts";

const decode = (appearance: SKAppearance) => {
  const result = decodeHostConfiguration({ apiKey: "key", appearance });
  if (Result.isFailure(result)) throw result.failure;
  return {
    appearance: result.success.configuration.appearance,
    dropped: result.success.warnings.map(
      (warning) => warning._tag === "Appearance" && warning.path
    ),
  };
};

describe("appearance values the browser parses", () => {
  it.each([
    "not-a-color",
    "#6d5dfg",
    "rgb(109 93 252",
    "color-mix(in srgb, rgb(109 93 252",
    "red /* brand",
    "red; opacity: 0",
  ])("drops the color %s with a warning and applies the rest", (accent) => {
    const { appearance, dropped } = decode({
      colors: { light: { accent, text: "#111111" } },
      radius: { control: "4px" },
    });
    expect(appearance.colors.light).toEqual({ text: "#111111" });
    expect(appearance.radius).toEqual({ control: "4px" });
    expect(dropped).toEqual(["colors.light.accent"]);
  });

  it("checks every other value against the property it sets", () => {
    const { appearance, dropped } = decode({
      radius: { card: "round", control: "8px" },
      controlHeight: { md: "-4px", lg: "52px" },
      font: { mono: '"Fira Code', sans: "Inter, system-ui, sans-serif" },
      fontWeight: { medium: "heavy", semibold: "650" },
    });
    expect(appearance).toMatchObject({
      radius: { control: "8px" },
      controlHeight: { lg: "52px" },
      font: { sans: "Inter, system-ui, sans-serif" },
      fontWeight: { semibold: "650" },
    });
    expect(dropped).toEqual([
      "radius.card",
      "controlHeight.md",
      "font.mono",
      "fontWeight.medium",
    ]);
  });

  it("keeps colors of every CSS syntax, the page's custom properties included", () => {
    const light = {
      accent: "var(--brand)",
      background: "oklch(98% 0.01 280)",
      border: "color-mix(in srgb, #000 10%, transparent)",
      surface: "rgb(109 93 252 / 40%)",
      text: "black",
    };
    const { appearance, dropped } = decode({ colors: { light } });
    expect(appearance.colors.light).toEqual(light);
    expect(dropped).toEqual([]);
  });
});
