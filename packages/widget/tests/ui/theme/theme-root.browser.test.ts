import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { resolveColorRoles } from "../../../src/ui/composition.ts";
import { Box, Button, Card, ListRow, Text } from "../../../src/ui/index.ts";
import { skSelector } from "../../../src/ui/sk-attributes.ts";
import { color } from "../../../src/ui/tokens/color.stylex.ts";
import { callToAction } from "../../../src/ui/tokens/presentation.stylex.ts";
import { byTestId, mountView } from "../../support/mount-view.ts";

/** A `#rrggbb` color as the browser reports it. */
const hexToRgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

/** A StyleX variable's computed value on `element`. */
const variable = (element: Element, reference: string) =>
  getComputedStyle(element)
    .getPropertyValue(reference.slice("var(".length, -")".length))
    .trim();

const text = (h: Parameters<Parameters<typeof mountView>[0]>[0]) =>
  Text(h).children("Themed");

describe("ThemeRoot", () => {
  it.effect("sizes the call-to-action for the requested presentation", () =>
    Effect.gen(function* () {
      const presentation = {
        surfaceStyle: "filled",
        tabsIndicator: "underline",
        gutter: "md",
      } as const;
      const large = yield* mountView(text, {
        presentation: { ...presentation, callToActionSize: "lg" },
      });
      const medium = yield* mountView(text, {
        presentation: { ...presentation, callToActionSize: "md" },
      });

      expect(variable(large, callToAction.height)).toBe("48px");
      expect(variable(medium, callToAction.height)).toBe("40px");
    })
  );

  it.effect("spaces the gutter for the requested presentation", () =>
    Effect.gen(function* () {
      const presentation = {
        surfaceStyle: "filled",
        tabsIndicator: "underline",
        callToActionSize: "lg",
      } as const;
      const gutter = (h: Parameters<Parameters<typeof mountView>[0]>[0]) =>
        Box(h, { paddingInline: "gutter" })
          .attr("data-testid", "box")
          .children(text(h));
      const narrow = yield* mountView(gutter, {
        presentation: { ...presentation, gutter: "md" },
      });
      const wide = yield* mountView(gutter, {
        presentation: { ...presentation, gutter: "lg" },
      });

      expect(getComputedStyle(byTestId(narrow, "box")).paddingInlineStart).toBe(
        "16px"
      );
      expect(getComputedStyle(byTestId(wide, "box")).paddingInlineStart).toBe(
        "20px"
      );
    })
  );

  it.effect("carries the surface style and tabs indicator", () =>
    Effect.gen(function* () {
      const root = yield* mountView(text, {
        presentation: {
          callToActionSize: "lg",
          gutter: "md",
          surfaceStyle: "elevated",
          tabsIndicator: "pill",
        },
      });

      expect(
        root.matches(skSelector("data-sk-surface-style", "elevated"))
      ).toBe(true);
      expect(root.matches(skSelector("data-sk-tabs-indicator", "pill"))).toBe(
        true
      );
    })
  );

  it.effect("presents a preset's fixed color scheme whatever the request", () =>
    Effect.gen(function* () {
      const porto = yield* mountView(text, {
        appearancePreset: "porto",
        colorScheme: "light",
      });
      const utila = yield* mountView(text, {
        appearancePreset: "utila",
        colorScheme: "dark",
      });
      const portoRoles = resolveColorRoles("light", "porto");
      const utilaRoles = resolveColorRoles("dark", "utila");

      expect(getComputedStyle(porto).colorScheme).toBe("dark");
      expect(getComputedStyle(utila).colorScheme).toBe("light");
      // Porto's palette sits over every dark role, not the light defaults.
      expect(getComputedStyle(porto).backgroundColor).toBe(
        hexToRgb(portoRoles.background)
      );
      expect(getComputedStyle(porto).color).toBe(hexToRgb(portoRoles.text));
      expect(variable(porto, color.surface)).toBe(portoRoles.surface);
      expect(getComputedStyle(utila).backgroundColor).toBe(
        hexToRgb(utilaRoles.background)
      );
      expect(getComputedStyle(utila).color).toBe(hexToRgb(utilaRoles.text));
    })
  );

  it.effect(
    "sets a host's colors and the roles derived from them over the scheme",
    () =>
      Effect.gen(function* () {
        const root = yield* mountView(text, {
          colorScheme: "dark",
          appearance: {
            colors: {
              light: { accent: "#0E7C66" },
              dark: { accent: "#7C3AED" },
            },
            radius: { card: "3px" },
          },
        });
        const roles = resolveColorRoles("dark", "default", {
          accent: "#7C3AED",
        });

        expect(variable(root, color.accent)).toBe("#7C3AED");
        expect(variable(root, color.accentSoft)).toBe(roles.accentSoft);
        expect(getComputedStyle(root).colorScheme).toBe("dark");
      })
  );
});

