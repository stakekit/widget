import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { AlertDialog } from "../../../ui/index.ts";

/** What leaving means for the Execution it ends. */
type Leaving = Readonly<{
  /** The action can be finished later from Activity. */
  resumable: boolean;
  /** The wallet can still be told to send what it was asked for. */
  requestOpen: boolean;
  /**
   * The Confidential Token a deposit's tokens are already wrapped into, which
   * only choosing it for the next deposit makes use of; unset without one.
   */
  wrappedToken?: string | null | undefined;
}>;

const describeLeaving = (
  t: Translator["t"],
  { requestOpen, resumable, wrappedToken }: Leaving
) => {
  if (!requestOpen) {
    return resumable
      ? t("leave_confirmation.description_resumable")
      : t("leave_confirmation.description");
  }
  if (resumable) {
    return t("leave_confirmation.description_open_request_resumable");
  }
  return wrappedToken
    ? t("leave_confirmation.description_open_request_wrapped", {
        symbol: wrappedToken,
      })
    : t("leave_confirmation.description_open_request");
};

/**
 * The Leave Confirmation (spec §5): asks before leaving would end a
 * leave-guarded Execution. "Leave" (`onLeave`) goes on; "Stay" and Escape
 * (`onStay`) keep the flow. The block that opens it comes with the flow
 * (20); header controls that could end an Execution (14) open it too.
 */
export const LeaveConfirmationDialog = <M>(
  h: Html.H<M>,
  {
    translator: { t },
    open,
    onLeave,
    onStay,
    ...leaving
  }: Leaving &
    Readonly<{
      translator: Translator;
      open: boolean;
      onLeave: NoInfer<M>;
      onStay: NoInfer<M>;
    }>
) =>
  AlertDialog(h, {
    key: "leave-confirmation",
    open,
    testId: "leave-confirmation",
    title: t("leave_confirmation.title"),
    description: describeLeaving(t, leaving),
    cancelLabel: t("leave_confirmation.stay"),
    confirmLabel: t("leave_confirmation.leave"),
    tone: "danger",
    onCancel: onStay,
    onConfirm: onLeave,
  });
