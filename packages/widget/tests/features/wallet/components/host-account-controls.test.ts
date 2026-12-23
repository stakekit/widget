/**
 * The header's account and network pills over a host's own wallet: a Raw
 * External Provider that lets the user choose an account is asked, in place of
 * the widget's dialogs.
 */
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";

import {
  AccountModal,
  TrackAccountDialog,
} from "../../../../src/features/wallet/components/account-dialog.ts";
import {
  ChainModal,
  OpenChainDialog,
} from "../../../../src/features/wallet/components/chain-dialog.ts";
import { ConnectHostWallet } from "../../../../src/features/wallet/components/connect-host-wallet.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import type { SKRawWallet } from "../../../../src/public-api/types.ts";
import {
  decliningHostWallet,
  decliningRawWallet,
} from "../../../support/host-wallet.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const wallet = walletShare(connectedWallet());
const address = connectedWallet().address;

const rawShare = (provider: Partial<SKRawWallet>) =>
  instanceShare({
    apiKey: "key",
    externalProviders: {
      type: "raw",
      currentAddress: address,
      provider: { ...decliningRawWallet, ...provider },
    },
  });
const askable = rawShare({ connect: async () => {} });
const generic = instanceShare({
  apiKey: "key",
  externalProviders: {
    type: "generic",
    currentAddress: address,
    provider: decliningHostWallet,
  },
});

const pressed = { _tag: "PressedTrigger" } as const;
const guarded = {
  _tag: "ChangedLeaveGuarded",
  guarded: true,
  requestOpen: false,
} as const;

describe("The account pill", () => {
  it.effect("asks the host for an account instead of opening its dialog", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* askable)
        .shared(WalletKey, wallet)
        .send(pressed)
        .expectExact(ConnectHostWallet)
        .resolve(ConnectHostWallet, Component.noop);
      assert.isFalse(s.model.open);
    })
  );

  it.effect("asks the user first while an Execution would be abandoned", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(AccountModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* askable)
        .shared(WalletKey, wallet)
        .send(guarded)
        .send(pressed)
        .expectNone()
        .send({ _tag: "CancelledLeave" })
        .expectNone()
        .send(pressed)
        .send({ _tag: "ConfirmedLeave" })
        .expectExact(ConnectHostWallet)
        .resolve(ConnectHostWallet, Component.noop);
      assert.isNull(s.model.held);
    })
  );

  for (const [host, share] of [
    ["a raw host without connect", rawShare({})],
    ["a generic host", generic],
  ] as const) {
    it.effect(`opens its dialog over ${host}`, () =>
      Effect.gen(function* () {
        const s = yield* Story.make(AccountModal, { size: "sm" });
        s.shared(WidgetInstanceKey, yield* share)
          .shared(WalletKey, wallet)
          .send(pressed)
          .resolve(TrackAccountDialog, Component.noop)
          .loaded("balances", []);
        assert.isTrue(s.model.open);
      })
    );
  }
});

describe("The network pill", () => {
  it.effect("asks the host for an account instead of opening its dialog", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChainModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* askable)
        .shared(WalletKey, wallet)
        .send(pressed)
        .expectExact(ConnectHostWallet)
        .resolve(ConnectHostWallet, Component.noop)
        .send(guarded)
        .send(pressed)
        .expectNone()
        .send({ _tag: "ConfirmedLeave" })
        .expectExact(ConnectHostWallet)
        .resolve(ConnectHostWallet, Component.noop);
    })
  );

  it.effect("opens its dialog over a raw host without connect", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChainModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* rawShare({}))
        .shared(WalletKey, wallet)
        .send(pressed)
        .expectExact(OpenChainDialog)
        .resolve(OpenChainDialog, Component.noop);
    })
  );
});
