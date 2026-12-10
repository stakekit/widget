import { type Sample, sampleCases } from "../case-samples.ts";
import { Box, Grid, Text } from "../index.ts";

type H = Parameters<Sample>[0];

const cells = (h: H, count: number) =>
  Array.from({ length: count }, (_, index) =>
    Box(h, { padding: 8 }).children(Text(h).children(`Cell ${index + 1}`))
  );

export const GridCases = sampleCases("Grid", {
  twoColumns: (h) => Grid(h, { columns: 2, gap: 8 }).children(cells(h, 4)),
  fourColumns: (h) => Grid(h, { columns: 4, gap: 8 }).children(cells(h, 8)),
  metrics: (h) =>
    Grid(h, { columns: "metrics", gap: 12 }).children(cells(h, 5)),
  responsive: (h) =>
    Grid(h, { columns: { base: 1, sm: 2, md: 3 }, gap: 8 }).children(
      cells(h, 6)
    ),
  flanked: (h) =>
    Grid(h, { columns: "flanked", align: "center" }).children(
      Text(h).children("Back"),
      Text(h, { variant: "heading", as: "h2" }).children("Centered title"),
      Text(h, { align: "end" }).children("Close")
    ),
});
