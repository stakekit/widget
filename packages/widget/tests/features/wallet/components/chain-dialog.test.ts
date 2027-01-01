import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";
import { avalanche, mainnet } from "viem/chains";

import {
  ChainModal,
  ChainModalMessage,
  CloseChainDialog,
  DisconnectWallet,
  OpenChainDialog,
  SelectChain,
  SelectChainHere,
  WalletChainPicker,
  WalletChainPickerEvents,
  WalletChainPickerMessage,
} from "../../../../src/features/wallet/components/chain-dialog.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { toWagmiChainId } from "../../../../src/services/wallet/internal/wagmi-seam.ts";
import type { Chain } from "../../../../src/services/wallet/wallet-descriptors.ts";
import { Modal } from "../../../../src/ui/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

/** A Cosmos network as wagmi holds it: its string chain id in the numeric slot. */
const cosmosChain = (id: string, name: string): Chain => ({
  ...mainnet,
  id: toWagmiChainId(id),
  name,
});
const cosmosHub = cosmosChain("cosmoshub-4", "Cosmos Hub");
const osmosis = cosmosChain("osmosis-1", "Osmosis");

const onTwoCosmosChains = walletShare(
  connectedWallet({ chain: cosmosHub, connectorChains: [cosmosHub, osmosis] })
);

const onTwoChains = walletShare(
  connectedWallet({ connectorChains: [mainnet, avalanche] })
);

/** The network dialog open, with nothing chosen, held or guarded. */
const opened = {
  open: true,
  following: true,
  query: "",
  selection: {},
  chain: null,
  icon: null,
  guarded: false,
  requestOpen: false,
  held: null,
  pairing: false,
} as const;

describe("ChainModal", () => {
  it.effect("opens from its pill and closes on request", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChainModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, onTwoChains)
        .send(ChainModalMessage.PressedTrigger())
        .expectExact(OpenChainDialog)
        .resolve(OpenChainDialog, Component.noop)
        .send(ChainModalMessage.ChangedOpen({ open: false }))
        .send(ChainModalMessage.ChangedOpen({ open: true }))
        .send(ChainModalMessage.RequestedClose())
        .expectExact(CloseChainDialog)
        .resolve(CloseChainDialog, Component.noop);

      assert.isTrue(s.model.open);
    })
  );

  it.effect("switches to another network and closes on the connected one", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChainModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, onTwoChains)
        .send(ChainModalMessage.ChoseChain({ chainId: avalanche.id }))
        .expectExact(SelectChain.make({ chainId: avalanche.id }))
        .resolve(SelectChain, Component.noop)
        .send(ChainModalMessage.ChoseChain({ chainId: mainnet.id }))
        .expectExact(CloseChainDialog)
        .resolve(CloseChainDialog, Component.noop);
    })
  );

  it.effect(
    "asks before a network switch or a disconnect ends a guarded Execution",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(ChainModal, { size: "sm" });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, onTwoChains)
          .send(
            ChainModalMessage.ChangedLeaveGuarded({
              guarded: true,
              requestOpen: false,
            })
          )
          .send(ChainModalMessage.ChoseChain({ chainId: avalanche.id }))
          .expectNone();
        assert.deepStrictEqual(s.model.held, {
          _tag: "SelectChain",
          chainId: avalanche.id,
        });

        // Staying keeps the dialog as it was; leaving switches.
        s.send(ChainModalMessage.CancelledLeave())
          .send(ChainModalMessage.ChoseChain({ chainId: avalanche.id }))
          .send(ChainModalMessage.ConfirmedLeave())
          .expectExact(SelectChain.make({ chainId: avalanche.id }))
          .resolve(SelectChain, Component.noop);
        assert.isNull(s.model.held);

        s.send(ChainModalMessage.PressedDisconnect()).expectNone();
        assert.deepStrictEqual(s.model.held, { _tag: "Disconnect" });
        s.send(ChainModalMessage.ConfirmedLeave())
          .expectExact(DisconnectWallet)
          .resolve(DisconnectWallet, Component.noop);
      })
  );

  it.effect("keeps the query and the selection's state, and disconnects", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChainModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, onTwoChains)
        .send(ChainModalMessage.ChangedQuery({ query: "aval" }))
        .send(
          ChainModalMessage.ChangedSelection({
            selection: { failedChainId: avalanche.id },
          })
        )
        .send(
          ChainModalMessage.ResolvedIcon({ chainId: mainnet.id, src: "e.svg" })
        )
        .send(ChainModalMessage.PressedDisconnect())
        .expectExact(DisconnectWallet)
        .resolve(DisconnectWallet, Component.noop);

      assert.strictEqual(s.model.query, "aval");
      assert.deepStrictEqual(s.model.selection, {
        failedChainId: avalanche.id,
      });
      assert.deepStrictEqual(s.model.icon, {
        chainId: mainnet.id,
        src: "e.svg",
      });
    })
  );
});

