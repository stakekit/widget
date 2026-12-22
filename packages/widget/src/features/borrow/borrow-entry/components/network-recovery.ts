import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Notice, Stack } from "../../../../ui/index.ts";
import {
  ConnectButton,
  networkRecovery,
  networkRecoveryInit,
  NetworkRecoveryMessage,
  networkRecoveryPicker,
  networkRecoverySubscriptions,
  networkRecoveryUpdate,
  SelectChainHere,
} from "../../../wallet/views.ts";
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
export const BorrowNetworkRecoveryNoDeps = networkRecovery.make({
  init: networkRecoveryInit,
  update: networkRecoveryUpdate,
  subscriptions: networkRecoverySubscriptions,
  view: (h, model) => {
    const { t } = h.reads.instance.translator;
    const { recovery } = h.props;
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
            networks: recovery.chains.map((chain) => chain.name).join(", "),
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
          model.selection.failedChainId !== undefined &&
            Notice(h, {
              tone: "danger",
              title: t("wallet_modal.confirm_error"),
              body: t("borrow.switch_network_error"),
            }),
          PageCtaButton(h, {
            cta: {
              disabled: false,
              label: t("borrow.switch_network"),
              loading: model.selection.pendingChainId !== undefined,
              onPress: NetworkRecoveryMessage.PressedSwitch(),
            },
          }),
          networkRecoveryPicker(h, recovery, model.pickerOpen)
        );
    }
  },
});

export const BorrowNetworkRecovery = Component.provide(
  BorrowNetworkRecoveryNoDeps,
  SelectChainHere.layer
);
