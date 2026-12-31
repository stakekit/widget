/** Where a deep link leads as the wallet it is followed for changes. */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import {
  HtmlLocator,
  HtmlPlay,
  TestMediaQueries,
} from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { EarnPosition } from "../../../../src/domain/earn/balance.ts";
import { WalletAddress } from "../../../../src/domain/identity/identifiers.ts";
import {
  WalletScopeKey,
  WalletScopeKeySchema,
} from "../../../../src/domain/wallet/wallet-scope.ts";
import { DeepLinks } from "../../../../src/features/deep-links/views.ts";
import { WalletShareSchema } from "../../../../src/features/wallet/components/wallet-key.ts";
import type { WalletShare } from "../../../../src/features/wallet/index.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { YieldFlowRoute } from "../../../../src/features/yield-transaction-flow/views.ts";
import type { WalletScopeOwnerArgs } from "../../../../src/queries/conventions.ts";
import { SingleYieldBalances } from "../../../../src/queries/single-yield-balances/single-yield-balances.ts";
import { WidgetHealth } from "../../../../src/queries/widget-health/widget-health.ts";
import { YieldOpportunity } from "../../../../src/queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../../src/queries/yield-provider/yield-provider.ts";
import { DeepLinkCoordinator } from "../../../../src/services/navigation/deep-link-coordinator.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { flush, queryTestLayer } from "../../../support/queries.ts";
import { testRouterLayer } from "../../../support/router.ts";
import {
  ledgerLiveTron,
  otherTronWallet,
  rewardsBalance,
  tronPosition,
  tronStaking,
  votedBalance,
  withdrawableBalance,
} from "../../../support/tron-wallets.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const integration = yieldApiYieldFixture();
const walletOf = (address: string) =>
  new WalletScopeKey({
    address: Schema.decodeSync(WalletAddress)(address),
    network: "ethereum",
  });
const first = walletOf("0x1111111111111111111111111111111111111111");
const second = walletOf("0x2222222222222222222222222222222222222222");

/** The first account's balance, which offers the linked action. */
const claimable = Schema.decodeSync(EarnPosition)({
  yieldId: integration.id,
  balances: [
    yieldBalanceFixture({
      address: first.address,
      type: "claimable",
      pendingActions: [
        {
          intent: "manage",
          passthrough: "first-account",
          type: "CLAIM_REWARDS",
        },
      ],
    }),
  ],
});

/** The wallet scope's owner, sharing one wallet. */
const Wallet = (wallet: WalletShare) =>
  Component.define({
    name: "Wallet",
    model: WalletShareSchema,
    message: UiSchema.TaggedEnum({ Never: {} }),
    shares: {
      key: WalletKey,
      value: ({ model }) => model,
      schema: WalletShareSchema,
    },
  }).make({ init: () => wallet, update: ($) => $.model });

/** What the links read: a yield and the wallet's `balances` in it. */
const services = (
  history: ReturnType<typeof Router.memoryHistory>,
  yieldDto: typeof integration,
  balances: (owner: WalletScopeOwnerArgs) => Effect.Effect<EarnPosition>
) =>
  Layer.mergeAll(
    testRouterLayer({ routes: YieldFlowRoute, history }),
    queryTestLayer(
      Layer.mergeAll(
        WidgetHealth.toLayer(
          Effect.succeed(() =>
            Effect.succeed({
              status: "OK" as const,
              timestamp: DateTime.makeUnsafe("2026-12-09T00:00:00.000Z"),
            })
          )
        ),
        YieldProviders.toLayer(Effect.succeed(() => Effect.succeed(new Map()))),
        YieldOpportunity.toLayer(
          Effect.succeed(() => Effect.succeed(yieldDto))
        ),
        SingleYieldBalances.toLayer(
          Effect.succeed(({ owner }) => balances(owner))
        )
      )
    ),
    TestMediaQueries.layer
  ).pipe(Layer.provideMerge(TestHost.layer()));

/** A Layout following a link to claim rewards, for the account chosen. */
const Layout = Html.component({
  name: "Layout",
  model: Schema.Struct({ wallet: WalletScopeKeySchema }),
  message: UiSchema.TaggedEnum({ SwitchedAccount: {} }),
}).make({
  init: () => ({ wallet: first }),
  update: { SwitchedAccount: () => ({ wallet: second }) },
  view: (h, { wallet }) =>
    DeepLinks(h, {
      key: "deep-links",
      props: {
        link: {
          yieldId: integration.id,
          balanceId: null,
          pendingaction: "CLAIM_REWARDS",
          validator: null,
        },
        wallet,
        ready: true,
      },
      slots: {
        pages: h.button
          .on("click", { _tag: "SwitchedAccount" })
          .children("Switch account"),
      },
    }),
});

describe("DeepLinks", () => {
  it.effect("waits for the new account's own balances", () => {
    const history = Router.memoryHistory("/");
    return Effect.gen(function* () {
      const play = yield* HtmlPlay.make(
        Component.provide(
          Component.provide(Layout, [Wallet(walletShare(connectedWallet()))]),
          DeepLinkCoordinator.layer
        ),
        {}
      );
      yield* flush;
      assert.strictEqual(history.entries().length, 2);
      assert.include(history.entries()[1], "/pending-action/review");

      yield* play.click(HtmlLocator.role("button", { name: "Switch account" }));
      yield* flush;
      assert.strictEqual(history.entries().length, 2);
    }).pipe(
      Effect.provide(
        services(history, integration, ({ address }) =>
          address === first.address ? Effect.succeed(claimable) : Effect.never
        )
      ),
      Effect.scoped
    );
  });

  /** Where a link to `type` leads on a wallet's Tron stake; none for nowhere. */
  const followed = (
    wallet: WalletShare,
    type: "CLAIM_REWARDS" | "REVOTE" | "WITHDRAW"
  ) => {
    const history = Router.memoryHistory("/");
    const LinkedLayout = Html.component({
      name: "Layout",
      model: Schema.Null,
      message: UiSchema.TaggedEnum({ Never: {} }),
    }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        DeepLinks(h, {
          key: "deep-links",
          props: {
            link: {
              yieldId: tronStaking.id,
              balanceId: null,
              pendingaction: type,
              validator: null,
            },
            wallet: walletScopeFromState(wallet.connection),
            ready: true,
          },
          slots: { pages: h.div("Pages") },
        }),
    });
    return Effect.gen(function* () {
      yield* HtmlPlay.make(
        Component.provide(
          Component.provide(LinkedLayout, [Wallet(wallet)]),
          DeepLinkCoordinator.layer
        ),
        {}
      );
      yield* flush;
      return history.entries().slice(1);
    }).pipe(
      Effect.provide(
        services(history, tronStaking, () =>
          Effect.succeed(
            tronPosition([votedBalance, withdrawableBalance, rewardsBalance])
          )
        )
      ),
      Effect.scoped
    );
  };

  it.effect("leads nowhere for an action the wallet can't sign", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* followed(ledgerLiveTron, "WITHDRAW"), []);
      const claim = yield* followed(ledgerLiveTron, "CLAIM_REWARDS");
      assert.include(claim[0], "/pending-action/review");
      const revote = yield* followed(ledgerLiveTron, "REVOTE");
      assert.include(revote[0], "selectValidator");
      const other = yield* followed(otherTronWallet, "WITHDRAW");
      assert.include(other[0], "/pending-action/review");
    })
  );
});
