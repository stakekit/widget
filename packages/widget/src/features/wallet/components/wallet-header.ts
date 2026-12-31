import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import { Button, IconButton, Stack } from "../../../ui/index.ts";
import {
  LeaveConfirmationDialog,
  leaveGuardedSubscription,
} from "../../leave-confirmation/views.ts";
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

/** Disconnects the wallet from the header or a page. */
export class DisconnectFromHeader extends Command.Service<DisconnectFromHeader>()(
  "@stakekit/widget/features/wallet/DisconnectFromHeader"
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const wallet = yield* WalletService;
      const tracking = yield* TrackingService;
      return () =>
        tracking
          .trackEvent(trackEventDetail("Widget disconnect clicked"))
          .pipe(Effect.andThen(wallet.logout));
    })
  );
}

const DisconnectButtonMessage = UiSchema.TaggedEnum({
  Pressed: {},
  ChangedLeaveGuarded: { guarded: Schema.Boolean, requestOpen: Schema.Boolean },
  ConfirmedLeave: {},
  CancelledLeave: {},
});

/**
 * A button that disconnects the wallet: the header's icon, or labelled at
 * `size` where a page offers it. While a Transaction
 * Flow's Execution is leave-guarded, disconnecting would abandon it, so it
 * asks first (Leave Confirmation).
 */
const DisconnectButtonNoDeps = Html.component({
  name: "DisconnectButton",
  props: Schema.Struct({
    size: Schema.optional(Schema.Literals(["md", "cta"])),
  }),
  model: Schema.Struct({
    /** A live Execution would be abandoned by disconnecting. */
    guarded: Schema.Boolean,
    /** Its wallet could still send what it was asked for. */
    requestOpen: Schema.Boolean,
    asking: Schema.Boolean,
  }),
  message: DisconnectButtonMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({ guarded: false, requestOpen: false, asking: false }),
  update: {
    Pressed: ($) =>
      $.model.guarded
        ? $.evolve({ asking: true })
        : $.run(DisconnectFromHeader.make()),
    // Once nothing is guarded the question no longer applies.
    ChangedLeaveGuarded: ($, { guarded, requestOpen }) =>
      $.evolve({ guarded, requestOpen, asking: guarded && $.model.asking }),
    ConfirmedLeave: ($) =>
      $.evolve({ asking: false }).run(DisconnectFromHeader.make()),
    CancelledLeave: ($) => $.evolve({ asking: false }),
  },
  subscriptions: () => [
    leaveGuardedSubscription((guard) =>
      DisconnectButtonMessage.ChangedLeaveGuarded(guard)
    ),
  ],
  view: (h, { asking, requestOpen }) => {
    const { translator } = h.reads.instance;
    const { size } = h.props;
    const button = {
      label: translator.t("wallet_modal.disconnect"),
      onPress: DisconnectButtonMessage.Pressed(),
    };
    return Stack(h, { direction: size === "cta" ? "column" : "row" }).children(
      size === undefined
        ? IconButton(h, { ...button, icon: "XIcon" })
        : Button(h, { ...button, size, variant: "secondary" }),
      // The button cannot tell which Execution it would end.
      LeaveConfirmationDialog(h, {
        translator,
        open: asking,
        resumable: false,
        requestOpen,
        onLeave: DisconnectButtonMessage.ConfirmedLeave(),
        onStay: DisconnectButtonMessage.CancelledLeave(),
      })
    );
  },
});

export const DisconnectButton = Component.provide(
  DisconnectButtonNoDeps,
  DisconnectFromHeader.layer
);
