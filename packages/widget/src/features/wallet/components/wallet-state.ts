import { Schema, Stream, Predicate } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";

import { walletChoices } from "../../../services/wallet/wallet-choices.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import {
  disconnectedLedgerConnectorState,
  disconnectedNormalizedWalletState,
  type WalletState as WalletServiceState,
} from "../../../services/wallet/wallet-state.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { WalletKey, WalletShareSchema } from "./wallet-key.ts";

const WalletServiceStateSchema = opaque(
  "WalletServiceState",
  (value: unknown): value is WalletServiceState =>
    Predicate.isObjectOrArray(value) &&
    "connection" in value &&
    "ledger" in value
);

export const WalletStateMessage = UiSchema.TaggedEnum({
  ChangedWallet: { state: WalletServiceStateSchema },
  ChangedExternalProviderChains: { enabled: Schema.Boolean },
  ReadEnabledNetworks: { none: Schema.Boolean },
  StartedWithoutWallet: {},
});

/**
 * The wallet scope's owner (spec §4): one subscription each to the wallet's
 * state and to whether the host's External Provider is on an enabled chain,
 * shared with every component below (`WalletKey`). The wallet services stay
 * the authority; components change the wallet through their Commands. Until
 * the wallets start, and when they fail to, it shares a disconnected wallet.
 */
export const WalletState = Component.define({
  name: "Wallet",
  model: WalletShareSchema,
  message: WalletStateMessage,
  shares: {
    key: WalletKey,
    value: ({ model }) => model,
    schema: WalletShareSchema,
  },
}).make({
  init: () => ({
    ready: false,
    unavailable: false,
    connection: disconnectedNormalizedWalletState,
    choices: walletChoices({
      connection: disconnectedNormalizedWalletState,
      ledger: disconnectedLedgerConnectorState,
    }),
    noEnabledNetworks: false,
    externalProviderChainsEnabled: true,
  }),
  update: {
    ChangedWallet: ($, { state }) =>
      $.evolve({
        ready: true,
        unavailable: false,
        connection: state.connection,
        choices: walletChoices(state),
      }),
    ChangedExternalProviderChains: ($, { enabled }) =>
      $.evolve({ externalProviderChainsEnabled: enabled }),
    StartedWithoutWallet: ($) => $.evolve({ unavailable: !$.model.ready }),
    ReadEnabledNetworks: ($, { none }) => $.evolve({ noEnabledNetworks: none }),
  },
  subscriptions: () => [
    Subscription.make(
      "wallet",
      Stream.unwrap(WalletService.useSync((wallet) => wallet.states)).pipe(
        // A broken Wallet Runtime invariant is a widget failure, as today.
        Stream.orDie,
        Stream.map((state) => WalletStateMessage.ChangedWallet({ state }))
      )
    ),
    Subscription.make(
      "external-provider-chains",
      Stream.unwrap(
        WalletService.useSync((wallet) => wallet.externalProviderChainsEnabled)
      ).pipe(
        Stream.map((enabled) =>
          WalletStateMessage.ChangedExternalProviderChains({ enabled })
        )
      )
    ),
    // Without a network either the API refused the region, and no wallet state
    // follows, or the project enables none, and one does.
    Subscription.make(
      "without-wallet",
      Stream.unwrap(
        WalletService.useSync((wallet) =>
          wallet.enabledNetworks.size === 0
            ? Stream.make(WalletStateMessage.StartedWithoutWallet())
            : Stream.empty
        )
      )
    ),
    // Read once the wallets have started: a Widget without a wallet (its
    // region refused) has no enabled networks to judge.
    Subscription.make(
      "enabled-networks",
      Stream.unwrap(
        WalletService.useSync((wallet) =>
          wallet.states.pipe(
            Stream.take(1),
            Stream.as(
              WalletStateMessage.ReadEnabledNetworks({
                none: wallet.enabledNetworks.size === 0,
              })
            )
          )
        )
      ).pipe(Stream.orDie)
    ),
  ],
});
