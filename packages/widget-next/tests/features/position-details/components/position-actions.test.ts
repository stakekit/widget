import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component, Route, Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { EarnPosition } from "#legacy/domain/earn/balance.ts";
import { EarnValidator } from "#legacy/domain/earn/validator.ts";
import { BalanceDataKey } from "#legacy/domain/portfolio/positions.ts";

import {
  PositionActions,
  PositionActionsMessage as Msg,
} from "../../../../src/features/position-details/components/position-actions.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { yieldRoutes } from "../../../../src/services/navigation/routes.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

/** A staking yield whose exit and entry take a typed amount. */
const stakingYield = yieldApiYieldFixture({
  id: "ethereum-eth-lido-staking",
  mechanics: {
    ...yieldApiYieldDtoFixture().mechanics,
    arguments: {
      enter: {
        fields: [
          { name: "amount", label: "Amount", required: true, type: "string" },
        ],
      },
      exit: {
        fields: [
          { name: "amount", label: "Amount", required: true, type: "string" },
        ],
      },
    },
  },
});
/** The yield, its validators chosen per position. */
const validatorYield = yieldApiYieldFixture({
  id: "ethereum-eth-lido-staking",
  mechanics: {
    ...yieldApiYieldDtoFixture().mechanics,
    requiresValidatorSelection: true,
  },
});

const jailedValidator = yieldApiValidatorFixture({
  address: "0x1111111111111111111111111111111111111111",
  name: "Chainflow",
  status: "jailed",
});
const jailed = Schema.decodeSync(EarnValidator)(jailedValidator);
const everstake = Schema.decodeSync(EarnValidator)(
  yieldApiValidatorFixture({
    address: "0x2222222222222222222222222222222222222222",
    name: "Everstake",
    preferred: true,
  })
);

const token = stakingYield.token;

/** Two ETH staked, with rewards to claim. */
const claimablePosition = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({ amount: "2", amountUsd: "5", token, type: "active" }),
    yieldBalanceFixture({
      amount: "0.1",
      amountUsd: "0.2",
      token,
      type: "claimable",
      pendingActions: [
        { intent: "manage", passthrough: "claim", type: "CLAIM_REWARDS" },
      ],
    }),
  ],
  outputTokenBalance: null,
  yieldId: stakingYield.id,
});

/** A stake with a jailed validator, offering to move it to another. */
const jailedPosition = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({
      amount: "1",
      amountUsd: "2",
      token,
      type: "active",
      validator: jailedValidator,
      pendingActions: [
        {
          intent: "manage",
          passthrough: "redelegate",
          type: "RESTAKE",
          arguments: {
            fields: [
              {
                name: "validatorAddress",
                label: "Validator",
                type: "address",
                required: true,
              },
            ],
          },
        },
      ],
    }),
  ],
  outputTokenBalance: null,
  yieldId: validatorYield.id,
});

const props: Component.Props<typeof PositionActions> = {
  integrationId: stakingYield.id,
  balanceId: "default",
  now: null,
  selectValidator: null,
  revealing: false,
  revealFailed: false,
};

const jailedProps: Component.Props<typeof PositionActions> = {
  ...props,
  balanceId: BalanceDataKey.make(`validator::${jailed.address}`),
};

/** The actions with a connected wallet, the position loaded. */
const actions = (
  input: Component.Props<typeof PositionActions>,
  integration: typeof stakingYield,
  position: typeof claimablePosition
) =>
  Effect.gen(function* () {
    const s = yield* Story.make(PositionActions, input);
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare(connectedWallet()))
      .loaded("opportunity", integration)
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("handles", new Map())
      .loaded("positions", { items: [position] })
      .keepPending("prices")
      .keepPending("rewardsSummary")
      .keepPending("tokenBalances")
      .keepPending("enterPrices");
  });

/** The Reviews the actions lead to. */
const isReviewRoute = Schema.is(
  Route.union({
    PositionManageReview: yieldRoutes.PositionManageReview,
    PositionExitReview: yieldRoutes.PositionExitReview,
  })
);

/** The Review the last pending push leads to. */
const pushed = (
  s: Readonly<{
    pending: ReadonlyArray<{ command: { name: string; args: unknown } }>;
  }>
) => {
  const args = s.pending.findLast(
    ({ command }) => command.name === "effect/ui/Router/Push"
  )?.command.args;
  return typeof args === "object" &&
    args !== null &&
    "route" in args &&
    isReviewRoute(args.route)
    ? args.route
    : undefined;
};

