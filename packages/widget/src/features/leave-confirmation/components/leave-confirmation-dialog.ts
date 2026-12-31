import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { AlertDialog } from "../../../ui/index.ts";

const describeLeaving = (
  t: Translator["t"],
  { requestOpen, resumable }: Record<"requestOpen" | "resumable", boolean>
) => {
  if (requestOpen) {
    return resumable
      ? t("leave_confirmation.description_open_request_resumable")
      : t("leave_confirmation.description_open_request");
  }
  return resumable
    ? t("leave_confirmation.description_resumable")
    : t("leave_confirmation.description");
};

/**
 * The Leave Confirmation (spec §5): asks before leaving would end a
 * leave-guarded Execution. "Leave" (`onLeave`) goes on; "Stay" and Escape
 * (`onStay`) keep the flow. `resumable` says the action can be finished
 * later from Activity, `requestOpen` that the wallet can still be told to
 * send what it was asked for. The block that opens it comes with the flow
 * (20); header controls that could end an Execution (14) open it too.
 */
export const LeaveConfirmationDialog = <M>(
  h: Html.H<M>,
  {
    translator: { t },
    open,
    resumable,
    requestOpen = false,
    onLeave,
    onStay,
  }: Readonly<{
    translator: Translator;
    open: boolean;
    resumable: boolean;
    requestOpen?: boolean;
    onLeave: NoInfer<M>;
    onStay: NoInfer<M>;
  }>
) =>
  AlertDialog(h, {
    key: "leave-confirmation",
    open,
    testId: "leave-confirmation",
    title: t("leave_confirmation.title"),
    description: describeLeaving(t, { requestOpen, resumable }),
    cancelLabel: t("leave_confirmation.stay"),
    confirmLabel: t("leave_confirmation.leave"),
    tone: "danger",
    onCancel: onStay,
    onConfirm: onLeave,
  });
