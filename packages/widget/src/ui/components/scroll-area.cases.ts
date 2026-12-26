import { sampleCases } from "../case-samples.ts";
import { ScrollArea, Stack, Text } from "../index.ts";

const lines = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => `Line ${index + 1}: rewards accrue every epoch.`
  );

export const ScrollAreaCases = sampleCases("ScrollArea", {
  fits: (h) =>
    ScrollArea(h, {
      label: "Summary",
      maxHeight: "md",
      content: Stack(h, { gap: 8 }).children(
        lines(3).map((line) => Text(h, { as: "p" }).children(line))
      ),
    }),
  overflows: (h) =>
    ScrollArea(h, {
      label: "Terms",
      maxHeight: "sm",
      content: Stack(h, { gap: 8 }).children(
        lines(30).map((line) => Text(h, { as: "p" }).children(line))
      ),
    }),
});
