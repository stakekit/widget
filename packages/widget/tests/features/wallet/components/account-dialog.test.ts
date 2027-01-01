import { assert, describe, it } from "@effect/vitest";
import type { Account } from "@ledgerhq/wallet-api-client";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import {
  AccountModal,
  AccountModalMessage,
  CopyAddress,
  SwitchAccount,
  TrackAccountDialog,
} from "../../../../src/features/wallet/components/account-dialog.ts";
import { DisconnectWallet } from "../../../../src/features/wallet/components/chain-dialog.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { walletCommandIdentity } from "../../../../src/services/wallet/wallet-command-identity.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const first = connectedWallet();
const second = connectedWallet({
  address: "0x2222222222222222222222222222222222222222",
});

const copied = Locator.text("Copied!", { exact: true });

/** The dialog open, with nothing copied, held or guarded. */
const opened = {
  open: true,
  copy: null,
  copies: 0,
  guarded: false,
  requestOpen: false,
  held: null,
  switchFailed: false,
} as const;

/** The gas token balance the API reads for a wallet on Ethereum. */
const gasBalance = (amount: string) => [
  {
    token: yieldApiYieldFixture().token,
    amount: exactDecimal(amount),
    availableYields: [],
  },
];

describe("AccountModal", () => {
  it.effect("opens from its pill and reports it, and closes", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .send(AccountModalMessage.PressedTrigger())
        .expectExact(TrackAccountDialog)
        .resolve(TrackAccountDialog, Component.noop)
        // The open dialog reads the gas token balance.
        .loaded("balances", []);
      assert.isTrue(s.model.open);

      s.send(AccountModalMessage.RequestedClose());
      assert.isFalse(s.model.open);
    })
  );

  it.effect(
    "shows copied feedback for the copied wallet until it expires",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(AccountModal, { size: "sm" });
        const owner = walletCommandIdentity(first);
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, walletShare(first))
          .given(opened)
          .loaded("balances", [])
          .click(Locator.testId("wallet-account-copy"))
          .resolve(CopyAddress, AccountModalMessage.CopiedAddress({ owner }))
          .expect(copied)
          .toExist()
          .subscription("copied:1", AccountModalMessage.ExpiredCopy({ id: 1 }))
          .expect(copied)
          .toBeAbsent();
      })
  );

  it.effect("restarts the expiry on another copy", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      const owner = walletCommandIdentity(first);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .send(AccountModalMessage.CopiedAddress({ owner }))
        .send(AccountModalMessage.CopiedAddress({ owner }))
        .send(AccountModalMessage.ExpiredCopy({ id: 1 }));

      assert.strictEqual(s.model.copy?.id, 2);
    })
  );

  it.effect("shows no copied feedback once the wallet changed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(second))
        .given({
          ...opened,
          copy: { id: 1, owner: walletCommandIdentity(first) },
          copies: 1,
        })
        .loaded("balances", [])
        .expect(copied)
        .toBeAbsent();
    })
  );

  it.effect("never shows the last account's balance as the new one's", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .given(opened)
        .loaded("balances", gasBalance("1.5"))
        .expect(Locator.text("1.5 ETH"))
        .toExist()
        // Another account connects while its own balance still loads.
        .shared(WalletKey, walletShare(second))
        .expect(Locator.text("1.5 ETH"))
        .toBeAbsent()
        .loaded("balances", gasBalance("2"))
        .expect(Locator.text("2 ETH"))
        .toExist();
    })
  );

  it.effect("keeps its feedback when nothing was copied", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .send(AccountModalMessage.PressedCopy())
        .resolve(CopyAddress, AccountModalMessage.FailedCopy());

      assert.isNull(s.model.copy);
    })
  );

  it.effect("disconnects and closes", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .given(opened)
        .loaded("balances", [])
        .send(AccountModalMessage.PressedDisconnect())
        .expectExact(DisconnectWallet)
        .resolve(DisconnectWallet, Component.noop);

      assert.isFalse(s.model.open);
    })
  );

  it.effect(
    "asks before a disconnect ends a guarded Execution, and stays in the dialog",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(AccountModal, { size: "sm" });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, walletShare(first))
          .send(AccountModalMessage.PressedTrigger())
          .resolve(TrackAccountDialog, Component.noop)
          .loaded("balances", [])
          .send(
            AccountModalMessage.ChangedLeaveGuarded({
              guarded: true,
              requestOpen: false,
            })
          )
          .send(AccountModalMessage.PressedDisconnect())
          .expectNone();
        assert.deepStrictEqual(s.model.held, { _tag: "Disconnect" });

        s.send(AccountModalMessage.CancelledLeave()).expectNone();
        assert.isNull(s.model.held);
        assert.isTrue(s.model.open);

        s.send(AccountModalMessage.PressedDisconnect())
          .send(AccountModalMessage.ConfirmedLeave())
          .expectExact(DisconnectWallet)
          .resolve(DisconnectWallet, Component.noop);
        assert.isNull(s.model.held);
        assert.isFalse(s.model.open);
      })
  );

  it.effect("drops its question once nothing is guarded any more", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .send(
          AccountModalMessage.ChangedLeaveGuarded({
            guarded: true,
            requestOpen: false,
          })
        )
        .send(AccountModalMessage.PressedDisconnect())
        .send(
          AccountModalMessage.ChangedLeaveGuarded({
            guarded: false,
            requestOpen: false,
          })
        );
      assert.isNull(s.model.held);

      s.send(AccountModalMessage.PressedDisconnect())
        .expectExact(DisconnectWallet)
        .resolve(DisconnectWallet, Component.noop);
    })
  );

  it.effect("stays open and says so when the account cannot be switched", () =>
    Effect.gen(function* () {
      const other = "0x3333333333333333333333333333333333333333";
      const ledger = {
        ...first,
        ledgerAccounts: [{ address: other } as Account],
      };
      const s = yield* HtmlScene.make(AccountModal, { size: "sm" });
      const alert = Locator.attr("role", "alert");
      const account = Locator.testId(`wallet-account-${other}`);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(ledger))
        .given(opened)
        .loaded("balances", [])
        .click(account)
        .resolve(SwitchAccount, AccountModalMessage.FailedSwitch())
        .expect(alert)
        .toHaveText(/switch accounts/)
        .click(account)
        .expect(alert)
        .toBeAbsent()
        .resolve(SwitchAccount, AccountModalMessage.SwitchedAccount());
    })
  );

  it.effect("closes once the account switched", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .send(AccountModalMessage.PressedTrigger())
        .resolve(TrackAccountDialog, Component.noop)
        .loaded("balances", [])
        .send(AccountModalMessage.SwitchedAccount());
      assert.isFalse(s.model.open);
    })
  );

  it.effect("switches nothing for an account the wallet does not hold", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(first))
        .send(AccountModalMessage.PressedAccount({ address: "0x3" }))
        .expectNone();
    })
  );
});
