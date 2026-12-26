/**
 * Earn's submit (spec §5): a valid entry leads to Earn's Review with the
 * Enter intake in its search, and the Yield flow starts from that intake
 * once the route has made the round trip through its path.
 */
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option, Schema } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { TokenBalance } from "../../../../src/domain/finance/models.ts";
import { Prices } from "../../../../src/domain/finance/prices.ts";
import { Token } from "../../../../src/domain/token/token.ts";
import { WalletScopeKey } from "../../../../src/domain/wallet/wallet-scope.ts";
import type { EnterReviewIntake } from "../../../../src/domain/yield-flow/enter-review-intake.ts";
import { EarnEntryKey } from "../../../../src/features/earn/components/earn-entry-key.ts";
import { EarnPageMessage as Msg } from "../../../../src/features/earn/components/earn-message.ts";
import {
  EarnPageNoDeps as Page,
  EarnPageEvents,
} from "../../../../src/features/earn/components/earn-page.ts";
import type { EarnEntryIntent } from "../../../../src/features/earn/model/earn-selection/types.ts";
import {
  reconcileEarnEntry,
  withEarnIntent,
} from "../../../../src/features/earn/model/entry-owner.ts";
import { MountAnimationKey } from "../../../../src/features/mount-animation/index.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import {
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const ethStaking = yieldApiYieldFixture({
  rewardRate: { components: [], rateType: "APY", total: 0.05 },
});

const connection = connectedWallet();
const wallet = walletShare(connection);
const owner = new WalletScopeKey({
  address: connection.address,
  network: connection.network,
});

/** The wallet's scan: ten of the yield's token. */
const tenEth = Schema.decodeUnknownSync(Schema.Array(TokenBalance))([
  {
    amount: "10",
    availableYields: [ethStaking.id],
    token: Schema.encodeSync(Token)(ethStaking.token),
  },
]);

/**
 * The page with a connected wallet holding ten ETH, `amount` typed into the
 * ETH staking entry and the entry owner holding it.
 */
const typedEntry = (amount: string) =>
  Effect.gen(function* () {
    const s = yield* Story.make(Page, {
      arrangement: "stacked",
      category: null,
    });
    s.shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, wallet)
      .shared(EarnEntryKey, null)
      .shared(MountAnimationKey, { finished: true, revealReady: true })
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("positions", { items: [] })
      .loaded("balances", tenEth)
      .loaded("tokenOffers", [])
      .loaded("tokenCatalog", [
        { token: ethStaking.token, availableYields: [ethStaking.id] },
      ])
      .loaded("balancePrices", new Prices(new Map()))
      .emitted(EarnPageEvents.TokensReady())
      .loaded("tokenYields", { items: [ethStaking], missingYieldIds: [] })
      .keepPending("entryPrices")
      .keepPending("reserveSimulation")
      .send(Msg.ChangedAmount({ value: amount }));
    const send = s.current.sent[0];
    if (send === undefined) throw new Error("The page sent nothing");
    const { intent } = send.message as { readonly intent: EarnEntryIntent };
    s.sent(EarnEntryKey, send.message as never);
    return s
      .shared(
        EarnEntryKey,
        withEarnIntent(
          reconcileEarnEntry(null, wallet, {
            categoryGrouping: false,
            initParams: null,
          }),
          intent
        )
      )
      .keepPending("feeSimulation");
  });

/** The Review route the page's last pending push leads to. */
const pushedReview = (
  s: Readonly<{
    pending: ReadonlyArray<{ command: { name: string; args: unknown } }>;
  }>
) => {
  const args = s.pending.findLast(
    ({ command }) => command.name === "effect/ui/Router/Push"
  )?.command.args as { readonly route?: YieldFlowRoute } | undefined;
  return args?.route?._tag === "EarnReview" ? args.route : undefined;
};

/**
 * The intake of one ETH entered into the staking yield by the owner: the
 * native token named by its argument address, and nothing held toward a
 * campaign the yield does not run.
 */
const oneEthIntake: EnterReviewIntake = {
  request: {
    address: connection.address,
    yieldId: ethStaking.id,
    arguments: { amount: "1", inputToken: "0x" },
  },
  selectedToken: ethStaking.token,
  network: "ethereum",
  selectedProviderOption: null,
  campaignStanding: { _tag: "Counted", held: "0" },
};

describe("Earn submit", () => {
  it.effect(
    "leads a valid entry to Earn's Review, its intake in the search",
    () =>
      Effect.gen(function* () {
        const s = yield* typedEntry("1");

        s.send(Msg.PressedCta()).expectExact(Router.Push);
        assert.deepStrictEqual(pushedReview(s)?.search.intake, oneEthIntake);
        s.resolve(Router.Push, "navigated");
      })
  );

  it.effect("stays on Earn when Review is blocked, and submits again", () =>
    Effect.gen(function* () {
      const s = yield* typedEntry("1");

      s.send(Msg.PressedCta())
        .expectExact(Router.Push)
        .resolve(Router.Push, "blocked");
      s.send(Msg.PressedCta()).expectExact(Router.Push);
      assert.deepStrictEqual(pushedReview(s)?.search.intake, oneEthIntake);
      s.resolve(Router.Push, "navigated");
    })
  );

  it.effect(
    "starts the Yield flow from the intake its Review route carries",
    () =>
      Effect.gen(function* () {
        const s = yield* typedEntry("1");
        s.send(Msg.PressedCta());
        const route = pushedReview(s);
        s.resolve(Router.Push, "navigated");
        if (route === undefined) throw new Error("Earn pushed no Review");

        // The route as the Router keeps it: printed to a path and read back.
        const arrived = Option.getOrThrow(
          YieldFlowRoute.parse(YieldFlowRoute.print(route))
        );
        const flow = yield* Story.make(YieldFlowNoDeps, {
          route: arrived,
          owner,
        });

        flow.expectNone();
        assert.deepStrictEqual(flow.model.intake, {
          _tag: "Enter",
          intake: oneEthIntake,
        });
      })
  );
});
