import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import {
  CloseConnectDialog,
  ConnectDialog,
  ConnectDialogMessage,
  ConnectWallet,
  ReopenConnectDialog,
} from "../../../../src/features/wallet/components/connect-dialog.ts";
import type {
  ConnectPickerEcosystem,
  ConnectPickerState,
} from "../../../../src/features/wallet/model/connect-picker.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { evmChainGroup } from "../../../../src/services/wallet/evm-chain-group.ts";
import { Modal } from "../../../../src/ui/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { mockConnector } from "../../../support/wallet.ts";

const solana = { id: "solana", title: "Solana", iconUrl: "solana.svg" };

const ecosystem = (
  chainGroup: ConnectPickerEcosystem["chainGroup"],
  action: ConnectPickerEcosystem["groups"][number]["wallets"][number]["action"]
): ConnectPickerEcosystem => ({
  chainGroup,
  groups: [
    {
      id: "catalogue:Wallets",
      label: { _tag: "Catalogue", name: "Wallets" },
      wallets: [
        {
          action,
          connector: mockConnector,
          iconUrl: undefined,
          id: `${chainGroup.id}-wallet`,
          title: `${chainGroup.title} Wallet`,
        },
      ],
    },
  ],
});

/** An open picker with an EVM wallet to connect and a Solana one to install. */
const picker: ConnectPickerState<ConnectPickerEcosystem> = {
  open: true,
  rows: [
    ecosystem(evmChainGroup, { _tag: "Connect" }),
    ecosystem(solana, { _tag: "Install", url: "https://example.test" }),
  ],
};

const opened = (s: { send: (message: ConnectDialogMessage) => unknown }) => {
  s.send(ConnectDialogMessage.ChangedOpen({ open: true }));
  s.send(ConnectDialogMessage.ChangedPicker({ picker }));
};

type ConnectDialogMessage = typeof ConnectDialogMessage.Type;

describe("ConnectDialog", () => {
  it.effect(
    "starts each open on every ecosystem, keeping the filter as it closes",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(ConnectDialog, {});
        s.shared(WidgetInstanceKey, yield* instanceShare());
        opened(s);

        s.send(
          ConnectDialogMessage.ChangedEcosystems({ ids: ["all", "solana"] })
        );
        assert.strictEqual(s.model.ecosystemId, "solana");

        s.send(ConnectDialogMessage.ChangedOpen({ open: false }));
        assert.strictEqual(s.model.ecosystemId, "solana");

        s.send(ConnectDialogMessage.ChangedOpen({ open: true }));
        assert.isNull(s.model.ecosystemId);
      })
  );

  it.effect("goes back to every ecosystem from its chip", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ConnectDialog, {});
      s.shared(WidgetInstanceKey, yield* instanceShare());
      opened(s);

      s.send(
        ConnectDialogMessage.ChangedEcosystems({ ids: ["all", "solana"] })
      ).send(
        ConnectDialogMessage.ChangedEcosystems({ ids: ["solana", "all"] })
      );

      assert.isNull(s.model.ecosystemId);
    })
  );

  it.effect("connects a wallet on the host's initial chain", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ConnectDialog, {});
      s.shared(
        WidgetInstanceKey,
        yield* instanceShare({ apiKey: "key", initialChain: 10 })
      );
      opened(s);

      s.send(ConnectDialogMessage.PressedWallet({ id: "evm-wallet" }))
        .expectExact(
          ConnectWallet.make({ connector: mockConnector, initialChain: 10 })
        )
        .resolve(ConnectWallet, Component.noop);
    })
  );

  it.effect("connects nothing from a wallet to install", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ConnectDialog, {});
      s.shared(WidgetInstanceKey, yield* instanceShare());
      opened(s);

      s.send(
        ConnectDialogMessage.PressedWallet({ id: "solana-wallet" })
      ).expectNone();
    })
  );

  it.effect("asks the wallet modal service to close", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ConnectDialog, {});
      s.shared(WidgetInstanceKey, yield* instanceShare());

      s.send(ConnectDialogMessage.RequestedClose())
        .expectExact(CloseConnectDialog)
        .resolve(CloseConnectDialog, Component.noop);
    })
  );

  it.effect("opens anew to go back from a pairing link", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ConnectDialog, {});
      s.shared(WidgetInstanceKey, yield* instanceShare());
      opened(s);
      s.send(ConnectDialogMessage.ChangedPairingLink({ link: "wc:pairing@2" }));

      s.send(ConnectDialogMessage.PressedBack())
        .expectExact(ReopenConnectDialog)
        .resolve(ReopenConnectDialog, Component.noop);
    })
  );

  it.effect("opens on the wallets after a pairing started elsewhere", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ConnectDialog, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send(ConnectDialogMessage.ChangedPairingLink({ link: "wc:switch@2" }))
        .send(ConnectDialogMessage.ChangedPairingLink({ link: null }));
      // It animates away with the link it showed.
      assert.isFalse(s.model.pairing);
      assert.strictEqual(s.model.pairingLink, "wc:switch@2");

      opened(s);
      assert.isNull(s.model.pairingLink);
    })
  );
});

describe("ConnectDialog view", () => {
  it.effect(
    "offers ecosystem chips, each wallet's action and a failed attempt",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(ConnectDialog, {});
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .given({
            open: true,
            ecosystemId: null,
            picker,
            attempt: "Failed",
            pairing: false,
            pairingLink: null,
          })
          .expect(Locator.text("All", { exact: true }))
          .toExist()
          .expect(Locator.testId("connect-wallet-evm-wallet"))
          .toExist()
          .expect(Locator.text("Install", { exact: true }))
          .toExist()
          .expect(Locator.attr("role", "alert"))
          .toHaveText(/connect/i);
      })
  );

  it.effect("says when the chosen wallet is on a test network", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ConnectDialog, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .given({
          open: true,
          ecosystemId: null,
          picker,
          attempt: "TestnetWallet",
          pairing: false,
          pairingLink: null,
        })
        .expect(Locator.attr("role", "alert"))
        .toHaveText(/test network/);
    })
  );

  it.effect("shows a pairing link to copy in place of the wallets", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ConnectDialog, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .given({
          open: true,
          ecosystemId: null,
          picker,
          attempt: "Pending",
          pairing: true,
          pairingLink: "wc:pairing@2",
        })
        .expect(Locator.testId("wallet-connect-pairing-link"))
        .toHaveText("wc:pairing@2")
        .expect(Locator.attr("role", "status"))
        .toHaveText(/paste it in your wallet/)
        .expect(Locator.testId("connect-wallet-evm-wallet"))
        .toBeAbsent();
    })
  );

  it.effect(
    "shows the pairing link of a network switch, with no wallets to go back to",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(ConnectDialog, {});
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .given({
            open: false,
            ecosystemId: null,
            picker: { open: false, rows: [] },
            attempt: "Idle",
            pairing: true,
            pairingLink: "wc:switch@2",
          })
          .expect(Locator.testId("wallet-connect-pairing-link"))
          .toHaveText("wc:switch@2");
        const dialog = s.get(childOf(Modal)) as unknown as {
          readonly props: { readonly open: boolean; readonly back?: unknown };
        };
        assert.isTrue(dialog.props.open);
        assert.isUndefined(dialog.props.back);
      })
  );
});
