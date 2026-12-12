import { Schema, Stream, Predicate } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { WalletChainSelection } from "../../../../services/wallet/wallet-chain-selection.ts";
import { opaque } from "../../../../shared/effect/held-schema.ts";
import { Notice, Stack } from "../../../../ui/index.ts";
import {
  ConnectButton,
  SelectChainHere,
  WalletChainPicker,
} from "../../../wallet/views.ts";
import { WidgetInstanceKey } from "../../../widget-instance/index.ts";
import { PageCtaButton } from "../../../widget-shell/views.ts";
import type { BorrowNetworkRecovery as Recovery } from "../../wallet/index.ts";

/** The Connect button docked at the page's foot, like its other actions. */
export const borrowConnectCta = <M>(h: Html.H<M>) =>
  Stack(h, { grow: true, justify: "end" }).children(
    ConnectButton(h, { props: {} })
  );

const RecoverySchema = opaque(
  "BorrowNetworkRecovery",
  (value: unknown): value is Recovery =>
    Predicate.isObjectOrArray(value) && "_tag" in value
);

const ChainSelection = Schema.Struct({
  pendingChainId: Schema.optional(Schema.Number),
  failedChainId: Schema.optional(Schema.Number),
});

export const BorrowNetworkRecoveryMessage = UiSchema.TaggedEnum({
  PressedSwitch: {},
  ClosedPicker: {},
  ChangedSelection: { selection: ChainSelection },
});

/**
 * How a wallet outside Borrow's networks gets back to one: a switch to its
 * one Borrow chain, a picker of several, a manual switch, a new connection,
 * or nothing. Leaving it interrupts a switch it started.
 */
export const BorrowNetworkRecoveryNoDeps = Html.component({
  name: "BorrowNetworkRecovery",
  props: Schema.Struct({ recovery: RecoverySchema }),
  model: Schema.Struct({
    pickerOpen: Schema.Boolean,
    selection: ChainSelection,
  }),
  message: BorrowNetworkRecoveryMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({ pickerOpen: false, selection: {} }),
  update: {
    PressedSwitch: ($) => {
      const { recovery } = $.props;
      if (recovery._tag !== "SwitchChain") return $.model;
      const [onlyChain] = recovery.chains;
      return recovery.chains.length === 1 && onlyChain !== undefined
        ? $.run(
            SelectChainHere.make({ chain: onlyChain, addLedgerAccount: false })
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
                BorrowNetworkRecoveryMessage.ChangedSelection({
                  selection,
                })
              )
            )
          ),
        ]
      : [],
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
              onPress: BorrowNetworkRecoveryMessage.PressedSwitch(),
            },
          }),
          model.pickerOpen &&
            WalletChainPicker(h, {
              props: { chains: recovery.chains },
              onEmit: {
                Closed: () => BorrowNetworkRecoveryMessage.ClosedPicker(),
              },
            })
        );
    }
  },
});

export const BorrowNetworkRecovery = Component.provide(
  BorrowNetworkRecoveryNoDeps,
  SelectChainHere.layer
);
