/**
 * The Yield Action Continuation (spec §5): an action Activity continues
 * runs through the same flow component, from the action's details to its
 * Steps and Complete, and finishes on Activity.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { ActionId } from "../../../src/domain/identity/identifiers.ts";
import { WalletKey } from "../../../src/features/wallet/views.ts";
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
import { yieldApiActionFixture } from "../../fixtures/index.ts";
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
