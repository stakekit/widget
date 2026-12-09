import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { ChainPickerSlot } from "../../../../src/features/wallet/components/chain-picker-slot.ts";
import { WalletKey } from "../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import {
  connectedWallet,
  mockConnector,
  walletShare,
} from "../../../support/wallet.ts";

const slot = Locator.tag("slot");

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
