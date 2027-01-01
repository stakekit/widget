/**
 * The Yield Action Continuation (spec §5): an action Activity continues
 * runs through the same flow component, from the action's details to its
 * Steps and Complete, and finishes on Activity.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { ActionId } from "../../../src/domain/identity/identifiers.ts";
import { WalletKey } from "../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../src/features/widget-instance/index.ts";
import {
  YieldFlowMessage,
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import {
  completeView,
  stepsDetails,
  stepsSummary,
} from "../../../src/features/yield-transaction-flow/model/execution-view.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { walletScopeFromState } from "../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";
import { instanceShare } from "../../support/instance-share.ts";
import {
  ledgerLiveTron,
  otherTronWallet,
  tronAddress,
  tronStaking,
} from "../../support/tron-wallets.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import { owner, stake, subject } from "./fixtures.ts";

const actionId = ActionId.make("waiting-stake");
const params = { actionId };
const action = yieldApiActionFixture({
  id: actionId,
  yieldId: stake.id,
  status: "WAITING_FOR_NEXT",
});
const continuation = { action, yieldDto: stake, validators: [], owner };
const details = YieldFlowRoute.ActivityAction({ params });

describe("Yield Action Continuation", () => {
  it.effect("hands off the action itself and opens its Steps", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: details,
        owner,
        continuation,
      });
      assert.deepStrictEqual(s.model.intake, {
        _tag: "Continue",
        intake: continuation,
      });

      s.shared(WalletKey, walletShare(connectedWallet()))
        .send(YieldFlowMessage.PressedContinue())
        .expectExact(Router.Push);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: YieldFlowRoute.ActivityActionSteps({ params }),
      });
      assert.deepStrictEqual(s.model.handoff, {
        _tag: "Waiting",
        id: 0,
      });
      assert.deepStrictEqual(s.model.source, {
        _tag: "Action",
        action,
        previewedAt: null,
      });
      assert.strictEqual(s.model.subject?.yieldDto, stake);
      s.resolve(Router.Push, "navigated");

      // A second press waits for the Handoff it holds.
      s.send(YieldFlowMessage.PressedContinue()).expectNone();
    })
  );

  it.effect("hands off no action paid to another address", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: details,
        owner,
        continuation: {
          ...continuation,
          action: {
            ...action,
            rawArguments: {
              amount: "1",
              receiverAddress: "0x00000000000000000000000000000000000000A2",
            },
          },
        },
      });

      s.send(YieldFlowMessage.PressedContinue()).expectNone();
      assert.isNull(s.model.handoff);
    })
  );

  it.effect("stays on the details of an action it can't continue", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: details,
        owner,
        continuation: null,
      });
      s.expectNone();
      assert.isNull(s.model.intake);
    })
  );
});

describe("Continuing a Tron action", () => {
  type Step = NonNullable<Parameters<typeof yieldApiTransactionFixture>[0]>;

  /** The payload the API builds for a vote. */
  const votes = (...counts: ReadonlyArray<number>) =>
    JSON.stringify({
      raw_data: {
        contract: [
          {
            parameter: {
              value: {
                votes: counts.map((vote_count) => ({
                  vote_address: "41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442",
                  vote_count,
                })),
              },
            },
            type: "VoteWitnessContract",
          },
        ],
      },
    });

  /** An action of 100 TRX whose first step confirmed, with `step` next. */
  const waiting = (type: "REVOTE" | "STAKE" | "UNSTAKE", step: Step) =>
    yieldApiActionFixture({
      id: actionId,
      address: tronAddress,
      yieldId: tronStaking.id,
      type,
      status: "WAITING_FOR_NEXT",
      amount: "100",
      transactions: [
        yieldApiTransactionFixture({
          id: "t1",
          network: "tron",
          type: type === "UNSTAKE" ? "UNDELEGATE_ENERGY" : "FREEZE_ENERGY",
          status: "CONFIRMED",
          stepIndex: 0,
        }),
        yieldApiTransactionFixture({
          id: "t2",
          network: "tron",
          stepIndex: 1,
          ...step,
        }),
      ],
    });

  const tronProps = (continued: typeof action) => ({
    route: details,
    owner: walletScopeFromState(ledgerLiveTron.connection),
    continuation: {
      action: continued,
      yieldDto: tronStaking,
      validators: [],
      owner: walletScopeFromState(ledgerLiveTron.connection)!,
    },
  });

  const continueButton = HtmlLocator.role("button", { name: "Continue" });
  const refused = Locator.text(
    "This action can't continue in Ledger Live yet. You can manage this position with the same account in another wallet app."
  );
  const shown = (wallet: typeof ledgerLiveTron, continued: typeof action) =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(YieldFlowNoDeps, tronProps(continued));
      return s
        .shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, wallet);
    });

  it.effect.each([
    [
      "a vote on top of an earlier stake",
      waiting("STAKE", {
        type: "VOTE",
        unsignedTransaction: votes(5050, 5050),
      }),
    ],
    ["a vote without its payload", waiting("STAKE", { type: "VOTE" })],
    ["an unstake", waiting("UNSTAKE", { type: "UNFREEZE_ENERGY" })],
    [
      "an old unstake for energy",
      waiting("UNSTAKE", { type: "UNFREEZE_LEGACY_ENERGY" }),
    ],
  ] as const)("leads nowhere in Ledger Live for %s", ([, continued]) =>
    Effect.gen(function* () {
      (yield* shown(ledgerLiveTron, continued))
        .expect(refused)
        .toExist()
        .expect(continueButton)
        .toBeAbsent();
      const s = yield* Story.make(YieldFlowNoDeps, tronProps(continued));
      s.shared(WalletKey, ledgerLiveTron)
        .send(YieldFlowMessage.PressedContinue())
        .expectNone();
      assert.isNull(s.model.handoff);

      (yield* shown(otherTronWallet, continued))
        .expect(continueButton)
        .toExist()
        .expect(refused)
        .toBeAbsent();
    })
  );

  it.effect.each([
    [
      "a first stake's vote",
      waiting("STAKE", { type: "VOTE", unsignedTransaction: votes(50, 50) }),
    ],
    [
      "a revote",
      waiting("REVOTE", { type: "VOTE", unsignedTransaction: votes(100) }),
    ],
    [
      "an old unstake for bandwidth",
      waiting("UNSTAKE", { type: "UNFREEZE_LEGACY_BANDWIDTH" }),
    ],
    [
      "a sent step still to confirm",
      waiting("UNSTAKE", { type: "UNFREEZE_ENERGY", status: "BROADCASTED" }),
    ],
  ] as const)("continues %s in Ledger Live", ([, continued]) =>
    Effect.gen(function* () {
      (yield* shown(ledgerLiveTron, continued))
        .expect(continueButton)
        .toExist()
        .expect(refused)
        .toBeAbsent();
    })
  );
});