describe("ChainModal after the wallet went away", () => {
  it.effect("closes a dialog left open instead of reopening it at mount", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChainModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, onTwoChains)
        .send(ChainModalMessage.ChangedOpen({ open: true }))
        .expectExact(CloseChainDialog)
        .resolve(CloseChainDialog, Component.noop);

      assert.isFalse(s.model.open);
    })
  );
});

describe("ChainModal view", () => {
  it.effect(
    "marks a failed switch and warns about a network it cannot use",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(ChainModal, { size: "sm" });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(
            WalletKey,
            walletShare(
              connectedWallet({ chain: mainnet, connectorChains: [avalanche] })
            )
          )
          .given({ ...opened, selection: { failedChainId: avalanche.id } })
          .expect(Locator.text("Wrong network", { exact: false }))
          .toExist()
          .expect(Locator.text("Couldn't switch. Try again", { exact: true }))
          .toExist();
      })
  );

  it.effect("says the open request outlives a network switch", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChainModal, { size: "sm" });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, onTwoChains)
        .given({
          ...opened,
          guarded: true,
          requestOpen: true,
          held: { _tag: "SelectChain", chainId: avalanche.id },
        })
        .expect(Locator.testId("leave-confirmation"))
        .toHaveText(/still open in your wallet and can still be approved/);
    })
  );

  it.effect.each([false, true])(
    "steps aside only while a switch's pairing link shows (%s)",
    (pairing) =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(ChainModal, { size: "sm" });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, onTwoChains)
          .given({
            ...opened,
            selection: { pendingChainId: avalanche.id },
            pairing,
          });
        const dialog = s.get(childOf(Modal)) as unknown as {
          readonly props: {
            readonly open: boolean;
            readonly suspended: boolean;
          };
        };
        // Hidden, it keeps the switch it is waiting for.
        assert.deepInclude(dialog.props, { open: true, suspended: pairing });
      })
  );
});

describe("Choosing a network in the rendered sheet", () => {
  for (const { family, wallet, connected, other } of [
    { family: "EVM", wallet: onTwoChains, connected: 1, other: 43114 },
    {
      family: "Cosmos",
      wallet: onTwoCosmosChains,
      connected: "cosmoshub-4",
      other: "osmosis-1",
    },
  ]) {
    it.effect(
      `switches a ${family} wallet to another network and closes on the connected one`,
      () =>
        Effect.gen(function* () {
          const s = yield* HtmlScene.make(ChainModal, { size: "sm" });
          s.shared(WidgetInstanceKey, yield* instanceShare())
            .shared(WalletKey, wallet)
            .given(opened)
            .click(Locator.testId(`wallet-chain-${other}`))
            .expectExact(SelectChain.make({ chainId: other }))
            .resolve(SelectChain, Component.noop)
            .click(Locator.testId(`wallet-chain-${connected}`))
            .expectExact(CloseChainDialog)
            .resolve(CloseChainDialog, Component.noop);
        })
    );

    it.effect(`does the same in a ${family} wallet's own picker`, () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(WalletChainPicker, {
          chains: wallet.choices.chains,
        });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, wallet)
          .click(Locator.testId(`wallet-chain-${other}`))
          .expectExact(
            SelectChainHere.make({ chainId: other, intent: "Picker" })
          )
          .resolve(SelectChainHere, Component.noop)
          .click(Locator.testId(`wallet-chain-${connected}`))
          .emitted(WalletChainPickerEvents.Closed());
      })
    );
  }
});

describe("WalletChainPicker", () => {
  it.effect(
    "selects in its own selection and closes on the connected network",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(WalletChainPicker, {
          chains: [mainnet, avalanche],
        });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, onTwoChains)
          .send(WalletChainPickerMessage.ChangedQuery({ query: "a" }))
          .send(
            WalletChainPickerMessage.ChangedSelection({
              selection: { pendingChainId: avalanche.id },
            })
          )
          .send(WalletChainPickerMessage.ChoseChain({ chainId: avalanche.id }))
          .expectExact(
            SelectChainHere.make({ chainId: avalanche.id, intent: "Picker" })
          )
          .send(WalletChainPickerMessage.ChoseChain({ chainId: mainnet.id }))
          .emitted(WalletChainPickerEvents.Closed())
          .send(WalletChainPickerMessage.RequestedClose())
          .emitted(WalletChainPickerEvents.Closed())
          .resolve(SelectChainHere, Component.noop);

        assert.strictEqual(s.model.query, "a");
        assert.deepStrictEqual(s.model.selection, {
          pendingChainId: avalanche.id,
        });
      })
  );
});
