import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Box, HostSlot } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { walletChainState } from "../model/chain-state.ts";
import { ChainModal } from "./chain-dialog.ts";
import { WalletKey } from "./wallet-key.ts";

/**
 * The host's `chain-picker` slot (spec §2, §7), with the built-in network
 * pill as its fallback, for a page that shows it: only for a Host Profile
 * that hides the header's wallet controls, such as Zerion's, which brings
 * its own picker, with a wallet connected on a known chain through a
 * connector that can switch chains.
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
    const { configuration } = h.reads.instance;
    const shown =
      configuration.hostProfile.hidesHeaderWalletControl &&
      walletChainState(h.reads.wallet.connection) !== null;
    return shown
      ? HostSlot(h, {
          name: "chain-picker",
          fallback: [ChainModal(h, { key: "network", props: { size: "sm" } })],
        })
      : Box(h);
  },
});