describe("A continued action's Complete", () => {
  const { t } = standaloneTranslator();
  const view = (continued: typeof action) =>
    completeView({
      flow: {
        _tag: "Continue",
        intake: { ...continuation, action: continued },
      },
      subject,
      transactions: [],
      completedAt: DateTime.makeUnsafe("2026-01-01T00:00:00Z"),
      now: null,
      timeZone: DateTime.zoneMakeLocal(),
      position: null,
      t,
      locale: "en",
      tokenLogo: (token) => ({ name: token.symbol }),
    });

  it("reports a continued deposit as staked, in the token it put in", () => {
    const { title } = view(
      yieldApiActionFixture({ yieldId: stake.id, amount: "1.5" })
    );
    assert.match(title, /1\.5 ETH/);
  });

  it.each([
    {
      name: "names no amount",
      encrypted: {},
      heading: "Claim ETH",
      amounts: [],
    },
    {
      name: "keeps its amount encrypted",
      encrypted: { encryptedAmount: `0x${"ab".repeat(32)}` },
      heading: "Claim Hidden",
      amounts: ["Hidden"],
    },
  ])("shows no zero for an action that $name", (example) => {
    const claim = yieldApiActionFixture({
      yieldId: stake.id,
      amount: null,
      ...example.encrypted,
      intent: "manage",
      type: "CLAIM_REWARDS",
    });
    const flow = {
      _tag: "Continue",
      intake: { ...continuation, action: claim },
    } as const;
    const presentation = { flow, subject, t, locale: "en" };

    assert.strictEqual(
      stepsSummary({
        ...presentation,
        tokenLogo: (token) => ({ name: token.symbol }),
      }).title,
      example.heading
    );
    assert.deepStrictEqual(
      stepsDetails({
        ...presentation,
        source: { _tag: "Action", action: claim, previewedAt: null },
        hideGasFee: false,
      }).flatMap(({ testId, value }) =>
        testId === "steps-details-amount" ? [value] : []
      ),
      example.amounts
    );
    assert.notMatch(view(claim).title, /\d/);
  });

  it("reports a continued exit as unstaked", () => {
    const { title } = view(
      yieldApiActionFixture({
        yieldId: stake.id,
        amount: "2",
        type: "UNSTAKE",
        intent: "exit",
      })
    );
    assert.match(title, /unstaked/i);
  });
});
