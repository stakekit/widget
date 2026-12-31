import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { WalletCommandIdentity } from "../../../services/wallet/wallet-command-identity.ts";
import { WalletModal } from "../../../services/wallet/wallet-modal.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import { Button, EmptyState } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { unsupportedNetworkRecovery } from "../model/network-recovery.ts";
import type { WalletShare } from "../model/wallet-share.ts";
import {
  NetworkRecoveryAction,
  NetworkRecoveryState,
} from "./network-recovery.ts";
import { WalletKey } from "./wallet-key.ts";

/** Opens the wallet picker. */
export class OpenConnectDialog extends Command.Service<OpenConnectDialog>()(
  "@stakekit/widget/features/wallet/OpenConnectDialog"
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const modal = yield* WalletModal;
      const tracking = yield* TrackingService;
      return () =>
        tracking
          .trackEvent(trackEventDetail("Connect wallet clicked"))
          .pipe(Effect.andThen(modal.openConnect));
    })
  );
}

/** Adds an account for the current wallet placeholder. */
export class AddAccount extends Command.Service<AddAccount>()(
  "@stakekit/widget/features/wallet/AddAccount",
  { args: { expected: WalletCommandIdentity }, mode: "concurrent" }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletService,
      (wallet) =>
        ({ expected }) =>
          wallet.addAccount(expected).pipe(Effect.orDie)
    )
  );
}

const ConnectActionMessage = UiSchema.TaggedEnum({ Pressed: {} });

/**
 * What connecting a wallet takes from here: Ledger Live's placeholder
 * account adds an account on its network, anything else opens the picker.
 */
const connectAction = (wallet: WalletShare, { t }: Translator) => {
  const { addAccount } = wallet.choices;
  return addAccount === null
    ? { label: t("init.connect_wallet"), command: OpenConnectDialog.make() }
    : {
        label: t("init.ledger_add_account"),
        command: AddAccount.make({ expected: addAccount }),
      };
};

const connectLayer = Layer.mergeAll(OpenConnectDialog.layer, AddAccount.layer);

/**
 * The primary call to action that connects a wallet, adds a Ledger account
 * or gets a wallet back from a network the Widget does not support.
 */
const ConnectButtonNoDeps = Html.component({
  name: "ConnectButton",
  props: Schema.Struct({
    size: Schema.optional(Schema.Literals(["md", "lg", "cta"])),
  }),
  model: Schema.Null,
  message: ConnectActionMessage,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) =>
    $.run(connectAction($.reads.wallet, $.reads.instance.translator).command),
  view: (h) => {
    const { wallet, instance } = h.reads;
    const recovery = unsupportedNetworkRecovery(
      wallet,
      instance.configuration.initialChain
    );
    if (recovery !== null) {
      return NetworkRecoveryAction(h, {
        props: { recovery, canDisconnect: wallet.choices.canDisconnect },
      });
    }
    return Button(h, {
      label: connectAction(wallet, instance.translator).label,
      variant: "primary",
      size: h.props.size ?? "cta",
      onPress: ConnectActionMessage.Pressed(),
    });
  },
});

export const ConnectButton = Component.provide(
  ConnectButtonNoDeps,
  connectLayer
);

/**
 * Stands in for what a section shows once a wallet is connected, such as
 * positions or activity: a wallet spot, `title`, and the connect action,
 * which a host that connects through its External Provider does not get. A
 * wallet on a network the Widget does not support gets its way back instead.
 */
const ConnectWalletStateNoDeps = Html.component({
  name: "ConnectWalletState",
  props: Schema.Struct({
    title: Schema.String,
    testId: Schema.optional(Schema.String),
  }),
  model: Schema.Null,
  message: ConnectActionMessage,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) =>
    $.run(connectAction($.reads.wallet, $.reads.instance.translator).command),
  view: (h) => {
    const { configuration, translator } = h.reads.instance;
    const recovery = unsupportedNetworkRecovery(
      h.reads.wallet,
      configuration.initialChain
    );
    if (recovery !== null) {
      return NetworkRecoveryState(h, {
        props: {
          recovery,
          canDisconnect: h.reads.wallet.choices.canDisconnect,
        },
      });
    }
    return EmptyState(h, {
      fill: true,
      icon: "WalletIcon",
      title: h.props.title,
      testId: h.props.testId,
      action:
        configuration.externalProviders === undefined
          ? {
              label: connectAction(h.reads.wallet, translator).label,
              onPress: ConnectActionMessage.Pressed(),
            }
          : undefined,
    });
  },
});

export const ConnectWalletState = Component.provide(
  ConnectWalletStateNoDeps,
  connectLayer
);
