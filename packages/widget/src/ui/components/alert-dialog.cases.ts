import { AlertDialog, Button, Stack, Text } from "../index.ts";
import {
  PopupCaseMessage,
  type PopupSample,
  popupCases,
} from "../overlays/popup-cases.ts";

const leaveFlow: PopupSample = (h, { open, pressed }) =>
  Stack(h, { gap: 8 }).children(
    Button(h, {
      label: "Leave",
      variant: "secondary",
      testId: "opener",
      onPress: PopupCaseMessage.ChangedOpen({ open: true }),
    }),
    Text(h, { tone: "muted" })
      .attr("data-testid", "pressed")
      .children(pressed.join(", ")),
    AlertDialog(h, {
      open,
      title: "Leave this flow?",
      description: "The transactions you signed stay on chain.",
      confirmLabel: "Leave",
      cancelLabel: "Stay",
      tone: "danger",
      testId: "alert-dialog",
      onConfirm: PopupCaseMessage.Pressed({ action: "confirm" }),
      onCancel: PopupCaseMessage.ChangedOpen({ open: false }),
    })
  );

export const AlertDialogCases = popupCases("AlertDialog", {
  closed: { view: leaveFlow },
  open: { open: true, view: leaveFlow },
});
