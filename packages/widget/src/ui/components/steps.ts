import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { Icon } from "../primitives/icon.ts";
import { Text } from "../primitives/text.ts";
import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { avatarSize, stepMarkerSize } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { ExternalLink } from "./external-link.ts";

/**
 * Where a step stands: waiting its turn, under way, waiting for the wallet's
 * signature, failed, cancelled by the user, or done.
 */
type StepStatus =
  | "idle"
  | "active"
  | "signing"
  | "failed"
  | "cancelled"
  | "done";

/** One step of a `Steps` timeline. */
type Step = Readonly<{
  /** Unique within the timeline. */
  id: string;
  label: string;
  status: StepStatus;
  /**
   * What the step is doing, on the line under its label, such as "Waiting
   * for signature". Unset, that line shows its status's label.
   */
  state?: string | undefined;
  /**
   * How far an active step got: its connector to the next step fills a third
   * while it is submitted and two thirds while it is confirmed. Read for an
   * active step only.
   */
  stage?: StepStage | undefined;
  /** Shown under the state, such as how long it takes or what went wrong. */
  description?: string | undefined;
  /**
   * What the step left behind, such as a sent transaction's shortened hash:
   * shown before its link, in tabular figures.
   */
  reference?: string | undefined;
  /** A link under the step, such as its transaction on a block explorer. */
  link?: StepLink | undefined;
}>;

type StepStage = "submitting" | "confirming";

type StepLink = Readonly<{
  href: string;
  /** Says where it leads, such as "View on explorer". */
  label: string;
  /** Names the new-tab icon, such as "opens in a new tab". */
  newTabLabel: string;
}>;

const markerIcons = {
  done: "CheckIcon",
  signing: "WalletIcon",
  failed: "XIcon",
  // Stopped by the user: a dash, as nothing went wrong.
  cancelled: "MinusIcon",
  active: undefined,
  idle: undefined,
} as const;

/**
 * Steps as a vertical timeline, such as a transaction's sign, submit and
 * confirm. Each step's marker shows its status, and the line under its label
 * says what it is doing, which assistive technology reads after the label;
 * the active or signing step is the current one. A signing step's marker
 * pulses a halo, an active step's turns an arc around it while its connector
 * fills by its stage; under reduced motion both hold still. Markers sit
 * centred in a column as wide as an `md` avatar, so a heading's avatar over
 * the timeline lines up with them.
 */
export const Steps = <M>(
  h: Html.H<M>,
  {
    steps,
    label,
    statusLabels,
  }: Readonly<{
    steps: ReadonlyArray<Step>;
    /** Names the list, such as "Transaction progress". */
    label: string;
    /** What each status is called: a step's state line unless it has its own. */
    statusLabels: Readonly<Record<StepStatus, string>>;
  }>
) =>
  h.ol
    .attr("aria-label", label)
    .pipe(sx(styles.list))
    .children(
      ...steps.map((step, index) => {
        const icon = markerIcons[step.status];
        return h.li
          .key(step.id)
          .attr(
            "aria-current",
            step.status === "active" || step.status === "signing"
              ? "step"
              : undefined
          )
          .pipe(sx(styles.step))
          .children(
            index < steps.length - 1 &&
              h.span
                .attr("aria-hidden", "true")
                .pipe(sx(styles.connector))
                .children(
                  h.span
                    .attr("data-step-part", "connector-fill")
                    .pipe(sx([styles.connectorFill, connectorFill(step)]))
                ),
            h.span
              .pipe(sx([styles.marker, markerStyles[step.status]]))
              .children(
                step.status === "signing" &&
                  h.span
                    .attrs({ "aria-hidden": "true", "data-step-part": "halo" })
                    .pipe(sx(styles.halo)),
                step.status === "signing" &&
                  h.span
                    .attr("aria-hidden", "true")
                    .pipe(sx([styles.halo, styles.haloEcho])),
                step.status === "active" &&
                  h.span
                    .attrs({ "aria-hidden": "true", "data-step-part": "arc" })
                    .pipe(sx(styles.arc)),
                h.span
                  .pipe(
                    sx([
                      styles.glyph,
                      step.status === "done" && styles.glyphDone,
                    ])
                  )
                  .children(icon && Icon(h, { name: icon, size: "sm" }))
              ),
            h.span.pipe(sx(styles.text)).children(
              Text(h, {
                tone: step.status === "idle" ? "muted" : "default",
                weight: "medium",
              }).children(step.label),
              Text(h, {
                variant: "caption",
                tone: stateTone[step.status],
              }).children(
                VisuallyHidden(h).children(", "),
                step.state ?? statusLabels[step.status]
              ),
              step.description !== undefined &&
                Text(h, { variant: "caption", tone: "muted" }).children(
                  step.description
                ),
              (step.reference !== undefined || step.link !== undefined) &&
                h.span.pipe(sx(styles.extras)).children(
                  step.reference !== undefined &&
                    Text(h, {
                      variant: "caption",
                      tone: "muted",
                      numeric: true,
                    }).children(step.reference),
                  step.link !== undefined &&
                    Text(h, { variant: "caption" }).children(
                      ExternalLink(h, {
                        href: step.link.href,
                        label: step.link.label,
                        newTabLabel: step.link.newTabLabel,
                      })
                    )
                )
            )
          );
      })
    );

