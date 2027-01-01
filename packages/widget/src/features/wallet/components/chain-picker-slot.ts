import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Box, HostSlot } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { showsChainPickerSlot } from "../model/header.ts";
import { ChainModal } from "./chain-dialog.ts";
import { WalletKey } from "./wallet-key.ts";

/**
 * The host's `chain-picker` slot (spec §2, §7), with the built-in network
 * pill as its fallback, while `showsChainPickerSlot`.
 */
export const ChainPickerSlot = Html.component({
  name: "ChainPickerSlot",
  props: Schema.Struct({
    /**
     * The header above has the network pill: a second one would open a second
     * network dialog with it, so the slot has no fallback.
     */
    networkInHeader: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { wallet, instance } = h.reads;
    if (!showsChainPickerSlot(wallet, instance.configuration)) return Box(h);
    return HostSlot(h, {
      name: "chain-picker",
      fallback: [
        !h.props.networkInHeader &&
          ChainModal(h, { key: "network", props: { size: "sm" } }),
      ],
    });
  },
});
