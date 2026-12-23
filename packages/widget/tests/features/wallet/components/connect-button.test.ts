import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";
import { mainnet, polygon } from "viem/chains";

import { BorrowNetworkRecovery } from "../../../../src/features/borrow/borrow-entry/components/network-recovery.ts";
import {
  ConnectActionMessage,
  ConnectButton,
  ConnectWalletState,
  OpenConnectDialog,
} from "../../../../src/features/wallet/components/connect-button.ts";
import { ConnectHostWallet } from "../../../../src/features/wallet/components/connect-host-wallet.ts";
import {
  NetworkRecoveryAction,
  NetworkRecoveryState,
} from "../../../../src/features/wallet/components/network-recovery.ts";
import { DisconnectButton } from "../../../../src/features/wallet/components/wallet-header.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import {
  decliningHostWallet,
  decliningRawWallet,
} from "../../../support/host-wallet.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const pressed = ConnectActionMessage.Pressed();

/** A host that connects through its own External Provider. */
const hostWallet = {
  apiKey: "key",
  externalProviders: {
    type: "generic",
    currentAddress: "",
    provider: decliningHostWallet,
  },
} as const;

/** A host that lets the user choose an account, or not. */
const rawHostWallet = (connect?: () => Promise<void>) =>
  ({
    apiKey: "key",
    externalProviders: {
      type: "raw",
      currentAddress: "",
      provider: { ...decliningRawWallet, ...(connect && { connect }) },
    },
  }) as const;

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

  it.effect("offers nothing to a host that connects through its provider", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ConnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare(hostWallet))
        .shared(WalletKey, walletShare())
        .expect(Locator.tag("button"))
        .toBeAbsent();
    })
  );
});

describe("a Raw External Provider's connect", () => {
  const button = Locator.text("Connect wallet", { exact: true });

  for (const [where, view] of [
    ["the button", ConnectButton],
    ["a section's state", ConnectWalletState],
  ] as const) {
    it.effect(`is asked from ${where}, in place of the wallet picker`, () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(view, { title: "Connect" });
        s.shared(
          WidgetInstanceKey,
          yield* instanceShare(rawHostWallet(async () => {}))
        )
          .shared(WalletKey, walletShare())
          .click(button)
          .expectExact(ConnectHostWallet)
          .resolve(ConnectHostWallet, Component.noop);
      })
    );

    it.effect(`leaves ${where} without a connect action when absent`, () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(view, { title: "Connect" });
        s.shared(WidgetInstanceKey, yield* instanceShare(rawHostWallet()))
          .shared(WalletKey, walletShare())
          .expect(button)
          .toBeAbsent();
      })
    );
  }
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
      s.shared(WidgetInstanceKey, yield* instanceShare(hostWallet))
        .shared(WalletKey, walletShare())
        .expect(Locator.text("Connect wallet", { exact: true }))
        .toBeAbsent();
    })
  );
});

describe("A network switch that failed", () => {
  it.effect.each([
    ["Earn's button", NetworkRecoveryAction],
    ["a section's state", NetworkRecoveryState],
    ["Borrow's form", BorrowNetworkRecovery],
  ] as const)("is announced beside %s", ([, view]) =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(view, {
        recovery: { _tag: "SwitchChain", chains: [mainnet] },
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet({ chain: polygon })))
        .expect(HtmlLocator.role("alert"))
        .toBeAbsent()
        .given({
          pickerOpen: false,
          selection: { failedChainId: mainnet.id },
        })
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/The network was not switched\./);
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
          .shared(WalletKey, walletShare())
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
            .shared(WalletKey, walletShare())
            .expect(childOf(DisconnectButton))
            .toBeAbsent();
        }
      })
    );
  }
});
