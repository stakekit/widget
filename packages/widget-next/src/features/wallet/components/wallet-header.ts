import { Effect, Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { TrackingService } from "#legacy/services/tracking/tracking-service.ts";
import { TransactionWorkflowService } from "#legacy/services/transaction-workflow/transaction-workflow-service.ts";
import { WalletService } from "#legacy/services/wallet/wallet-service.ts";

import { IconButton, Stack } from "../../../ui/index.ts";
import { LeaveConfirmationDialog } from "../../leave-confirmation/views.ts";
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

const DisconnectButtonMessage = UiSchema.TaggedEnum({
  Pressed: {},
  ChangedLeaveGuarded: { guarded: Schema.Boolean },
  ConfirmedLeave: {},
  CancelledLeave: {},
});

/**
 * The header's button that disconnects the wallet. While a Transaction
 * Flow's Execution is leave-guarded, disconnecting would abandon it, so it
 * asks first (Leave Confirmation).
 */
const DisconnectButtonNoDeps = Html.component({
  name: "DisconnectButton",
  model: Schema.Struct({
    /** A live Execution would be abandoned by disconnecting. */
    guarded: Schema.Boolean,
    asking: Schema.Boolean,
  }),
  message: DisconnectButtonMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({ guarded: false, asking: false }),
  update: {
    Pressed: ($) =>
      $.model.guarded
        ? $.evolve({ asking: true })
        : $.run(DisconnectFromHeader.make()),
    // Once nothing is guarded the question no longer applies.
    ChangedLeaveGuarded: ($, { guarded }) =>
      $.evolve({ guarded, asking: guarded && $.model.asking }),
    ConfirmedLeave: ($) =>
      $.evolve({ asking: false }).run(DisconnectFromHeader.make()),
    CancelledLeave: ($) => $.evolve({ asking: false }),
  },
  subscriptions: () => [
    Subscription.make(
      "leave-guarded",
      Stream.unwrap(
        TransactionWorkflowService.useSync(
          (workflows) => workflows.leaveGuarded
        )
      ).pipe(
        Stream.map((guarded) =>
          DisconnectButtonMessage.ChangedLeaveGuarded({ guarded })
        )
      )
    ),
  ],
  view: (h, { asking }) => {
    const { translator } = h.reads.instance;
    return Stack(h, { direction: "row" }).children(
      IconButton(h, {
        icon: "XIcon",
        label: translator.t("wallet_modal.disconnect"),
        onPress: DisconnectButtonMessage.Pressed(),
      }),
      // A header control cannot tell which Execution it would end.
      LeaveConfirmationDialog(h, {
        translator,
        open: asking,
        resumable: false,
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
