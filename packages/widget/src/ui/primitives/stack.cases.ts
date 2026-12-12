import { type Sample, sampleCases } from "../case-samples.ts";
import { Stack, Text } from "../index.ts";

type H = Parameters<Sample>[0];

const items = (h: H, labels: ReadonlyArray<string> = ["One", "Two", "Three"]) =>
  labels.map((label) => Text(h).children(label));

export const StackCases = sampleCases("Stack", {
  column: (h) => Stack(h, { gap: 8 }).children(items(h)),
  row: (h) => Stack(h, { direction: "row", gap: 12 }).children(items(h)),
  rowReverse: (h) =>
    Stack(h, { direction: "rowReverse", gap: 12 }).children(items(h)),
  centered: (h) =>
    Stack(h, {
      direction: "row",
      gap: 8,
      align: "center",
      justify: "center",
    }).children(
      Text(h, { variant: "title", as: "span" }).children("Tall"),
      Text(h, { variant: "caption" }).children("short")
    ),
  between: (h) =>
    Stack(h, { direction: "row", justify: "between" }).children(
      items(h, ["Start", "End"])
    ),
  wrapping: (h) =>
    Stack(h, { direction: "row", gap: 8, wrap: true }).children(
      items(
        h,
        Array.from({ length: 24 }, (_, index) => `Item ${index + 1}`)
      )
    ),
  list: (h) =>
    Stack(h, { as: "ul", gap: 4 }).children(
      ["First", "Second"].map((label) =>
        Stack(h, { as: "li" }).children(Text(h).children(label))
      )
    ),
  growing: (h) =>
    Stack(h, { direction: "row", gap: 8 }).children(
      Stack(h, { grow: true }).children(Text(h).children("Takes the rest")),
      Text(h).children("Fixed")
    ),
  gutterGap: (h) => Stack(h, { gap: "gutter" }).children(items(h)),
  actionFooter: (h) =>
    Stack(h, { actionFooter: true }).children(Text(h).children("Page actions")),
});
