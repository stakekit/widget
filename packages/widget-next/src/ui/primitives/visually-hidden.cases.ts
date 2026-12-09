import { sampleCases } from "../case-samples.ts";
import { Stack, Text, VisuallyHidden } from "../index.ts";

export const VisuallyHiddenCases = sampleCases("VisuallyHidden", {
  description: (h) =>
    Stack(h, { gap: 4 }).children(
      Text(h)
        .attr("aria-describedby", "visually-hidden-description")
        .children("Shown"),
      VisuallyHidden(h)
        .attr("id", "visually-hidden-description")
        .children("Read aloud, never painted")
    ),
  status: (h) =>
    VisuallyHidden(h, { role: "status" }).children("Copied to the clipboard"),
});
