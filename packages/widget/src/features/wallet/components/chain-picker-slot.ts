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
  model: Schema.Null,
  message: Schema.Never,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    showsChainPickerSlot(h.reads.wallet, h.reads.instance.configuration)
      ? HostSlot(h, {
          name: "chain-picker",
          fallback: [ChainModal(h, { key: "network", props: { size: "sm" } })],
        })
      : Box(h),
});
