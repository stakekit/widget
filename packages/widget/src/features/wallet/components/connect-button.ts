import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { canAskHostToConnect } from "../../../services/config/external-provider-snapshot.ts";
import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import { WalletModal } from "../../../services/wallet/wallet-modal.ts";
import { Box, Button, EmptyState } from "../../../ui/index.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { unsupportedNetworkRecovery } from "../model/network-recovery.ts";
import { ConnectHostWallet } from "./connect-host-wallet.ts";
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

export const ConnectActionMessage = UiSchema.TaggedEnum({ Pressed: {} });

/**
 * What connects a wallet from here: a host that owns the wallet is asked, and
 * anything else opens the picker. Null for a host that can't be asked.
 */
const connectCommand = ({
  configuration: { externalProviders },
}: Pick<WidgetInstanceShare, "configuration">) => {
  if (externalProviders === undefined) return OpenConnectDialog.make();
  return canAskHostToConnect(externalProviders)
    ? ConnectHostWallet.make()
    : null;
};

const connectLayer = Layer.mergeAll(
  OpenConnectDialog.layer,
  ConnectHostWallet.layer
);

/**
 * The primary call to action that connects a wallet or gets one back from a
 * network the Widget does not support. A host that connects through its
 * External Provider gets only the last, unless it can be asked to connect
 * (`canAskHostToConnect`).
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
  update: {
    Pressed: ($) => {
      const command = connectCommand($.reads.instance);
      return command === null ? $.model : $.run(command);
    },
  },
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
    if (connectCommand(instance) === null) return Box(h);
    return Button(h, {
      label: instance.translator.t("init.connect_wallet"),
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
 * which a host that connects through its External Provider gets only where it
 * can be asked to. A wallet on a network the Widget does not support gets its
 * way back instead.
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
  update: {
    Pressed: ($) => {
      const command = connectCommand($.reads.instance);
      return command === null ? $.model : $.run(command);
    },
  },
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
        connectCommand(h.reads.instance) === null
          ? undefined
          : {
              label: translator.t("init.connect_wallet"),
              onPress: ConnectActionMessage.Pressed(),
            },
    });
  },
});

export const ConnectWalletState = Component.provide(
  ConnectWalletStateNoDeps,
  connectLayer
);
