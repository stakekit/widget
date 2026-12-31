import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { AlertDialog as KitAlertDialog } from "effect/ui/kit";

import { overlayEntryFor } from "../overlays/overlay-stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { layer } from "../tokens/layer.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { overlaySize } from "../tokens/overlay.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { font } from "../tokens/typography.stylex.ts";
import { buttonContent, buttonLook } from "./button-styles.ts";
import { Button } from "./button.ts";
import { dialogStyles } from "./dialog-styles.ts";

export type AlertDialogOptions<M> = Readonly<{
  /** Tells two alert dialogs under one parent apart. */
  key?: string;
  /** Whether it shows; the caller keeps it. */
  open: boolean;
  /** The question; names the dialog. */
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Sent by the confirm button; the caller closes the dialog. */
  onConfirm: M;
  /** Sent by Escape and the cancel button; the caller closes the dialog. */
  onCancel: M;
  /** `danger` for a confirm that loses something, such as leaving a flow. */
  tone?: "primary" | "danger";
  /** Rendered as the popup's `data-testid`. */
  testId?: string | undefined;
}>;

/**
 * A dialog that asks the user to confirm one decision, such as leaving a
 * flow. It traps focus, starting on cancel; a press outside does not close
 * it, Escape and cancel do, and focus returns to its opener.
 */
export const AlertDialog = <M>(
  h: Html.H<M>,
  {
    key,
    open,
    title,
    description,
    confirmLabel,
    cancelLabel,
    onConfirm,
    onCancel,
    tone = "primary",
    testId,
  }: AlertDialogOptions<M>
) =>
  KitAlertDialog(h, {
    ...(key === undefined ? {} : { key }),
    props: { open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => onCancel,
      Settled: () => undefined,
    },
    view: (alert) =>
      h.span.pipe(sx(styles.contents)).children(
        alert.portal(h.div)?.children(
          alert.backdrop(h.div.pipe(sx(dialogStyles.backdrop))),
          alert
            .popup(h.div.attr("data-testid", testId).pipe(sx(styles.popup)))
            .children(
              alert
                .title(h.h2.pipe(sx(styles.text)))
                .children(
                  Text(h, { variant: "title", as: "span" }).children(title)
                ),
              alert
                .description(h.p.pipe(sx(styles.text)))
                .children(Text(h, { tone: "default" }).children(description)),
              h.div.pipe(sx(styles.actions)).children(
                alert
                  .initialFocus(alert.close(h.button))
                  .attr("type", "button")
                  .pipe(buttonLook({ variant: "secondary" }))
                  .children(...buttonContent(h, { label: cancelLabel })),
                Button(h, {
                  label: confirmLabel,
                  variant: tone,
                  onPress: onConfirm,
                })
              ),
              overlayEntryFor(
                h,
                `alert-dialog:${key ?? ""}`,
                open,
                () => onCancel
              )
            )
        )
      ),
  });

const enteringOrLeaving = ":is([data-starting-style], [data-ending-style])";

const styles = stylex.create({
  contents: { display: "contents" },
  popup: {
    padding: space[24],
    borderRadius: radius.overlay,
    gap: space[12],
    backgroundColor: color.background,
    boxShadow: elevation.overlay,
    boxSizing: "border-box",
    color: color.text,
    display: "flex",
    flexDirection: "column",
    fontFamily: font.sans,
    opacity: { default: 1, [enteringOrLeaving]: 0 },
    outlineStyle: "none",
    position: "fixed",
    scale: { default: 1, [enteringOrLeaving]: 0.96 },
    transitionDuration: motion.base,
    transitionProperty: "opacity, scale",
    transitionTimingFunction: motion.easing,
    translate: "-50% -50%",
    zIndex: layer.modal,
    left: "50%",
    top: "50%",
    width: `min(${overlaySize.alertDialogWidth}, calc(100vw - 2 * ${overlaySize.dialogInset}))`,
  },
  text: { margin: 0 },
  actions: {
    gap: space[8],
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    marginTop: space[8],
  },
});
