/**
 * Host pages built with React dialog libraries, for the journeys that place
 * the Widget inside a host's modal dialog. The host's React, not the
 * Widget's: the Widget mounts into the dialog's `[data-widget-mount]` as its
 * own root. Removed or rewritten at cutover with React (spec §11).
 */
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import * as RadixDialog from "@radix-ui/react-dialog";
import { type PropsWithChildren, useState } from "react";
import { render } from "vitest-browser-react";

const hostDialogName = "Host dialog";

type HostDialog = (
  props: PropsWithChildren<{ readonly onOpenChange: (open: boolean) => void }>
) => React.ReactElement;

const RadixHostDialog: HostDialog = ({ children, onOpenChange }) => {
  const [open, setOpen] = useState(true);
  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        setOpen(next);
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Content data-host-dialog="" aria-describedby={undefined}>
          <RadixDialog.Title>{hostDialogName}</RadixDialog.Title>
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
};

const BaseUiHostDialog: HostDialog = ({ children, onOpenChange }) => {
  const [open, setOpen] = useState(true);
  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        setOpen(next);
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Popup data-host-dialog="">
          <BaseDialog.Title>{hostDialogName}</BaseDialog.Title>
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
};

export const hostDialogLibraries = ["Radix", "Base UI"] as const;

export type HostDialogLibrary = (typeof hostDialogLibraries)[number];

/** Opens a host's dialog holding an empty `[data-widget-mount]` element. */
export const renderHostDialog = async (
  library: HostDialogLibrary,
  onOpenChange: (open: boolean) => void
) => {
  const Dialog = library === "Radix" ? RadixHostDialog : BaseUiHostDialog;
  const host = await render(
    <Dialog onOpenChange={onOpenChange}>
      <div data-widget-mount="" />
    </Dialog>
  );
  return { unmount: () => host.unmount() };
};
