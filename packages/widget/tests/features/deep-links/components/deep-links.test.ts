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
import {
  DeepLinks,
  type DeepLinksProps,
} from "../../../../src/features/deep-links/views.ts";
import { WalletShareSchema } from "../../../../src/features/wallet/components/wallet-key.ts";
import type { WalletShare } from "../../../../src/features/wallet/index.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import {
  WidgetInstanceKey,
  WidgetInstanceShareSchema,
} from "../../../../src/features/widget-instance/index.ts";
import { YieldFlowRoute } from "../../../../src/features/yield-transaction-flow/views.ts";
import type {
  ApiReadError,
  WalletScopeOwnerArgs,
} from "../../../../src/queries/conventions.ts";
import { SingleYieldBalances } from "../../../../src/queries/single-yield-balances/single-yield-balances.ts";
import { WidgetHealth } from "../../../../src/queries/widget-health/widget-health.ts";
import { YieldOpportunity } from "../../../../src/queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../../src/queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../../src/queries/yield-provider/yield-provider.ts";
import { DeepLinkCoordinator } from "../../../../src/services/navigation/deep-link-coordinator.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import {
  flush,
  queryTestLayer,
  unreachable,
} from "../../../support/queries.ts";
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
import { walletPositions } from "../../../support/wallet-positions.ts";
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

/** The Widget Instance the Layout runs in. */
const TestInstance = Effect.map(instanceShare(), (instance) =>
  Component.define({
    name: "WidgetInstance",
    model: WidgetInstanceShareSchema,
    message: UiSchema.TaggedEnum({ Never: {} }),
    shares: {
      key: WidgetInstanceKey,
      value: ({ model }) => model,
      schema: WidgetInstanceShareSchema,
    },
  }).make({ init: () => instance, update: ($) => $.model })
);

/** What the links read: a yield and the wallet's `balances` in it. */
const services = (
  history: ReturnType<typeof Router.memoryHistory>,
  opportunity: Effect.Effect<typeof integration, ApiReadError>,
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
        YieldOpportunity.toLayer(Effect.succeed(() => opportunity)),
        SingleYieldBalances.toLayer(
          Effect.succeed(({ owner }) => balances(owner))
        ),
        YieldPositions.toLayer(
          Effect.succeed((owner) =>
            Effect.map(balances(owner), (position) =>
              walletPositions([position])
            )
          )
        )
      )
    ),
    TestMediaQueries.layer
  ).pipe(Layer.provideMerge(TestHost.layer()));

/**
 * The pages a link leads to while the Layout shows wallet `from`, then once it
 * shows `to`.
 */
const ledBySwitching = (
  link: DeepLinksProps["link"],
  { from, to }: Readonly<{ from: WalletScopeKey; to: WalletScopeKey }>,
  opportunity: Effect.Effect<typeof integration, ApiReadError>,
  balances: (owner: WalletScopeOwnerArgs) => Effect.Effect<EarnPosition>,
  closedYield = false
) => {
  const history = Router.memoryHistory("/");
  const Layout = Html.component({
    name: "Layout",
    model: Schema.Struct({ wallet: WalletScopeKeySchema }),
    message: UiSchema.TaggedEnum({ SwitchedWallet: {} }),
  }).make({
    init: () => ({ wallet: from }),
    update: { SwitchedWallet: () => ({ wallet: to }) },
    view: (h, { wallet }) =>
      DeepLinks(h, {
        key: "deep-links",
        props: { link, closedYield, wallet, ready: true },
        slots: {
          pages: h.button
            .on("click", { _tag: "SwitchedWallet" })
            .children("Switch wallet"),
        },
      }),
  });
  return Effect.gen(function* () {
    const play = yield* HtmlPlay.make(
      Component.provide(
        Component.provide(Layout, [
          Wallet(walletShare(connectedWallet())),
          yield* TestInstance,
        ]),
        DeepLinkCoordinator.layer
      ),
      {}
    );
    yield* flush;
    const before = history.entries().slice(1);
    yield* play.click(HtmlLocator.role("button", { name: "Switch wallet" }));
    yield* flush;
    return { before, after: history.entries().slice(1) };
  }).pipe(
    Effect.provide(services(history, opportunity, balances)),
    Effect.scoped
  );
};

