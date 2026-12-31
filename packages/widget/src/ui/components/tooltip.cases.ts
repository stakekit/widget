import { Button, IconButton, Tooltip, TooltipGroup } from "../index.ts";
import { PopupCaseMessage, popupCases } from "../overlays/popup-cases.ts";
import { Stack } from "../primitives/stack.ts";

const onOpenChange = (open: boolean) => PopupCaseMessage.ChangedOpen({ open });

export const TooltipCases = popupCases("Tooltip", {
  closed: {
    view: (h, { open }) =>
      Tooltip(h, {
        label: "Copy address",
        open,
        onOpenChange,
        trigger: Button(h, {
          label: "Copy",
          variant: "secondary",
          testId: "trigger",
        }),
      }),
  },
  open: {
    open: true,
    view: (h, { open }) =>
      Tooltip(h, {
        label: "Copy address",
        open,
        onOpenChange,
        side: "bottom",
        trigger: Button(h, {
          label: "Copy",
          variant: "secondary",
          testId: "trigger",
        }),
      }),
  },
  grouped: {
    view: (h, { open }) =>
      TooltipGroup(
        h,
        Stack(h, { direction: "row", gap: 8 }).children(
          Tooltip(h, {
            key: "audited",
            label: "Audited",
            open,
            onOpenChange,
            grouped: true,
            trigger: IconButton(h, {
              icon: "ShieldIcon",
              label: "Audited",
              size: "md",
            }),
          }),
          Tooltip(h, {
            key: "insured",
            label: "Insured",
            open: false,
            onOpenChange: () => PopupCaseMessage.Pressed({ action: "insured" }),
            grouped: true,
            trigger: IconButton(h, {
              icon: "LockIcon",
              label: "Insured",
              size: "md",
            }),
          })
        )
      ),
  },
});
