import { Predicate, Schema, Stream } from "effect";
import { Component, Subscription, UiSchema, type View } from "effect/ui";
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
import { WalletKey } from "./wallet-key.ts";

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

const recoveryPicker = (
  h: Html.H<typeof NetworkRecoveryMessage.Type>,
  recovery: WalletNetworkRecovery
) =>
  recovery._tag === "SwitchChain" &&
  WalletChainPicker(h, {
    props: { chains: recovery.chains },
    onEmit: { Closed: () => NetworkRecoveryMessage.ClosedPicker() },
  });

/** What a view of a wallet's way back draws. */
type NetworkRecoveryView = Readonly<{
  translator: Translator;
  recovery: WalletNetworkRecovery;
  canDisconnect: boolean;
  /** A switch waits for the wallet. */
  switching: boolean;
  /** The last switch failed. */
  failed: boolean;
  /** Switches to the one network, or opens the picker. */
  onSwitch: typeof NetworkRecoveryMessage.Type;
  /** The picker of several networks while it is open, for the view to place. */
  picker: false | ReturnType<typeof recoveryPicker>;
}>;

/**
 * How a wallet gets back to a network a feature accepts, as `view` draws it:
 * a switch to its one such network, or a picker of several or of one that
 * still needs a Ledger account, which only a picker adds.
 * Leaving it interrupts a switch it started.
 */
export const makeNetworkRecovery = <
  V extends View.Content<typeof NetworkRecoveryMessage.Type, any>,
>(
  view: (
    h: Html.H<typeof NetworkRecoveryMessage.Type>,
    state: NetworkRecoveryView
  ) => V
) =>
  Component.provide(
    Html.component({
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
      reads: { instance: WidgetInstanceKey, wallet: WalletKey },
    }).make({
      init: () => ({ pickerOpen: false, selection: {} }),
      update: {
        PressedSwitch: ($) => {
          const { recovery } = $.props;
          if (recovery._tag !== "SwitchChain") return $.model;
          const [onlyChain] = recovery.chains;
          const { accountRequired } = $.reads.wallet.choices;
          return recovery.chains.length === 1 &&
            onlyChain !== undefined &&
            !accountRequired?.has(onlyChain.id)
            ? $.run(
                SelectChainHere.make({
                  chainId: onlyChain.id,
                  intent: "Recovery",
                })
              )
            : $.evolve({ pickerOpen: true });
        },
        ClosedPicker: ($) => $.evolve({ pickerOpen: false }),
        ChangedSelection: ($, { selection }) => $.evolve({ selection }),
      },
      subscriptions: ({ props }) =>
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
          : [],
      view: (h, { pickerOpen, selection }) => {
        const { recovery, canDisconnect = false } = h.props;
        return view(h, {
          translator: h.reads.instance.translator,
          recovery,
          canDisconnect,
          switching: selection.pendingChainId !== undefined,
          failed: selection.failedChainId !== undefined,
          onSwitch: NetworkRecoveryMessage.PressedSwitch(),
          picker: pickerOpen && recoveryPicker(h, recovery),
        });
      },
    }),
    SelectChainHere.layer
  );

const switchFailedNotice = <M>(h: Html.H<M>, { t }: Translator) =>
  Notice(h, {
    tone: "danger",
    role: "alert",
    title: t("wallet_modal.confirm_error"),
    body: t("wallet_modal.unsupported_network.switch_error"),
  });

/** Without a supported network, only another wallet leads on. */
const disconnectable = ({
  recovery,
  canDisconnect,
}: Pick<NetworkRecoveryView, "recovery" | "canDisconnect">) =>
  recovery._tag === "Unavailable" && canDisconnect;

/**
 * The primary call to action of a wallet on an unsupported network: a
 * button that switches it, or a notice saying how where the wallet cannot
 * be switched from here, with a disconnect where it has no such network.
 */
export const NetworkRecoveryAction = makeNetworkRecovery((h, state) => {
  const { translator, recovery } = state;
  return Stack(h, { gap: 12 }).children(
    recovery._tag !== "SwitchChain" &&
      Notice(h, {
        tone: "warning",
        title: translator.t("wallet_modal.unsupported_network.title"),
        body: unsupportedNetworkBody(translator, recovery),
      }),
    disconnectable(state) &&
      DisconnectButton(h, { key: "disconnect", props: { size: "cta" } }),
    state.failed && switchFailedNotice(h, translator),
    recovery._tag === "SwitchChain" &&
      Button(h, {
        label: translator.t("wallet_modal.unsupported_network.switch"),
        variant: "primary",
        size: "cta",
        loading: state.switching,
        onPress: state.onSwitch,
      }),
    state.picker
  );
});

/** What stands in for a section until its wallet is on another network. */
type RecoveryMessage = Readonly<{
  icon: "ArrowsLeftRightIcon" | "LayersIcon";
  title: string;
  /** What the way back is. */
  body: string | undefined;
  testId: string;
}>;

/** A centered `message` over the way back, as the wallet allows it. */
export const makeNetworkRecoveryState = (
  message: (
    state: Pick<
      NetworkRecoveryView,
      "translator" | "recovery" | "canDisconnect"
    >
  ) => RecoveryMessage
) =>
  makeNetworkRecovery((h, state) => {
    const { translator, recovery } = state;
    return Stack(h, { grow: true }).children(
      state.failed && switchFailedNotice(h, translator),
      EmptyState(h, {
        ...message(state),
        fill: true,
        action:
          recovery._tag === "SwitchChain"
            ? {
                label: translator.t("wallet_modal.unsupported_network.switch"),
                loading: state.switching,
                onPress: state.onSwitch,
              }
            : undefined,
      }).children(
        disconnectable(state) &&
          DisconnectButton(h, { key: "disconnect", props: { size: "md" } })
      ),
      state.picker
    );
  });

/**
 * Stands in for what a section shows once a wallet is on a supported
 * network, such as positions or activity: what happened and the way back.
 */
export const NetworkRecoveryState = makeNetworkRecoveryState(
  ({ translator, recovery }) => ({
    icon: "ArrowsLeftRightIcon",
    title: translator.t("wallet_modal.unsupported_network.title"),
    body: unsupportedNetworkBody(translator, recovery),
    testId: "unsupported-network",
  })
);
