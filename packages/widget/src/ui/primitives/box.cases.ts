import { sampleCases } from "../case-samples.ts";
import { Box, Text } from "../index.ts";

export const BoxCases = sampleCases("Box", {
  padded: (h) =>
    Box(h, { padding: 16 }).children(Text(h).children("Padded on every side")),
  axes: (h) =>
    Box(h, { padding: 8, paddingInline: 24 }).children(
      Text(h).children("The inline axis wins over padding")
    ),
  section: (h) =>
    Box(h, { as: "section", paddingBlock: "section", paddingInline: "gutter" })
      .attr("aria-label", "Section")
      .children(Text(h).children("Section and gutter insets")),
  fit: (h) =>
    Box(h, { width: "fit", padding: 8 }).children(
      Text(h).children("Shrinks to its content")
    ),
  capped: (h) =>
    Box(h, { width: "full", maxWidth: "sm" }).children(
      Text(h).children("Capped at the small container width")
    ),
  heldHeight: (h) =>
    Box(h, { minHeight: "controlLg" }).children(
      Text(h).children("Holds a large control's height")
    ),
  clipped: (h) =>
    Box(h, { overflow: "hidden", position: "relative" }).children(
      Text(h, { truncate: true }).children(
        "Clipped content keeps to its box, however long the line runs on"
      )
    ),
  sticky: (h) =>
    Box(h, { position: "sticky" }).children(Text(h).children("Sticks on top")),
});
