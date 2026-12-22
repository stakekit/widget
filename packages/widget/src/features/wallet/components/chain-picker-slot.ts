import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Box, HostSlot } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { headerWalletControls, showsChainPickerSlot } from "../model/header.ts";
import { ChainModal } from "./chain-dialog.ts";
import { WalletKey } from "./wallet-key.ts";

/**
 * The host's `chain-picker` slot (spec §2, §7), with the built-in network
 * pill as its fallback, while `showsChainPickerSlot`. Where the header has
 * that pill, a second one would open a second network dialog with it.
 */
export const ChainPickerSlot = Html.component({
  name: "ChainPickerSlot",
  model: Schema.Null,
  message: Schema.Never,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { wallet, instance } = h.reads;
    const { configuration } = instance;
    if (!showsChainPickerSlot(wallet, configuration)) return Box(h);
    const header = headerWalletControls({
      placement: configuration.layout === "Dashboard" ? "tabs" : "row",
      wallet,
      configuration,
    });
    return HostSlot(h, {
      name: "chain-picker",
      fallback: [
        !header.network &&
          ChainModal(h, { key: "network", props: { size: "sm" } }),
      ],
    });
  },
});