describe("ThemeRoot under a host's text styles", () => {
  it.effect("stops the ones its content would inherit", () =>
    Effect.gen(function* () {
      const inherited = {
        direction: "rtl",
        fontStyle: "italic",
        fontVariantCaps: "small-caps",
        fontWeight: "800",
        hyphens: "auto",
        letterSpacing: "4px",
        overflowWrap: "anywhere",
        textAlign: "center",
        textIndent: "20px",
        textShadow: "red 1px 1px 0px",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        wordBreak: "break-all",
        wordSpacing: "8px",
      };
      Object.assign(document.body.style, inherited);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => document.body.removeAttribute("style"))
      );

      const root = yield* mountView((h) =>
        h.p.attr("data-testid", "text").children("stETH")
      );

      const style = getComputedStyle(byTestId(root, "text"));
      expect({
        direction: style.direction,
        fontStyle: style.fontStyle,
        fontVariantCaps: style.fontVariantCaps,
        fontWeight: style.fontWeight,
        hyphens: style.hyphens,
        letterSpacing: style.letterSpacing,
        overflowWrap: style.overflowWrap,
        textAlign: style.textAlign,
        textIndent: style.textIndent,
        textShadow: style.textShadow,
        textTransform: style.textTransform,
        whiteSpace: style.whiteSpace,
        wordBreak: style.wordBreak,
        wordSpacing: style.wordSpacing,
      }).toEqual({
        direction: "ltr",
        fontStyle: "normal",
        fontVariantCaps: "normal",
        fontWeight: "400",
        hyphens: "manual",
        letterSpacing: "normal",
        overflowWrap: "normal",
        textAlign: "start",
        textIndent: "0px",
        textShadow: "none",
        textTransform: "none",
        whiteSpace: "normal",
        wordBreak: "normal",
        wordSpacing: "0px",
      });
    })
  );
});

describe("ThemeRoot's parts", () => {
  const presentation = {
    callToActionSize: "lg",
    gutter: "md",
    tabsIndicator: "underline",
  } as const;
  const surfaces = (h: Parameters<Parameters<typeof mountView>[0]>[0]) =>
    Box(h).children(
      Card(h, { testId: "card" }).children(Text(h).children("Card")),
      ListRow(h, { title: "Row", testId: "row" })
    );

  it.effect("sizes the call-to-action button for the presentation", () =>
    Effect.gen(function* () {
      const cta = (h: Parameters<Parameters<typeof mountView>[0]>[0]) =>
        Button(h, { size: "cta", label: "Stake", testId: "cta" });
      const large = yield* mountView(cta, {
        presentation: { ...presentation, surfaceStyle: "filled" },
      });
      const medium = yield* mountView(cta, {
        presentation: {
          ...presentation,
          surfaceStyle: "filled",
          callToActionSize: "md",
        },
      });

      expect(getComputedStyle(byTestId(large, "cta")).height).toBe("48px");
      expect(getComputedStyle(byTestId(medium, "cta")).height).toBe("40px");
    })
  );

  it.effect("keeps filled cards flat under the filled surface style", () =>
    Effect.gen(function* () {
      const root = yield* mountView(surfaces, {
        presentation: { ...presentation, surfaceStyle: "filled" },
      });

      expect(getComputedStyle(byTestId(root, "card")).boxShadow).toBe("none");
    })
  );

  it.effect("lifts filled cards under the elevated surface style", () =>
    Effect.gen(function* () {
      const root = yield* mountView(surfaces, {
        presentation: { ...presentation, surfaceStyle: "elevated" },
      });
      const roles = resolveColorRoles("light", "default");
      const card = getComputedStyle(byTestId(root, "card"));

      expect(card.boxShadow).not.toBe("none");
      expect(card.backgroundColor).toBe(hexToRgb(roles.surfaceRaised));
    })
  );

  it.effect(
    "edges filled cards and rows in the border role under the outlined surface style",
    () =>
      Effect.gen(function* () {
        const root = yield* mountView(surfaces, {
          presentation: { ...presentation, surfaceStyle: "outlined" },
        });
        const border = hexToRgb(resolveColorRoles("light", "default").border);
        const card = getComputedStyle(byTestId(root, "card"));
        const row = getComputedStyle(byTestId(root, "row"));

        expect(card.borderTopColor).toBe(border);
        expect(card.boxShadow).toBe("none");
        expect(row.outlineStyle).toBe("solid");
        expect(row.outlineColor).toBe(border);
      })
  );

  it.effect("draws a card in a preset's fixed color scheme", () =>
    Effect.gen(function* () {
      const porto = yield* mountView(surfaces, {
        appearancePreset: "porto",
        colorScheme: "light",
      });
      const roles = resolveColorRoles("light", "porto");
      const card = getComputedStyle(byTestId(porto, "card"));

      expect(card.colorScheme).toBe("dark");
      expect(card.backgroundColor).toBe(hexToRgb(roles.surface));
      expect(card.color).toBe(hexToRgb(roles.text));
    })
  );
});

describe("The reset", () => {
  it.effect("reaches the shadow root, under every Design System style", () =>
    Effect.gen(function* () {
      const root = yield* mountView((h) =>
        h.div.children(
          h.button
            .attr("type", "button")
            .attr("data-testid", "button")
            .children("Press"),
          h.p.attr("data-testid", "paragraph").children("Text")
        )
      );
      const button = getComputedStyle(byTestId(root, "button"));

      expect(button.cursor).toBe("pointer");
      expect(button.paddingTop).toBe("0px");
      expect(getComputedStyle(byTestId(root, "paragraph")).marginTop).toBe(
        "0px"
      );
    })
  );
});
