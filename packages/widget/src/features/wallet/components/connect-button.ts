import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  WalletCommandIdentity,
  walletCommandIdentity,
} from "../../../services/wallet/wallet-command-identity.ts";
import type { Chain } from "../../../services/wallet/wallet-descriptors.ts";
import { WalletModal } from "../../../services/wallet/wallet-modal.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { Button, EmptyState } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import type { WalletShare } from "../model/wallet-share.ts";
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

/**
 * Adds a Ledger Live account on `chain` for the wallet `expected` names. The
 * wallet service serializes Ledger requests; a repeated press waits for the
 * first and is rejected as stale once that request switched the account.
 */
export class AddLedgerAccount extends Command.Service<AddLedgerAccount>()(
  "@stakekit/widget/features/wallet/AddLedgerAccount",
  {
    args: {
      chain: opaque(
        "Chain",
        (value: unknown): value is Chain =>
          typeof value === "object" && value !== null && "id" in value
      ),
      expected: WalletCommandIdentity,
    },
    mode: "concurrent",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const wallet = yield* WalletService;
      const tracking = yield* TrackingService;
      return ({ chain, expected }) =>
        tracking
          .trackEvent(trackEventDetail("Add ledger account clicked"))
          .pipe(
            Effect.andThen(
              wallet.addLedgerAccount({ expected, targetChain: chain })
            ),
            Effect.orDie
          );
    })
  );
}

const ConnectActionMessage = UiSchema.TaggedEnum({ Pressed: {} });

/**
 * What connecting a wallet takes from here: Ledger Live's placeholder
 * account adds an account on its network, anything else opens the picker.
 */
const connectAction = (wallet: WalletShare, { t }: Translator) => {
  const { connection } = wallet;
  const ledgerChain =
    connection.isLedgerLiveAccountPlaceholder && connection.chain !== null
      ? connection.chain
      : null;
  return {
    label: t(
      connection.isLedgerLiveAccountPlaceholder
        ? "init.ledger_add_account"
        : "init.connect_wallet"
    ),
    command:
      ledgerChain === null
        ? OpenConnectDialog.make()
        : AddLedgerAccount.make({
            chain: ledgerChain,
            expected: walletCommandIdentity(connection),
          }),
  };
};

const connectLayer = Layer.mergeAll(
  OpenConnectDialog.layer,
  AddLedgerAccount.layer
);

/** The primary call to action that connects a wallet or adds a Ledger account. */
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
  view: (h) =>
    Button(h, {
      label: connectAction(h.reads.wallet, h.reads.instance.translator).label,
      variant: "primary",
      size: h.props.size ?? "cta",
      onPress: ConnectActionMessage.Pressed(),
    }),
});

export const ConnectButton = Component.provide(
  ConnectButtonNoDeps,
  connectLayer
);

/**
 * Stands in for what a section shows once a wallet is connected, such as
 * positions or activity: a wallet spot, `title`, and the connect action,
 * which a host that connects through its External Provider does not get.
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
