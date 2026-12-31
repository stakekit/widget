import { sampleCases } from "../case-samples.ts";
import { Divider, Stack, Text } from "../index.ts";

export const DividerCases = sampleCases("Divider", {
  horizontal: (h) =>
    Stack(h, { gap: 8 }).children(
      Text(h).children("Above"),
      Divider(h),
      Text(h).children("Below")
    ),
  vertical: (h) =>
    Stack(h, { direction: "row", gap: 8 }).children(
      Text(h).children("Before"),
      Divider(h, { orientation: "vertical" }),
      Text(h).children("After")
    ),
});