/** The Manage intake the last pending push hands its Review. */
const manageIntake = (s: Parameters<typeof pushed>[0]) => {
  const route = pushed(s);
  return route?._tag === "PositionManageReview"
    ? route.search.intake
    : undefined;
};

describe("PositionActions", () => {
  it.effect(
    "runs a claim straight to its Review, its intake in the search",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(props, stakingYield, claimablePosition);
        s.send(Msg.PressedPendingAction({ offerId: "CLAIM_REWARDS-claim" }));
        assert.deepStrictEqual(pushed(s)?.params, {
          integrationId: stakingYield.id,
          balanceId: "default",
        });
        const intake = manageIntake(s);
        assert.strictEqual(intake?.balanceType, "claimable");
        assert.strictEqual(intake?.request.action, "CLAIM_REWARDS");
        assert.strictEqual(intake?.network, "ethereum");
        s.expectExact(TrackEvent, Router.Push)
          .resolve(TrackEvent, Component.noop)
          .resolve(Router.Push, "navigated");
      })
  );

  it.effect(
    "opens the validators of a move, leaving out the one it leaves, and reviews one move however often a validator is chosen",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(jailedProps, validatorYield, jailedPosition);
        s.keepPending("exitFee").send(
          Msg.PressedPendingAction({ offerId: "RESTAKE-redelegate" })
        );
        assert.deepStrictEqual(s.model.selection?.excluded, [jailed.key]);
        assert.deepStrictEqual(s.model.selection?.chosen, []);
        s.expectExact(TrackEvent)
          .resolve(TrackEvent, Component.noop)
          .loaded("validators", [{ items: [jailed, everstake], next: null }])
          .send(Msg.ChoseValidator({ key: everstake.key }));
        const intake = manageIntake(s);
        assert.deepStrictEqual(intake?.redelegatesTo, [everstake.address]);
        assert.deepStrictEqual(intake?.validatorAddresses, [jailed.address]);
        // The selection stays open until Review replaces the page, and
        // starts nothing more meanwhile.
        s.expectExact(TrackEvent, Router.Push)
          .resolve(TrackEvent, Component.noop)
          .resolve(Router.Push, "navigated")
          .send(Msg.ChoseValidator({ key: everstake.key }))
          .expectNone();
        assert.isTrue(s.model.starting);
        assert.isNotNull(s.model.selection);
      })
  );

  it.effect(
    "opens a deep-linked selection over the page, until it is closed",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(
          { ...jailedProps, selectValidator: "RESTAKE" },
          validatorYield,
          jailedPosition
        );
        // The selection reads its validators as soon as it shows.
        s.keepPending("exitFee")
          .loaded("validators", [{ items: [everstake], next: null }])
          .send(Msg.ClosedValidators());
        assert.isTrue(s.model.explicit);
        assert.isNull(s.model.selection);
      })
  );

  it.effect(
    "exits with the typed amount, an unusable amount only marking the form",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(props, stakingYield, claimablePosition);
        s.send(Msg.ChangedExitAmount({ value: "0" })).send(Msg.PressedExit());
        assert.isTrue(s.model.exit.submitted);
        s.expectNone()
          .send(Msg.ChangedExitAmount({ value: "1.5" }))
          .keepPending("exitFee")
          .send(Msg.PressedExit());
        const route = pushed(s);
        assert.deepStrictEqual(
          route?._tag === "PositionExitReview"
            ? route.search.intake?.request.arguments
            : undefined,
          { amount: "1.5" }
        );
        s.expectExact(Router.Push).resolve(Router.Push, "navigated");
      })
  );

  it.effect("fills the exit with the most it allows on Max", () =>
    Effect.gen(function* () {
      const s = yield* actions(props, stakingYield, claimablePosition);
      s.send(Msg.PressedExitMax())
        .keepPending("exitFee")
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
      assert.isTrue(s.model.exit.useMax);
    })
  );

  it.effect("switches between the exit and entering further", () =>
    Effect.gen(function* () {
      const s = yield* actions(props, stakingYield, claimablePosition);
      s.send(Msg.SelectedAction({ action: "enter" }));
      assert.strictEqual(s.model.chosen, "enter");
    })
  );

  it.effect("asks the page to reveal a confidential position", () =>
    Effect.gen(function* () {
      const s = yield* actions(props, stakingYield, claimablePosition);
      s.send(Msg.PressedReveal()).emitted({ _tag: "PressedReveal" });
    })
  );
});
