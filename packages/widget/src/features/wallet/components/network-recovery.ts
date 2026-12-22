import { Predicate, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  WalletChainSelection,
  WalletChainSelectionState,
} from "../../../services/wallet/wallet-chain-selection.ts";
import type { WalletNetworkRecovery } from "../../../services/wallet/wallet-choices.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { SelectChainHere, WalletChainPicker } from "./chain-dialog.ts";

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
  props: Schema.Struct({ recovery: RecoverySchema }),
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
