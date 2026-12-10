/**
 * The Yield Action Continuation (spec §5): an action Activity continues
 * runs through the same flow component, from the action's details to its
 * Steps and Complete, and finishes on Activity.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { ActionId } from "../../../src/domain/identity/identifiers.ts";
import { WorkflowStateSchema } from "../../../src/features/yield-transaction-flow/components/execution-schemas.ts";
import {
  FinishFlow,
  YieldFlowMessage,
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { completeView } from "../../../src/features/yield-transaction-flow/model/execution-view.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { yieldApiActionFixture } from "../../fixtures/index.ts";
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

      s.send(YieldFlowMessage.PressedContinue()).expectExact(Router.Push);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: YieldFlowRoute.ActivityActionSteps({ params }),
      });
      assert.deepStrictEqual(s.model.handoff, {
        _tag: "Waiting",
        id: 0,
        source: { _tag: "Action", action },
      });
      assert.strictEqual(s.model.subject?.yieldDto, stake);
      s.resolve(Router.Push, "navigated");

      // A second press waits for the Handoff it holds.
      s.send(YieldFlowMessage.PressedContinue()).expectNone();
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

  it.effect("goes back to the action's details from an ended Steps", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: YieldFlowRoute.ActivityActionSteps({ params }),
        owner,
      });
      s.expectExact(Router.Replace);
      assert.deepStrictEqual(s.pending[0]?.command.args, { route: details });
      s.resolve(Router.Replace, "navigated");
    })
  );

  it.effect("finishes on Activity, back through its Review and Steps", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: YieldFlowRoute.ActivityActionComplete({ params }),
        owner,
      });
      s.resolve(Router.Replace, "navigated");

      s.send(YieldFlowMessage.FinishedFlow()).expectExact(FinishFlow);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        finish: YieldFlowRoute.Activity(),
        depth: 2,
      });
      s.resolve(FinishFlow, "navigated");
    })
  );
});

/** A finished workflow with no transaction to link. */
const noTransactions = Schema.decodeUnknownSync(WorkflowStateSchema)({
  _tag: "Completed",
  context: { batches: [] },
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
      state: noTransactions,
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
