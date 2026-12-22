import type { Html } from "effect/ui/html";

import { Notice, Stack } from "../../../../ui/index.ts";
import { networkNames } from "../../../wallet/index.ts";
import { ConnectButton, makeNetworkRecovery } from "../../../wallet/views.ts";
import { PageCtaButton } from "../../../widget-shell/views.ts";

/** The Connect button docked at the page's foot, like its other actions. */
export const borrowConnectCta = <M>(h: Html.H<M>) =>
  Stack(h, { grow: true, justify: "end" }).children(
    ConnectButton(h, { props: {} })
  );

/**
 * How a wallet outside Borrow's networks gets back to one: a switch to its
 * one Borrow chain, a picker of several, a manual switch, a new connection,
 * or nothing.
 */
export const BorrowNetworkRecovery = makeNetworkRecovery(
  (h, { translator: { t }, recovery, switching, failed, onSwitch, picker }) => {
    const unsupported = (body: string) =>
      Notice(h, {
        tone: "warning",
        title: t("borrow.unsupported_network"),
        body,
      });

    switch (recovery._tag) {
      case "SwitchManually":
        return unsupported(
          t("borrow.switch_network_manually", {
            networks: networkNames(recovery.chains),
          })
        );
      case "Unavailable":
        return unsupported(t("borrow.network_unavailable"));
      case "Connect":
        return Stack(h, { gap: 8, grow: true }).children(
          unsupported(t("borrow.unsupported_network_description")),
          borrowConnectCta(h)
        );
      case "SwitchChain":
        return Stack(h, { gap: 8, grow: true }).children(
          unsupported(t("borrow.unsupported_network_description")),
          failed &&
            Notice(h, {
              tone: "danger",
              role: "alert",
              title: t("wallet_modal.confirm_error"),
              body: t("borrow.switch_network_error"),
            }),
          PageCtaButton(h, {
            cta: {
              disabled: false,
              label: t("borrow.switch_network"),
              loading: switching,
              onPress: onSwitch,
            },
          }),
          picker
        );
    }
  }
);
