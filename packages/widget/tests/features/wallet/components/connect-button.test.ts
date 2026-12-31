import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";
import { mainnet } from "viem/chains";

import {
  AddAccount,
  ConnectButton,
  ConnectWalletState,
  OpenConnectDialog,
} from "../../../../src/features/wallet/components/connect-button.ts";
import {
  NetworkRecoveryAction,
  NetworkRecoveryState,
} from "../../../../src/features/wallet/components/network-recovery.ts";
import { DisconnectButton } from "../../../../src/features/wallet/components/wallet-header.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { walletCommandIdentity } from "../../../../src/services/wallet/wallet-command-identity.ts";
import { childOf } from "../../../support/child-locator.ts";
import { decliningHostWallet } from "../../../support/host-wallet.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const pressed = { _tag: "Pressed" } as const;

const ledgerPlaceholder = {
  ...connectedWallet(),
  isLedgerLive: true,
  isLedgerLiveAccountPlaceholder: true,
};

describe("ConnectButton", () => {
  it.effect("opens the wallet picker", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ConnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare())
        .send(pressed)
        .expectExact(OpenConnectDialog)
        .resolve(OpenConnectDialog, Component.noop);
    })
  );

  it.effect("adds a Ledger Live account on its placeholder's network", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ConnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(ledgerPlaceholder))
        .expect(Locator.tag("button"))
        .toHaveText("Add account")
        .click(Locator.tag("button"))
        .expectExact(
          AddAccount.make({
            expected: walletCommandIdentity(ledgerPlaceholder),
          })
        )
        .resolve(AddAccount, Component.noop);
    })
  );
});

describe("ConnectWalletState", () => {
  it.effect("offers to connect a wallet", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ConnectWalletState, {
        title: "Connect to see your positions",
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare())
        .click(Locator.text("Connect wallet", { exact: true }))
        .expectExact(OpenConnectDialog)
        .resolve(OpenConnectDialog, Component.noop);
    })
  );

  it.effect("offers nothing to a host that connects through its provider", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ConnectWalletState, {
        title: "Connect to see your positions",
      });
      s.shared(
        WidgetInstanceKey,
        yield* instanceShare({
          apiKey: "key",
          externalProviders: {
            type: "generic",
            currentAddress: "0x0000000000000000000000000000000000000001",
            provider: decliningHostWallet,
          },
        })
      )
        .shared(WalletKey, walletShare())
        .expect(Locator.text("Connect wallet", { exact: true }))
        .toBeAbsent();
    })
  );
});

describe("A wallet that offers no supported network", () => {
  const states = [
    ["Earn's button", NetworkRecoveryAction],
    ["a section's state", NetworkRecoveryState],
  ] as const;

  for (const [where, view] of states) {
    it.effect(`can be disconnected from ${where} when the user may`, () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(view, {
          recovery: { _tag: "Unavailable" },
          canDisconnect: true,
        });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .expect(childOf(DisconnectButton))
          .toExist();
      })
    );

    it.effect(`has no disconnect in ${where} where none applies`, () =>
      Effect.gen(function* () {
        const share = yield* instanceShare();
        for (const props of [
          { recovery: { _tag: "Unavailable" }, canDisconnect: false },
          {
            recovery: { _tag: "SwitchManually", chains: [mainnet] },
            canDisconnect: true,
          },
        ] as const) {
          const s = yield* HtmlScene.make(view, props);
          s.shared(WidgetInstanceKey, share)
            .expect(childOf(DisconnectButton))
            .toBeAbsent();
        }
      })
    );
  }
});
