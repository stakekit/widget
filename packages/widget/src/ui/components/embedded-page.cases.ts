import { sampleCases } from "../case-samples.ts";
import { Box, EmbeddedPage } from "../index.ts";

export const EmbeddedPageCases = sampleCases("EmbeddedPage", {
  /** A titled frame that fills its parent's width. */
  default: (h) =>
    Box(h, { width: "full", maxWidth: "sm" }).children(
      EmbeddedPage(h, {
        src: "about:blank",
        title: "Verification",
        testId: "frame",
      })
    ),
});
