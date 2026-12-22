import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { ChainModal } from "../../../../src/features/wallet/components/chain-dialog.ts";
import { ChainPickerSlot } from "../../../../src/features/wallet/components/chain-picker-slot.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import {
  connectedWallet,
  mockConnector,
  walletShare,
} from "../../../support/wallet.ts";

const slot = Locator.tag("slot");
const networkPill = childOf(ChainModal);

describe("ChainPickerSlot", () => {
  it.effect("shows the host's picker for a profile that brings its own", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChainPickerSlot, {});
      s.shared(
        WidgetInstanceKey,
        yield* instanceShare({ apiKey: "key", variant: "zerion" })
      )
        .shared(WalletKey, walletShare(connectedWallet()))
        .expect(slot)
        .toExist();
    })
  );

  it.effect(
    "falls back to the network pill only where the header has none",
    () =>
      Effect.gen(function* () {
        for (const [host, fallsBack] of [
          [{}, true],
          [{ layout: "dashboard" }, false],
          [{ layout: "dashboard", hideChainSelector: true }, true],
        ] as const) {
          const s = yield* HtmlScene.make(ChainPickerSlot, {});
          const pill = s
            .shared(
              WidgetInstanceKey,
              yield* instanceShare({
                apiKey: "key",
                variant: "zerion",
                ...host,
              })
            )
            .shared(WalletKey, walletShare(connectedWallet()))
            .expect(slot)
            .toExist()
            .expect(networkPill);
          if (fallsBack) pill.toExist();
          else pill.toBeAbsent();
        }
      })
  );

  it.effect(
    "leaves it out for other profiles and without a wallet to switch",
    () =>
      Effect.gen(function* () {
        const { switchChain: _cannotSwitch, ...connector } = mockConnector;
        const zerion = yield* instanceShare({
          apiKey: "key",
          variant: "zerion",
        });
        const s = yield* HtmlScene.make(ChainPickerSlot, {});
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, walletShare(connectedWallet()))
          .expect(slot)
          .toBeAbsent()
          .shared(WidgetInstanceKey, zerion)
          .shared(WalletKey, walletShare())
          .expect(slot)
          .toBeAbsent()
          .shared(
            WalletKey,
            walletShare({ ...connectedWallet(), connector: { ...connector } })
          )
          .expect(slot)
          .toBeAbsent();
      })
  );
});
