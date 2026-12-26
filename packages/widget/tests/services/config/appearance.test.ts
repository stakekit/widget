import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";

import type { SKAppearance } from "../../../src/public-api/types.ts";
import type { HostConfiguration } from "../../../src/services/config/host-configuration.ts";
import { decodeHostConfiguration } from "../../../src/services/config/host-decode.ts";

const decode = (settings: HostConfiguration) => {
  const result = decodeHostConfiguration({
    apiKey: "api-key",
    variant: "default",
    ...settings,
  });
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
};

const staleHostAppearance = (input: unknown) => input as SKAppearance;

const noValues = {
  colors: { light: {}, dark: {} },
  radius: {},
  controlHeight: {},
  font: {},
  fontWeight: {},
};

describe("appearance at the Host Configuration boundary", () => {
  it("defaults to the light scheme with no values", () => {
    expect(decode({}).configuration.appearance).toEqual({
      colorScheme: "light",
      ...noValues,
    });
  });

  it("keeps every valid value", () => {
    const appearance: SKAppearance = {
      colorScheme: "system",
      colors: {
        light: { accent: "#0E7C66", text: "#111111" },
        dark: { accent: "#7C3AED" },
      },
      radius: { control: "4px", shell: "0" },
      controlHeight: { lg: "52px" },
      font: { sans: "Inter, sans-serif" },
      fontWeight: { semibold: "700" },
    };

    const decoded = decode({ appearance });

    expect(decoded.configuration.appearance).toEqual({
      colorScheme: "system",
      colors: {
        light: { accent: "#0E7C66", text: "#111111" },
        dark: { accent: "#7C3AED" },
      },
      radius: { control: "4px", shell: "0" },
      controlHeight: { lg: "52px" },
      font: { sans: "Inter, sans-serif" },
      fontWeight: { semibold: "700" },
    });
    expect(decoded.warnings).toEqual([]);
  });

  it("drops each invalid value with a warning and applies the rest", () => {
    const decoded = decode({
      appearance: staleHostAppearance({
        colorScheme: "sepia",
        colors: {
          light: { accent: 42, text: "#111111", notARole: "#fff" },
          dark: "#000",
        },
        radius: { card: "" },
        controlHeight: "48px",
        fontWeight: { medium: "550" },
      }),
      hideGasFee: true,
    });

    expect(decoded.configuration.appearance).toEqual({
      ...noValues,
      colorScheme: "light",
      colors: { light: { text: "#111111" }, dark: {} },
      fontWeight: { medium: "550" },
    });
    expect(decoded.configuration.hideGasFee).toBe(true);
    expect(decoded.warnings).toEqual([
      {
        _tag: "Appearance",
        issue: "invalid-appearance-value",
        path: "colorScheme",
      },
      {
        _tag: "Appearance",
        issue: "invalid-appearance-value",
        path: "colors.light.accent",
      },
      {
        _tag: "Appearance",
        issue: "invalid-appearance-value",
        path: "colors.dark",
      },
      {
        _tag: "Appearance",
        issue: "invalid-appearance-value",
        path: "radius.card",
      },
      {
        _tag: "Appearance",
        issue: "invalid-appearance-value",
        path: "controlHeight",
      },
    ]);
  });

  it("drops a non-object appearance with a warning and applies the rest", () => {
    const decoded = decode({
      appearance: staleHostAppearance("dark"),
      hideGasFee: true,
    });

    expect(decoded.configuration.appearance).toEqual({
      colorScheme: "light",
      ...noValues,
    });
    expect(decoded.configuration.hideGasFee).toBe(true);
    expect(decoded.warnings).toEqual([
      {
        _tag: "Appearance",
        issue: "invalid-appearance-root",
        path: "appearance",
      },
    ]);
  });
});
