/** What Earn says of an entry the connected wallet can't sign. */
import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { TokenBalance } from "../../../../src/domain/finance/models.ts";
import { Prices } from "../../../../src/domain/finance/prices.ts";
import { Token } from "../../../../src/domain/token/token.ts";
import { EarnEntryKey } from "../../../../src/features/earn/components/earn-entry-key.ts";
import {
  EarnPageEvents,
  EarnPageNoDeps,
} from "../../../../src/features/earn/components/earn-page.ts";
import { MountAnimationKey } from "../../../../src/features/mount-animation/index.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import {
  ledgerLiveTron,
  otherTronWallet,
  tronBalance,
  tronLiquidStaking,
  tronPosition,
} from "../../../support/tron-wallets.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { button } from "./earn-harness.ts";

const balances = Schema.decodeUnknownSync(Schema.Array(TokenBalance))([
  {
    amount: "500",
    availableYields: [tronLiquidStaking.id],
    token: Schema.encodeSync(Token)(tronLiquidStaking.token),
  },
]);

const earnPage = (wallet: typeof ledgerLiveTron) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EarnPageNoDeps, {
      arrangement: "stacked",
      category: null,
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, wallet)
      .shared(EarnEntryKey, null)
      .shared(MountAnimationKey, { finished: true, revealReady: true })
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded(
        "positions",
        walletPositions([
          tronPosition(
            [tronBalance({ amount: "10", type: "active" })],
            tronLiquidStaking.id
          ),
        ])
      )
      .loaded("balances", balances)
      .loaded("tokenOffers", [])
      .loaded("tokenCatalog", [
        {
          token: tronLiquidStaking.token,
          availableYields: [tronLiquidStaking.id],
        },
      ])
      .loaded("balancePrices", new Prices(new Map()))
      .emitted(EarnPageEvents.TokensReady())
      .loaded("tokenYields", {
        items: [tronLiquidStaking],
        missingYieldIds: [],
      })
      .keepPending("entryPrices");
  });

describe("Earn with a wallet that can't sign the entry", () => {
  const blocked = button("Not available in this wallet yet");
  const reason = Locator.text(
    "This yield isn't available in Ledger Live yet. You can use it with the same account in another wallet app."
  );

  it.effect("says why on the button and under the amount", () =>
    Effect.gen(function* () {
      (yield* earnPage(ledgerLiveTron))
        .expect(blocked)
        .toBeDisabled()
        .expect(reason)
        .toExist();
    })
  );

  it.effect("asks for an amount in another wallet", () =>
    Effect.gen(function* () {
      (yield* earnPage(otherTronWallet))
        .keepPending("reserveSimulation")
        .expect(button("Enter an amount"))
        .toBeDisabled()
        .expect(reason)
        .toBeAbsent();
    })
  );
});
