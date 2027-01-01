import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { canAskHostToConnect } from "../../../services/config/external-provider-snapshot.ts";
import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { isWalletRejection } from "../../../services/wallet/wallet-cancellation.ts";
import { WalletCommandIdentity } from "../../../services/wallet/wallet-command-identity.ts";
import { WalletModal } from "../../../services/wallet/wallet-modal.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import { Box, Button, EmptyState, Stack } from "../../../ui/index.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { unsupportedNetworkRecovery } from "../model/network-recovery.ts";
import type { WalletShare } from "../model/wallet-share.ts";
import { ConnectHostWallet } from "./connect-host-wallet.ts";
import {
  NetworkRecoveryAction,
  NetworkRecoveryState,
} from "./network-recovery.ts";
import { WalletAlert } from "./wallet-alert.ts";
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

export const ConnectActionMessage = UiSchema.TaggedEnum({
  Pressed: {},
  /** Ledger Live is done: an account was added, or the user declined. */
  AddedAccount: {},
  FailedAddAccount: {},
});

/** Adds an account for the current wallet placeholder. */
export class AddAccount extends Command.Service<AddAccount>()(
  "@stakekit/widget/features/wallet/AddAccount",
  {
    args: { expected: WalletCommandIdentity },
    mode: "concurrent",
    success: ConnectActionMessage,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletService,
      (wallet) =>
        ({ expected }) =>
          wallet.addAccount(expected).pipe(
            Effect.catch((error) =>
              isWalletRejection(error) ? Effect.void : Effect.fail(error)
            ),
            Effect.as(ConnectActionMessage.AddedAccount()),
            Effect.catch((error) =>
              Effect.logWarning("No Ledger account was added").pipe(
                Effect.annotateLogs({ cause: error }),
                Effect.as(ConnectActionMessage.FailedAddAccount())
              )
            )
          )
    )
  );
}

/**
 * What connecting a wallet takes from here: Ledger Live's placeholder account
 * adds an account on its network, a host that owns the wallet is asked, and
 * anything else opens the picker. Null for a host that can't be asked.
 */
const connectAction = (
  wallet: WalletShare,
  {
    configuration: { externalProviders },
    translator: { t },
  }: Pick<WidgetInstanceShare, "configuration" | "translator">
) => {
  if (externalProviders !== undefined) {
    return canAskHostToConnect(externalProviders)
      ? { label: t("init.connect_wallet"), command: ConnectHostWallet.make() }
      : null;
  }
  const { addAccount } = wallet.choices;
  return addAccount === null
    ? { label: t("init.connect_wallet"), command: OpenConnectDialog.make() }
    : {
        label: t("init.ledger_add_account"),
        command: AddAccount.make({ expected: addAccount }),
      };
};

/** What pressing the action came to: a Ledger account it could not add. */
const ConnectActionModel = Schema.Struct({ addFailed: Schema.Boolean });

/** What a message leads to, wherever the action is offered. */
const afterConnectMessage = (
  {
    wallet,
    instance,
  }: {
    readonly wallet: WalletShare;
    readonly instance: Parameters<typeof connectAction>[1];
  },
  { _tag }: typeof ConnectActionMessage.Type
) => {
  const action = _tag === "Pressed" ? connectAction(wallet, instance) : null;
  return {
    model: { addFailed: _tag === "FailedAddAccount" },
    commands: action === null ? [] : [action.command],
  };
};

/** Says that no account was added, while there is still one to add. */
const addAccountAlert = <M>(
  h: Html.H<M>,
  { addFailed }: typeof ConnectActionModel.Type,
  { choices }: WalletShare,
  { t }: Translator
) =>
  addFailed &&
  choices.addAccount !== null &&
  WalletAlert(h, t("wallet_modal.add_account_error"));

const connectLayer = Layer.mergeAll(
  OpenConnectDialog.layer,
  ConnectHostWallet.layer,
  AddAccount.layer
);

/**
 * The primary call to action that connects a wallet, adds a Ledger account
 * or gets a wallet back from a network the Widget does not support. A host
 * that connects through its External Provider gets only the last, unless it
 * can be asked to connect (`canAskHostToConnect`).
 */
const ConnectButtonNoDeps = Html.component({
  name: "ConnectButton",
  props: Schema.Struct({
    size: Schema.optional(Schema.Literals(["md", "lg", "cta"])),
  }),
  model: ConnectActionModel,
  message: ConnectActionMessage,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => ({ addFailed: false }),
  update: ($, message) => {
    const { model, commands } = afterConnectMessage($.reads, message);
    return $.set(model).run(...commands);
  },
  view: (h, model) => {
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
    const action = connectAction(wallet, instance);
    if (action === null) return Box(h);
    return Stack(h, { gap: 12 }).children(
      addAccountAlert(h, model, wallet, instance.translator),
      Button(h, {
        label: action.label,
        variant: "primary",
        size: h.props.size ?? "cta",
        onPress: ConnectActionMessage.Pressed(),
      })
    );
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
  model: ConnectActionModel,
  message: ConnectActionMessage,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => ({ addFailed: false }),
  update: ($, message) => {
    const { model, commands } = afterConnectMessage($.reads, message);
    return $.set(model).run(...commands);
  },
  view: (h, model) => {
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
    const action = connectAction(h.reads.wallet, h.reads.instance);
    return Stack(h, { grow: true }).children(
      addAccountAlert(h, model, h.reads.wallet, translator),
      EmptyState(h, {
        fill: true,
        icon: "WalletIcon",
        title: h.props.title,
        testId: h.props.testId,
        action:
          action === null
            ? undefined
            : {
                label: action.label,
                onPress: ConnectActionMessage.Pressed(),
              },
      })
    );
  },
});

export const ConnectWalletState = Component.provide(
  ConnectWalletStateNoDeps,
  connectLayer
);