/** The state line's tone: only a failure reads as an error. */
const stateTone = {
  idle: "muted",
  active: "muted",
  signing: "muted",
  failed: "danger",
  cancelled: "muted",
  done: "muted",
} as const satisfies Record<StepStatus, "muted" | "danger">;

/** How much of a step's connector is filled: all once it is done. */
const connectorFill = ({ status, stage }: Step) => {
  if (status === "done") return fillStyles.done;
  if (status !== "active") return fillStyles.empty;
  return stage === "confirming" ? fillStyles.confirming : fillStyles.submitting;
};

// A signature's halo: accent ripples breathe out from the marker and fade;
// held still, one rests as a soft ring around it.
const haloPulse = stylex.keyframes({
  from: { opacity: 0.45, transform: "scale(1)" },
  to: { opacity: 0, transform: "scale(2.2)" },
});

const arcSpin = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

// A step that just finished pops its check in.
const donePop = stylex.keyframes({
  "0%": { opacity: 0, transform: "scale(0.6)" },
  "60%": { opacity: 1, transform: "scale(1.12)" },
  "100%": { opacity: 1, transform: "scale(1)" },
});

const styles = stylex.create({
  list: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  step: {
    gap: space[12],
    display: "flex",
    position: "relative",
    paddingBottom: { default: space[20], ":last-child": 0 },
  },
  // Runs from each marker down to the next one, through the step's lines,
  // down the middle of the marker column.
  connector: {
    overflow: "hidden",
    backgroundColor: color.border,
    position: "absolute",
    bottom: 0,
    left: `calc(${avatarSize.md} / 2 - ${borderWidth.medium} / 2)`,
    top: stepMarkerSize.md,
    width: borderWidth.medium,
  },
  // Fills from the marker down: accent while the step is under way, the
  // success tone once it is done.
  connectorFill: {
    backgroundColor: color.accent,
    display: "block",
    transformOrigin: "top",
    transitionDuration: motion.slow,
    transitionProperty: "transform, background-color",
    transitionTimingFunction: motion.easing,
    height: "100%",
    width: "100%",
  },
  // Centred in a column as wide as an `md` avatar.
  marker: {
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: borderWidth.medium,
    marginInline: `calc((${avatarSize.md} - ${stepMarkerSize.md}) / 2)`,
    alignItems: "center",
    boxSizing: "border-box",
    display: "flex",
    flexShrink: 0,
    justifyContent: "center",
    position: "relative",
    height: stepMarkerSize.md,
    width: stepMarkerSize.md,
  },
  // Painted over the halo and the arc.
  glyph: { display: "flex", position: "relative" },
  // A step that just finished pops its check in; the marker keeps its size.
  glyphDone: {
    animationDuration: motion.slow,
    animationName: donePop,
    animationTimingFunction: motion.easing,
  },
  halo: {
    inset: 0,
    borderColor: color.accent,
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: borderWidth.medium,
    animationDuration: motion.halo,
    animationIterationCount: "infinite",
    animationName: haloPulse,
    animationTimingFunction: motion.easing,
    backgroundColor: color.accent,
    boxSizing: "border-box",
    opacity: 0.2,
    pointerEvents: "none",
    position: "absolute",
    transform: "scale(1.5)",
  },
  // A second ripple half a breath behind, so one is always on its way out.
  haloEcho: { animationDelay: motion.haloEcho },
  // The marker's ring: a thick accent quarter turning on a light track. The
  // accent arc carries the meaning, so it is what holds 3:1 on every surface.
  arc: {
    inset: 0,
    borderColor: color.border,
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: borderWidth.thick,
    animationDuration: motion.spin,
    animationIterationCount: "infinite",
    animationName: arcSpin,
    animationTimingFunction: motion.linear,
    boxSizing: "border-box",
    pointerEvents: "none",
    position: "absolute",
    borderTopColor: color.accent,
  },
  // The label's first line sits centred on the marker.
  text: {
    gap: space[2],
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    paddingTop: space[2],
  },
  // A sent transaction's hash beside its explorer link.
  extras: {
    alignItems: "baseline",
    columnGap: space[8],
    display: "flex",
    flexWrap: "wrap",
    paddingTop: space[6],
  },
});

const fillStyles = stylex.create({
  empty: { transform: "scaleY(0)" },
  submitting: { transform: "scaleY(0.33)" },
  confirming: { transform: "scaleY(0.67)" },
  // A finished step's connector leads on in the success tone, as far as it
  // got; the accent stays with the step under way.
  done: { backgroundColor: color.success, transform: "none" },
});

// Every marker is a 24px disc: waiting is a ring on the surface, in
// `textMuted` so the ring alone reaches 3:1 (WCAG 1.4.11), the step under
// way an accent arc turning on its ring, a signature a wallet on the accent
// tint, done and failed an outline check and cross in their status tones,
// and a step the user cancelled a muted dash on the waiting ring, since
// nothing went wrong. The arc and the halo fill the marker, which draws no
// border of its own under them.
const markerStyles = stylex.create({
  idle: { borderColor: color.textMuted, backgroundColor: color.surface },
  active: { borderWidth: 0, color: color.accentText },
  // The accent ring holds the marker against its halo.
  signing: {
    borderColor: color.accent,
    backgroundColor: color.accentSoft,
    color: color.accentText,
  },
  failed: { borderColor: color.danger, color: color.danger },
  cancelled: {
    borderColor: color.textMuted,
    backgroundColor: color.surface,
    color: color.textMuted,
  },
  done: { borderColor: color.success, color: color.success },
});
