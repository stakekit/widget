import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { ConfidentialHandle } from "../../../../src/domain/earn/balance.ts";
import { PositionsPageNoDeps } from "../../../../src/features/portfolio/components/compact/positions-page.ts";
import { ManagePageNoDeps } from "../../../../src/features/portfolio/components/dashboard/manage-page.ts";
import { ConfidentialBalances } from "../../../../src/features/portfolio/components/reveal-balances.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { confidentialYieldFixture } from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { earnPosition, positionYield } from "./positions-fixtures.ts";

const handle = `0x${"ab".repeat(32)}`;
const confidentialYield = confidentialYieldFixture();
const confidential = earnPosition({ handle, integration: confidentialYield });
const yields = {
  items: [positionYield, confidentialYield],
  missingYieldIds: [],
};

const reveal = HtmlLocator.role("button", { name: "Reveal balances" });
const hide = HtmlLocator.role("button", { name: "Hide balances" });
const failure = Locator.and(
  HtmlLocator.role("alert"),
  Locator.text("Could not reveal the balances. Try again.")
);

/** A Manage page listing `positions`, with `handles` revealed. */
const page = (
  // Both pages share one definition, so one type.
  component: typeof PositionsPageNoDeps,
  positions: ReadonlyArray<typeof confidential>,
  handles: ReadonlyMap<ConfidentialHandle, bigint> = new Map()
) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(component, {});
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare(connectedWallet()))
      .loaded("handles", handles)
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("campaignRewards", { items: [] })
      .loaded("positions", walletPositions(positions))
      .loaded("yields", yields);
  });

describe("Reveal balances header", () => {
  it.effect("puts the control on the title row beside the count", () =>
    Effect.gen(function* () {
      const s = yield* page(ManagePageNoDeps, [confidential]);
      s.expect(HtmlLocator.role("heading", { name: "My positions" }))
        .toExist()
        .expect(Locator.text("1 active"))
        .toExist()
        .click(reveal)
        .expectExact(ConfidentialBalances)
        .resolve(ConfidentialBalances, "revealed")
        .expect(failure)
        .toBeAbsent();
    })
  );

  it.effect(
    "offers no Reveal while a hidden position's yield is missing, as it could reveal nothing",
    () =>
      Effect.gen(function* () {
        const s = yield* page(ManagePageNoDeps, [earnPosition(), confidential]);
        s.expect(reveal)
          .toExist()
          .loaded("yields", { items: [positionYield], missingYieldIds: [] })
          .expect(reveal)
          .toBeAbsent();
      })
  );

  it.effect("shows the reveal's failure under the row", () =>
    Effect.gen(function* () {
      const s = yield* page(PositionsPageNoDeps, [confidential]);
      s.click(reveal)
        .expectExact(ConfidentialBalances)
        .resolve(ConfidentialBalances, "failed")
        .expect(failure)
        .toExist();
    })
  );

  it.effect("offers Hide once balances are revealed", () =>
    Effect.gen(function* () {
      const s = yield* page(
        PositionsPageNoDeps,
        [confidential],
        new Map([[Schema.decodeSync(ConfidentialHandle)(handle), 10n ** 18n]])
      );
      // Valuing the revealed balance reads its token's price.
      s.keepPending("prices")
        .expect(reveal)
        .toBeAbsent()
        .click(hide)
        .expectExact(ConfidentialBalances)
        .resolve(ConfidentialBalances, "hidden");
    })
  );

  it.effect(
    "keeps the title row and shows no control without confidential positions",
    () =>
      Effect.gen(function* () {
        const s = yield* page(ManagePageNoDeps, [earnPosition()]);
        s.expect(HtmlLocator.role("heading", { name: "My positions" }))
          .toExist()
          .expect(reveal)
          .toBeAbsent()
          .expect(hide)
          .toBeAbsent();
      })
  );
});
