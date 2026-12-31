import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { BusyPresentation } from "../components/delayed-busy.ts";
import { sx } from "../sx.ts";
import { keyframes } from "../tokens/keyframes.stylex.ts";
import { loadingTiming, loadingVars, motion } from "../tokens/motion.stylex.ts";

/**
 * One wait for a whole section. Its placeholder reserves the layout before it
 * becomes visible. Keep the key stable through readiness; change it for a new
 * context. Never gate an already usable section on a background refresh.
 */
export const LoadingRegion = <M, R = never>(
  h: Html.H<M>,
  {
    key,
    loading,
    placeholder,
    content,
    fill = false,
    onHoldChange,
  }: Readonly<{
    key: string;
    loading: boolean;
    placeholder: () => View.Input<M, R>;
    content: () => View.Input<M, R>;
    fill?: boolean;
    /** Coordinate a sibling pane with the minimum visible placeholder time. */
    onHoldChange?: (change: { key: string; holding: boolean }) => M;
  }>
) =>
  BusyPresentation(h, {
    key,
    props: { key, busy: loading, mode: "load" },
    onEmit: { HoldChanged: (event) => onHoldChange?.(event) },
    view: ({ shown, revealed }) => {
      const pending = loading || shown;
      const reserved = pending && !shown;
      const body = pending ? placeholder() : content();
      if (body === null) return h.div.attr("hidden", "");
      return h.div
        .attrs({
          "aria-busy": pending ? "true" : undefined,
          "aria-hidden": reserved ? "true" : undefined,
          inert: reserved ? "" : undefined,
        })
        .pipe(
          sx([
            loadingStyles.region,
            fill && loadingStyles.fill,
            pending && loadingStyles.placeholder,
            reserved && loadingStyles.reserved,
            !pending && revealed && loadingStyles.reveal,
          ])
        )
        .children(body);
    },
  });

export const loadingStyles = stylex.create({
  region: { display: "flex", flexDirection: "column", minWidth: 0 },
  fill: { flexGrow: 1, minHeight: 0 },
  placeholder: { [loadingVars.skeletonDelay]: loadingTiming.immediate },
  reserved: { visibility: "hidden" },
  reveal: {
    animationDuration: motion.fast,
    animationName: keyframes.appear,
    animationTimingFunction: motion.easing,
  },
});
