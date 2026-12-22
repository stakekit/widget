import { Predicate, Schema, Stream } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  WalletChainSelection,
  WalletChainSelectionState,
} from "../../../services/wallet/wallet-chain-selection.ts";
import type { WalletNetworkRecovery } from "../../../services/wallet/wallet-choices.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { Button, EmptyState, Notice, Stack } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { unsupportedNetworkBody } from "../model/network-recovery.ts";
import { SelectChainHere, WalletChainPicker } from "./chain-dialog.ts";
import { DisconnectButton } from "./wallet-header.ts";

const RecoverySchema = opaque(
  "WalletNetworkRecovery",
  (value: unknown): value is WalletNetworkRecovery =>
    Predicate.isObjectOrArray(value) && "_tag" in value
);

export const NetworkRecoveryMessage = UiSchema.TaggedEnum({
  PressedSwitch: {},
  ClosedPicker: {},
  ChangedSelection: { selection: WalletChainSelectionState },
});

/**
 * How a wallet gets back to a network a feature accepts, its Model and
 * logic shared by the views that offer it: a switch to its one such network
 * or a picker of several. Leaving it interrupts a switch it started.
 */
export const networkRecovery = Html.component({
  name: "NetworkRecovery",
  props: Schema.Struct({
    recovery: RecoverySchema,
    /** Offers to disconnect a wallet with no such network. */
    canDisconnect: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    pickerOpen: Schema.Boolean,
    selection: WalletChainSelectionState,
  }),
  message: NetworkRecoveryMessage,
  reads: { instance: WidgetInstanceKey },
});

export const networkRecoveryInit = () => ({ pickerOpen: false, selection: {} });

export const networkRecoveryUpdate = networkRecovery.update({
  PressedSwitch: ($) => {
    const { recovery } = $.props;
    if (recovery._tag !== "SwitchChain") return $.model;
    const [onlyChain] = recovery.chains;
    return recovery.chains.length === 1 && onlyChain !== undefined
      ? $.run(
          SelectChainHere.make({ chainId: onlyChain.id, intent: "Recovery" })
        )
      : $.evolve({ pickerOpen: true });
  },
  ClosedPicker: ($) => $.evolve({ pickerOpen: false }),
  ChangedSelection: ($, { selection }) => $.evolve({ selection }),
});

export const networkRecoverySubscriptions = networkRecovery.subscriptions(
  ({ props }) =>
    props.recovery._tag === "SwitchChain"
      ? [
          Subscription.make(
            "selection",
            Stream.unwrap(
              WalletChainSelection.useSync(
                (chainSelection) => chainSelection.selection
              )
            ).pipe(
              // A broken Wallet Runtime invariant is a widget failure.
              Stream.orDie,
              Stream.map((selection) =>
                NetworkRecoveryMessage.ChangedSelection({ selection })
              )
            )
          ),
        ]
      : []
);

/** The picker of the networks a wallet can switch to, while it is open. */
export const networkRecoveryPicker = (
  h: Html.H<typeof NetworkRecoveryMessage.Type>,
  recovery: WalletNetworkRecovery,
  open: boolean
) =>
  open &&
  recovery._tag === "SwitchChain" &&
  WalletChainPicker(h, {
    props: { chains: recovery.chains },
    onEmit: { Closed: () => NetworkRecoveryMessage.ClosedPicker() },
  });

const switchFailedNotice = <M>(
  h: Html.H<M>,
  { t }: Translator,
  { failedChainId }: typeof WalletChainSelectionState.Type
) =>
  failedChainId !== undefined &&
  Notice(h, {
    tone: "danger",
    title: t("wallet_modal.confirm_error"),
    body: t("wallet_modal.unsupported_network.switch_error"),
  });

/** Without a supported network, only another wallet leads on. */
const disconnectable = ({
  recovery,
  canDisconnect,
}: Readonly<{
  recovery: WalletNetworkRecovery;
  canDisconnect?: boolean | undefined;
}>) => recovery._tag === "Unavailable" && canDisconnect === true;

const parts = {
  init: networkRecoveryInit,
  update: networkRecoveryUpdate,
  subscriptions: networkRecoverySubscriptions,
};

/**
 * The primary call to action of a wallet on an unsupported network: a
 * button that switches it, or a notice saying how where the wallet cannot
 * be switched from here, with a disconnect where it has no such network.
 */
export const NetworkRecoveryAction = Component.provide(
  networkRecovery.make({
    ...parts,
    view: (h, { pickerOpen, selection }) => {
      const { translator } = h.reads.instance;
      const { recovery } = h.props;
      if (recovery._tag !== "SwitchChain") {
        return Stack(h, { gap: 12 }).children(
          Notice(h, {
            tone: "warning",
            title: translator.t("wallet_modal.unsupported_network.title"),
            body: unsupportedNetworkBody(translator, recovery),
          }),
          disconnectable(h.props) &&
            DisconnectButton(h, { key: "disconnect", props: { size: "cta" } })
        );
      }
      return Stack(h, { gap: 12 }).children(
        switchFailedNotice(h, translator, selection),
        Button(h, {
          label: translator.t("wallet_modal.unsupported_network.switch"),
          variant: "primary",
          size: "cta",
          loading: selection.pendingChainId !== undefined,
          onPress: NetworkRecoveryMessage.PressedSwitch(),
        }),
        networkRecoveryPicker(h, recovery, pickerOpen)
      );
    },
  }),
  SelectChainHere.layer
);

/**
 * Stands in for what a section shows once a wallet is on a supported
 * network, such as positions or activity: what happened and the way back.
 */
export const NetworkRecoveryState = Component.provide(
  networkRecovery.make({
    ...parts,
    view: (h, { pickerOpen, selection }) => {
      const { translator } = h.reads.instance;
      const { recovery } = h.props;
      return Stack(h, { grow: true }).children(
        switchFailedNotice(h, translator, selection),
        EmptyState(h, {
          fill: true,
          icon: "ArrowsLeftRightIcon",
          title: translator.t("wallet_modal.unsupported_network.title"),
          body: unsupportedNetworkBody(translator, recovery),
          testId: "unsupported-network",
          action:
            recovery._tag === "SwitchChain"
              ? {
                  label: translator.t(
                    "wallet_modal.unsupported_network.switch"
                  ),
                  loading: selection.pendingChainId !== undefined,
                  onPress: NetworkRecoveryMessage.PressedSwitch(),
                }
              : undefined,
        }).children(
          disconnectable(h.props) &&
            DisconnectButton(h, { key: "disconnect", props: { size: "md" } })
        ),
        networkRecoveryPicker(h, recovery, pickerOpen)
      );
    },
  }),
  SelectChainHere.layer
);
