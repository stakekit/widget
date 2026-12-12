import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import {
  AddLedgerAccount,
  ConnectButton,
  ConnectWalletState,
  OpenConnectDialog,
} from "../../../../src/features/wallet/components/connect-button.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { walletCommandIdentity } from "../../../../src/services/wallet/wallet-command-identity.ts";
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
          AddLedgerAccount.make({
            chain: ledgerPlaceholder.chain,
            expected: walletCommandIdentity(ledgerPlaceholder),
          })
        )
        .resolve(AddLedgerAccount, Component.noop);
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
