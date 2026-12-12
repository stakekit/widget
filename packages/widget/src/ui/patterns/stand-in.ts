import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { sx } from "../sx.ts";
import { loadingTiming, loadingVars } from "../tokens/motion.stylex.ts";

/**
 * Shows `standIn`, such as a skeleton, in place of content that is still
 * settling. The content keeps rendering under it, hidden and inert, so it is
 * laid out and ready the moment the stand-in goes.
 */
export const StandIn = <M, R = never>(
  h: Html.H<M>,
  {
    show,
    standIn,
    content,
    testIds,
  }: Readonly<{
    /** Whether the stand-in shows in place of the content. */
    show: boolean;
    standIn: View.Input<M, R>;
    content: View.Input<M, R>;
    /** Render as the `data-testid` of the stand-in and of the content. */
    testIds?: Readonly<{ standIn?: string; content?: string }> | undefined;
  }>
) =>
  h.div.pipe(sx(styles.root)).children(
    show &&
      h.div
        .key("stand-in")
        .pipe(sx(styles.standIn))
        .attrs({
          "aria-hidden": "true",
          inert: "",
          "data-testid": testIds?.standIn,
        })
        .children(standIn),
    h.div
      .key("content")
      .attrs({
        "aria-hidden": show ? "true" : undefined,
        inert: show ? "" : undefined,
        "data-testid": testIds?.content,
      })
      .pipe(sx(show && styles.concealed))
      .children(content)
  );

const styles = stylex.create({
  root: { position: "relative" },
  standIn: { [loadingVars.skeletonDelay]: loadingTiming.immediate },
  concealed: {
    inset: 0,
    pointerEvents: "none",
    position: "absolute",
    visibility: "hidden",
    width: "100%",
  },
});
