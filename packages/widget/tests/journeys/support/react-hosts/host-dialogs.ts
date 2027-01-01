/**
 * Host pages built with React dialog libraries, for the journeys that place
 * the Widget inside a host's modal dialog. The host's React, not the
 * Widget's: the Widget mounts into the dialog's `[data-widget-mount]` as its
 * own root. Written with `createElement` so the package compiles no JSX.
 */
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import * as RadixDialog from "@radix-ui/react-dialog";
import {
  createElement,
  type PropsWithChildren,
  type ReactElement,
  useState,
} from "react";
import { render } from "vitest-browser-react";

const hostDialogName = "Host dialog";

/** The marker the tests find the host's dialog by. */
const hostDialogMarker: Readonly<Record<`data-${string}`, string>> = {
  "data-host-dialog": "",
};

type HostDialog = (
  props: PropsWithChildren<{ readonly onOpenChange: (open: boolean) => void }>
) => ReactElement;

/** With its overlay, as shadcn's dialog has, which locks the page's scroll. */
const RadixHostDialog: HostDialog = ({ children, onOpenChange }) => {
  const [open, setOpen] = useState(true);
  return createElement(
    RadixDialog.Root,
    {
      open,
      onOpenChange: (next: boolean) => {
        onOpenChange(next);
        setOpen(next);
      },
    },
    createElement(
      RadixDialog.Portal,
      null,
      createElement(RadixDialog.Overlay),
      createElement(
        RadixDialog.Content,
        { ...hostDialogMarker, "aria-describedby": undefined },
        createElement(RadixDialog.Title, null, hostDialogName),
        children
      )
    )
  );
};

const BaseUiHostDialog: HostDialog = ({ children, onOpenChange }) => {
  const [open, setOpen] = useState(true);
  return createElement(
    BaseDialog.Root,
    {
      open,
      onOpenChange: (next: boolean) => {
        onOpenChange(next);
        setOpen(next);
      },
    },
    createElement(
      BaseDialog.Portal,
      null,
      createElement(
        BaseDialog.Popup,
        hostDialogMarker,
        createElement(BaseDialog.Title, null, hostDialogName),
        children
      )
    )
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
    createElement(
      Dialog,
      { onOpenChange },
      createElement("div", { "data-widget-mount": "" })
    )
  );
  return { unmount: () => host.unmount() };
};