describe("DeepLinks", () => {
  it.effect("waits for the new account's own balances", () =>
    Effect.gen(function* () {
      const { before, after } = yield* ledBySwitching(
        {
          yieldId: integration.id,
          balanceId: null,
          pendingaction: "CLAIM_REWARDS",
          validator: null,
        },
        { from: first, to: second },
        Effect.succeed(integration),
        ({ address }) =>
          address === first.address ? Effect.succeed(claimable) : Effect.never
      );
      assert.strictEqual(before.length, 1);
      assert.include(before[0], "/pending-action/review");
      assert.deepStrictEqual(after, before);
    })
  );

  describe("on a link to a position", () => {
    const position = `/positions/${integration.id}/default`;
    /** The wallet starts on another network than the yield's. */
    const switchingNetwork = (
      opportunity: Effect.Effect<typeof integration, ApiReadError>
    ) =>
      ledBySwitching(
        {
          yieldId: integration.id,
          balanceId: "default",
          pendingaction: null,
          validator: null,
        },
        {
          from: new WalletScopeKey({
            address: first.address,
            network: "polygon",
          }),
          to: first,
        },
        opportunity,
        () => Effect.never
      );

    it.effect("waits for the wallet to be on the yield's network", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          yield* switchingNetwork(Effect.succeed(integration)),
          { before: [], after: [position] }
        );
      })
    );

    it.effect("waits while the yield loads", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* switchingNetwork(Effect.never), {
          before: [],
          after: [],
        });
      })
    );

    it.effect("leads to the position when the yield can't be read", () =>
      Effect.gen(function* () {
        const { before } = yield* switchingNetwork(
          Effect.fail(unreachable("yield"))
        );
        assert.deepStrictEqual(before, [position]);
      })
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
            closedYield: false,
            wallet: walletScopeFromState(wallet.connection),
            ready: true,
          },
          slots: { pages: h.div("Pages") },
        }),
    });
    return Effect.gen(function* () {
      yield* HtmlPlay.make(
        Component.provide(
          Component.provide(LinkedLayout, [
            Wallet(wallet),
            yield* TestInstance,
          ]),
          DeepLinkCoordinator.layer
        ),
        {}
      );
      yield* flush;
      return history.entries().slice(1);
    }).pipe(
      Effect.provide(
        services(history, Effect.succeed(tronStaking), () =>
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

  describe("a link to a yield alone", () => {
    const held = (amountUsd: string, validator?: string) =>
      yieldBalanceFixture({
        address: first.address,
        amountUsd,
        ...(validator && {
          validator: yieldApiValidatorFixture({
            address: validator,
            name: validator,
          }),
        }),
      });
    /** Where it leads the wallet, which holds `balances` in the yield. */
    const linked = (
      closedYield: boolean,
      balances: ReadonlyArray<ReturnType<typeof yieldBalanceFixture>>,
      /** What the account the user then switches to holds, if they switch. */
      afterSwitch?: ReadonlyArray<ReturnType<typeof yieldBalanceFixture>>
    ) => {
      const history = Router.memoryHistory("/");
      const LinkedLayout = Html.component({
        name: "Layout",
        model: Schema.Struct({ switched: Schema.Boolean }),
        message: UiSchema.TaggedEnum({ SwitchedAccount: {} }),
      }).make({
        init: () => ({ switched: false }),
        update: { SwitchedAccount: ($) => $.evolve({ switched: true }) },
        view: (h, { switched }) =>
          DeepLinks(h, {
            key: "deep-links",
            props: {
              link: {
                yieldId: integration.id,
                balanceId: null,
                pendingaction: null,
                validator: null,
              },
              closedYield,
              wallet: switched ? second : first,
              ready: true,
            },
            slots: {
              pages: h.button
                .on("click", { _tag: "SwitchedAccount" })
                .children("Switch account"),
            },
          }),
      });
      return Effect.gen(function* () {
        const play = yield* HtmlPlay.make(
          Component.provide(
            Component.provide(LinkedLayout, [
              Wallet(walletShare(connectedWallet())),
              yield* TestInstance,
            ]),
            DeepLinkCoordinator.layer
          ),
          {}
        );
        yield* flush;
        if (afterSwitch) {
          yield* play.click(
            HtmlLocator.role("button", { name: "Switch account" })
          );
          yield* flush;
        }
        return history.entries().slice(1);
      }).pipe(
        Effect.provide(
          services(history, Effect.succeed(integration), ({ address }) =>
            Effect.succeed(
              Schema.decodeSync(EarnPosition)({
                yieldId: integration.id,
                balances: [
                  ...(address === first.address
                    ? balances
                    : (afterSwitch ?? [])),
                ],
              })
            )
          )
        ),
        Effect.scoped
      );
    };

    it.effect("opens the position held in one the host closes", () =>
      Effect.gen(function* () {
        const [only] = yield* linked(true, [held("10")]);
        assert.include(only, `${integration.id}/default`);

        // Of several, the one Manage lists first: here the most valuable.
        const [largest] = yield* linked(true, [
          held("10", "0xsmall"),
          held("90", "0xlarge"),
          held("50", "0xmiddle"),
        ]);
        assert.include(decodeURIComponent(largest ?? ""), "0xlarge");
      })
    );

    it.effect("stays on Earn without a position, or where it is open", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* linked(true, []), []);
        assert.deepStrictEqual(yield* linked(false, [held("10")]), []);
      })
    );

    it.effect(
      "waits for the wallet to be on the network of one the host closes",
      () =>
        Effect.gen(function* () {
          const switched = yield* ledBySwitching(
            {
              yieldId: integration.id,
              balanceId: null,
              pendingaction: null,
              validator: null,
            },
            {
              from: new WalletScopeKey({
                address: first.address,
                network: "polygon",
              }),
              to: first,
            },
            Effect.succeed(integration),
            ({ network }) =>
              Effect.succeed(
                Schema.decodeSync(EarnPosition)({
                  yieldId: integration.id,
                  balances: network === "ethereum" ? [held("10")] : [],
                })
              ),
            true
          );
          assert.deepStrictEqual(switched, {
            before: [],
            after: [`/positions/${integration.id}/default`],
          });
        })
    );

    it.effect("leads an account chosen later nowhere", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* linked(true, [], [held("10")]), []);
      })
    );
  });
});
