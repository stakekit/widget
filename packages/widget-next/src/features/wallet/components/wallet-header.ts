import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { TrackingService } from "#legacy/services/tracking/tracking-service.ts";
import { WalletService } from "#legacy/services/wallet/wallet-service.ts";

import { IconButton, Stack } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import type { HeaderWalletControls } from "../model/header.ts";
import { AccountModal } from "./account-dialog.ts";
import { ChainModal } from "./chain-dialog.ts";

/**
 * The header's network and account pills, which open their dialogs, as
 * `controls` says (`headerWalletControls`). `size` sizes them to the
 * header's row: `sm` in a row of its own, `tabs` beside the tabs.
 */
export const WalletHeader = <M>(
  h: Html.H<M>,
  {
    controls,
    size,
  }: Readonly<{ controls: HeaderWalletControls; size: "sm" | "tabs" }>
) =>
  Stack(h, { direction: "row", align: "center", gap: 8 }).children(
    controls.network && ChainModal(h, { key: "network", props: { size } }),
    controls.account && AccountModal(h, { key: "account", props: { size } })
  );

/** Disconnects the wallet from the header. */
export class DisconnectFromHeader extends Command.Service<DisconnectFromHeader>()(
  "@stakekit/widget-next/features/wallet/DisconnectFromHeader"
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const wallet = yield* WalletService;
      const tracking = yield* TrackingService;
      return () =>
        tracking
          .trackEvent("widgetDisconnectClicked")
          .pipe(Effect.andThen(wallet.logout), Effect.orDie);
    })
  );
}

const DisconnectButtonMessage = UiSchema.TaggedEnum({ Pressed: {} });

/** The header's button that disconnects the wallet. */
const DisconnectButtonNoDeps = Html.component({
  name: "DisconnectButton",
  model: Schema.Null,
  message: DisconnectButtonMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) => $.run(DisconnectFromHeader.make()),
  view: (h) =>
    IconButton(h, {
      icon: "XIcon",
      label: h.reads.instance.translator.t("wallet_modal.disconnect"),
      onPress: DisconnectButtonMessage.Pressed(),
    }),
});

export const DisconnectButton = Component.provide(
  DisconnectButtonNoDeps,
  DisconnectFromHeader.layer
);
