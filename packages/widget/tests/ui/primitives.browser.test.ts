import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { onTestFinished } from "vitest";

import { Box, Grid, Stack, Text } from "../../src/ui/index.ts";
import type { TypeRole } from "../../src/ui/index.ts";
import { IconCases } from "../../src/ui/primitives/icon.cases.ts";
import {
  byRole,
  byTestId,
  mountCase,
  mountView,
} from "../support/mount-view.ts";

type H = Parameters<Parameters<typeof mountView>[0]>[0];

// A size container, as the Widget root and each SplitView pane are.
const frame = (h: H, width: number) =>
  h.div.attr("style", `container-type:inline-size;width:${width}px`);

const columnCount = (element: Element) =>
  getComputedStyle(element).gridTemplateColumns.split(" ").length;

const cells = (h: H, count: number) =>
  Array.from({ length: count }, (_, index) =>
    h.span.children(`Cell ${index + 1}`)
  );

describe("Icon", () => {
  it.effect("draws the maintenance wrench with no cross over it", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(IconCases.set);
      const pathsOf = (name: string) =>
        Array.from(byRole(root, "img", name).querySelectorAll("path"), (path) =>
          path.getAttribute("d")
        );
      const cross = pathsOf("XIcon");

      expect(cross).toHaveLength(1);
      expect(pathsOf("WrenchIcon")).not.toContain(cross[0]);
    })
  );
});

describe("Grid", () => {
  // `split` follows a splitting WidgetFrame, not a container query.
  for (const width of [380, 600, 1000]) {
    it.effect(
      `takes one column in a ${width} px container outside a WidgetFrame from { base: 1, split: 2 }`,
      () =>
        Effect.gen(function* () {
          const root = yield* mountView((h) =>
            frame(h, width).children(
              Grid(h, { columns: { base: 1, split: 2 } })
                .attr("data-testid", "grid")
                .children(cells(h, 2))
            )
          );

          expect(columnCount(byTestId(root, "grid"))).toBe(1);
        })
    );
  }

  it.effect("follows the container's width with responsive columns", () =>
    Effect.gen(function* () {
      const grid = (h: H, width: number) =>
        frame(h, width).children(
          Grid(h, { columns: { base: 1, sm: 2, md: 3 } })
            .attr("data-testid", `grid-${width}`)
            .children(cells(h, 3))
        );
      const root = yield* mountView((h) =>
        h.div.children(grid(h, 380), grid(h, 450), grid(h, 600))
      );

      expect(
        [380, 450, 600].map((width) =>
          columnCount(byTestId(root, `grid-${width}`))
        )
      ).toEqual([1, 2, 3]);
    })
  );

  it.effect("keeps a nested grid's own columns at every container size", () =>
    Effect.gen(function* () {
      const root = yield* mountView((h) =>
        frame(h, 1000).children(
          Grid(h, { columns: { base: 1, split: 2 } }).children(
            Grid(h, { columns: 3 })
              .attr("data-testid", "plain")
              .children(cells(h, 3)),
            Grid(h, { columns: { base: 4 } })
              .attr("data-testid", "responsive")
              .children(cells(h, 4))
          )
        )
      );

      expect(columnCount(byTestId(root, "plain"))).toBe(3);
      expect(columnCount(byTestId(root, "responsive"))).toBe(4);
    })
  );
});

describe("Stack", () => {
  it.effect("applies its own values, not its parent's, when nested", () =>
    Effect.gen(function* () {
      const root = yield* mountView((h) =>
        h.div.children(
          Stack(h, {
            direction: "row",
            gap: 16,
            align: "center",
            justify: "between",
          }).children(
            Stack(h).attr("data-testid", "nested").children(cells(h, 2))
          ),
          h.div
            .attr("data-testid", "reference")
            .attr(
              "style",
              "display:flex;flex-direction:column;gap:0;align-items:stretch;justify-content:flex-start"
            )
        )
      );
      const layout = (testId: string) => {
        const style = getComputedStyle(byTestId(root, testId));
        return {
          flexDirection: style.flexDirection,
          gap: style.rowGap,
          alignItems: style.alignItems,
          justifyContent: style.justifyContent,
        };
      };

      expect(layout("nested")).toEqual(layout("reference"));
    })
  );
});

describe("Box", () => {
  it.effect("lets an axis's padding win over padding", () =>
    Effect.gen(function* () {
      const root = yield* mountView((h) =>
        Box(h, { padding: 8, paddingInline: 24 })
          .attr("data-testid", "box")
          .children(cells(h, 1))
      );
      const style = getComputedStyle(byTestId(root, "box"));

      expect([style.paddingTop, style.paddingLeft]).toEqual(["8px", "24px"]);
    })
  );
});

// Each type role, and whether it sets figures in tabular numerals.
const roles: ReadonlyArray<{ variant: TypeRole; tabular: boolean }> = [
  { variant: "display", tabular: true },
  { variant: "title", tabular: false },
  { variant: "heading", tabular: false },
  { variant: "metric", tabular: true },
  { variant: "body", tabular: false },
  { variant: "label", tabular: false },
  { variant: "caption", tabular: false },
  { variant: "overline", tabular: false },
];

describe("Text", () => {
  for (const { variant, tabular } of roles) {
    it.effect(`sets ${variant} in px, whatever the root font size`, () =>
      Effect.gen(function* () {
        const page = document.documentElement.style;
        onTestFinished(() => {
          page.removeProperty("font-size");
        });
        page.fontSize = "16px";
        const root = yield* mountView((h) =>
          Text(h, { variant, as: "p" })
            .attr("data-testid", "text")
            .children("1,234.56")
        );
        const style = getComputedStyle(byTestId(root, "text"));
        const atDefaultRoot = {
          fontSize: style.fontSize,
          lineHeight: style.lineHeight,
        };

        page.fontSize = "24px";

        expect({
          fontSize: style.fontSize,
          lineHeight: style.lineHeight,
        }).toEqual(atDefaultRoot);
        expect(style.fontVariantNumeric === "tabular-nums").toBe(tabular);
      })
    );
  }

  it.effect("draws its icon at the start of its first line", () =>
    Effect.gen(function* () {
      const root = yield* mountView((h) =>
        Text(h, { as: "p", icon: "InfoIcon" })
          .attr("data-testid", "text")
          .children("Informational")
      );
      const text = byTestId(root, "text");

      expect(text.firstElementChild?.querySelector("svg")).not.toBeNull();
      expect(text.textContent).toBe("Informational");
    })
  );
});
