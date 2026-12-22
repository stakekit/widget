/**
 * The Yield flow's Execution scenarios from the transaction-flow lifetimes
 * prototype (spec §5), and the old `yield-flow-navigation` cases: Plays of
 * the flow under a memory Router with the real Transaction Workflow service
 * and a wallet whose answers each scenario scripts.
 */
import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect, Ref } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import { TransactionHash } from "../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import {
  claimFlow,
  exitFlow,
  owner,
  previewedAction,
  stake,
} from "./fixtures.ts";
import {
  app,
  cancelled,
  complete,
  confirm,
  heldByHost,
  review,
  scenario,
  scriptedWorkflows,
  stakeButton,
  steps,
  type WalletAnswer,
} from "./flow-harness.ts";

/** A wallet's broadcast of the transaction it signed, under `hash`. */
const broadcast = (hash: string): WalletAnswer =>
  Effect.succeed({ broadcasted: true, signedTx: TransactionHash.make(hash) });

/**
 * The flow over the real Transaction Workflow service, the wallet answering
 * with `answers` (`scriptedWorkflows`), started from `start`'s Review.
 */
const withWorkflows = Effect.fn("withWorkflows")(function* (
  answers: ReadonlyArray<WalletAnswer>,
  action: YieldAction = previewedAction(),
  {
    start = review,
    placement = "page",
    confirms = true,
  }: Readonly<{
    start?: YieldFlowRoute;
    placement?: "page" | "pane";
    confirms?: boolean;
  }> = {}
) {
  const workflows = yield* scriptedWorkflows(answers, owner, { confirms });
  const previewed = yield* Ref.make(0);
  return {
    ...workflows,
    /** How many times Review previewed the action. */
    previewed: Ref.get(previewed),
    /**
     * The flow, previewing `action` at once: Earn → Stake → Review →
     * Confirm.
     */
    stakeAndConfirm: Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const play = yield* HtmlPlay.make(
        app(
          PreviewYieldAction.toLayer(() =>
            Ref.update(previewed, (count) => count + 1).pipe(
              Effect.as({ _tag: "Previewed" as const, action })
            )
          ),
          seed,
          start,
          placement
        ),
        Router.props(YieldFlowRoute)
      );
      yield* play.click(stakeButton);
      yield* play.expect(confirm).toBeDisabled(false);
      yield* play.click(confirm);
      return play;
    }).pipe(Effect.provide(workflows.services)),
  } as const;
});

const leaveDialog = HtmlLocator.role("alertdialog");
const inDialog = (name: string) =>
  Locator.inside(leaveDialog, HtmlLocator.role("button", { name }));
const retry = HtmlLocator.role("button", { name: "Try again" });
const cancel = HtmlLocator.role("button", { name: "Cancel" });
const done = HtmlLocator.role("button", { name: "Done" });

describe("Yield flow Execution", () => {
  it.effect("runs one workflow from Steps into Complete", () =>
    scenario((history) =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([]);
        const play = yield* flow.stakeAndConfirm;

        yield* play.expect(complete).toHaveCount(1);
        assert.deepStrictEqual(yield* flow.requests, [
          "transaction-0",
          "transaction-1",
        ]);
        assert.strictEqual(yield* flow.started, 1);
        // Steps was replaced by Complete on the same Execution.
        assert.deepStrictEqual(history.entries(), [
          "/",
          YieldFlowRoute.print(review),
          "/complete",
        ]);
      })
    )
  );

  it.effect("finishes on Earn, and Back into the ended flow leaves it", () =>
    scenario((history) =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([]);
        const play = yield* flow.stakeAndConfirm;
        yield* play.expect(complete).toHaveCount(1);

        yield* play.click(done);
        yield* play.expect(stakeButton).toHaveCount(1);

        // Done went back to Earn's entry; Forward into the ended Complete
        // finds nothing to show, so Earn.
        history.go(2);
        yield* play.expect(stakeButton).toHaveCount(1);
        yield* play.expect(complete).toBeAbsent();
        assert.strictEqual(yield* flow.started, 1);
      })
    )
  );

  it.effect("goes on to Earn on Back from Complete, never to a Review", () =>
    scenario(() =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([]);
        const play = yield* flow.stakeAndConfirm;
        yield* play.expect(complete).toHaveCount(1);

        yield* Router.Back.make().effect;
        yield* play.expect(stakeButton).toHaveCount(1);
        yield* play.expect(confirm).toBeAbsent();
        assert.strictEqual(yield* flow.started, 1);
      })
    )
  );

  it.effect("admits Complete once every transaction was skipped", () =>
    scenario(() =>
      Effect.gen(function* () {
        const action = previewedAction();
        const flow = yield* withWorkflows([], {
          ...action,
          transactions: action.transactions.map((transaction) => ({
            ...transaction,
            status: "SKIPPED" as const,
          })),
        });
        const play = yield* flow.stakeAndConfirm;

        yield* play.expect(complete).toHaveCount(1);
        assert.deepStrictEqual(yield* flow.requests, []);
      })
    )
  );

  it.effect(
    "leaving a guarded Execution asks first; leaving ends it and a late hash is held",
    () =>
      scenario((history) =>
        Effect.gen(function* () {
          const answer = yield* Deferred.make<void>();
          const flow = yield* withWorkflows([
            Deferred.await(answer).pipe(Effect.andThen(broadcast("0xheld"))),
          ]);
          const play = yield* flow.stakeAndConfirm;
          yield* play.expect(steps).toHaveCount(1);
          yield* TestHost.settle;
          assert.deepStrictEqual(yield* flow.requests, ["transaction-0"]);

          // Back while the wallet holds the request: blocked, and asked.
          history.go(-1);
          yield* play.expect(leaveDialog).toHaveCount(1);
          yield* play.expect(steps).toHaveCount(1);
          yield* play.click(inDialog("Stay"));
          yield* play.expect(leaveDialog).toBeAbsent();
          yield* play.expect(steps).toHaveCount(1);

          // Back again, and leave: the Execution ends.
          history.go(-1);
          yield* play.click(inDialog("Leave"));
          yield* play.expect(confirm).toHaveCount(1);
          yield* TestHost.settle;
          assert.strictEqual(yield* flow.ended, 1);

          // The wallet answers after the Execution ended: the service holds
          // the hash; nothing in the flow starts again.
          yield* Deferred.succeed(answer, undefined);
          yield* TestHost.settle;
          yield* TestClock.adjust("1 second");
          assert.deepStrictEqual(yield* flow.heldHashes, ["0xheld"]);
          assert.strictEqual(yield* flow.started, 1);

          // Review starts clean: confirming again hands off a new Execution.
          yield* play.expect(confirm).toBeDisabled(false);
          yield* play.click(confirm);
          yield* play.expect(complete).toHaveCount(1);
          assert.strictEqual(yield* flow.started, 2);
        })
      )
  );

  it.effect(
    "drops a held question once the wallet declines, and asks anew after Retry",
    () =>
      scenario((history) =>
        Effect.gen(function* () {
          const declined = yield* Deferred.make<void>();
          const flow = yield* withWorkflows([
            Deferred.await(declined).pipe(Effect.andThen(cancelled)),
            Effect.never,
          ]);
          const play = yield* flow.stakeAndConfirm;
          yield* play.expect(steps).toHaveCount(1);
          yield* TestHost.settle;

          history.go(-1);
          yield* play.expect(leaveDialog).toHaveCount(1);

          // Nothing was signed, so the question no longer applies.
          yield* Deferred.succeed(declined, undefined);
          yield* play.expect(leaveDialog).toBeAbsent();
          yield* play.expect(steps).toHaveCount(1);

          yield* play.click(retry);
          yield* TestHost.settle;
          assert.deepStrictEqual(yield* flow.requests, [
            "transaction-0",
            "transaction-0",
          ]);
          yield* play.expect(leaveDialog).toBeAbsent();

          // A new navigation asks again, and Leave carries that one out.
          history.go(-1);
          yield* play.click(inDialog("Leave"));
          yield* play.expect(confirm).toHaveCount(1);
        })
      )
  );

  it.effect("asks to approve the transaction in the named wallet", () =>
    scenario(() =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([Effect.never]);
        const play = yield* flow.stakeAndConfirm;
        yield* play
          .expect(Locator.testId("flow-steps-signature-prompt"))
          .toHaveText(/transaction in Mock Connector/);
      })
    )
  );

  it.effect("an unguarded Execution ends on Back without asking", () =>
    scenario((history) =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([cancelled]);
        const play = yield* flow.stakeAndConfirm;
        yield* play.expect(retry).toHaveCount(1);

        history.go(-1);
        yield* play.expect(confirm).toHaveCount(1);
        yield* play.expect(leaveDialog).toBeAbsent();
        yield* TestHost.settle;
        assert.strictEqual(yield* flow.ended, 1);
      })
    )
  );

  it.effect("Cancel leaves an unguarded Execution for Review", () =>
    scenario(() =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([cancelled]);
        const play = yield* flow.stakeAndConfirm;
        yield* play.expect(retry).toHaveCount(1);

        yield* play.click(cancel);
        yield* play.expect(confirm).toHaveCount(1);
        yield* play.expect(leaveDialog).toBeAbsent();
        yield* TestHost.settle;
        assert.strictEqual(yield* flow.ended, 1);
      })
    )
  );

  it.effect("a cancelled signature retries inside the same Execution", () =>
    scenario(() =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([cancelled]);
        const play = yield* flow.stakeAndConfirm;
        yield* play.expect(retry).toHaveCount(1);

        yield* play.click(retry);
        yield* play.expect(complete).toHaveCount(1);
        assert.deepStrictEqual(yield* flow.requests, [
          "transaction-0",
          "transaction-0",
          "transaction-1",
        ]);
        assert.strictEqual(yield* flow.started, 1);
      })
    )
  );
});

const params = {
  integrationId: stake.id,
  balanceId: BalanceDataKey.make("default"),
};
const position = YieldFlowRoute.PositionDetails({ params });

/** Each flow's Review, where it finishes, and where the flow is placed. */
const backCases = (
  [
    ["Earn's", review, YieldFlowRoute.Earn()],
    [
      "a position's Exit",
      YieldFlowRoute.PositionExitReview({
        params,
        search: { intake: exitFlow().intake },
      }),
      position,
    ],
    [
      "a position's Manage",
      YieldFlowRoute.PositionManageReview({
        params,
        search: { intake: claimFlow().intake },
      }),
      position,
    ],
  ] as const
).flatMap(([name, start, finish]) =>
  (["page", "pane"] as const).map(
    (placement) => [name, placement, { start, finish }] as const
  )
);

/** The page's or shell's own Back, which knows nothing of the flow. */
const headerBack = Router.Back.make().effect;

describe("Back from Steps, outside the flow's own controls", () => {
  it.effect.each(backCases)(
    "leaves %s broadcast transaction confirming, never for a Review (%s)",
    ([, placement, { start, finish }]) =>
      scenario((history) =>
        Effect.gen(function* () {
          const flow = yield* withWorkflows([broadcast("0xsent")], undefined, {
            start,
            placement,
            confirms: false,
          });
          const play = yield* flow.stakeAndConfirm;
          yield* play.expect(steps).toHaveCount(1);
          yield* TestHost.settle;

          yield* headerBack;
          yield* play.click(inDialog("Leave"));
          yield* play.expect(stakeButton).toHaveCount(1);
          yield* play.expect(confirm).toBeAbsent();
          yield* TestHost.settle;

          assert.strictEqual(history.index(), 0);
          assert.strictEqual(
            history.entries()[0],
            YieldFlowRoute.print(finish)
          );
          assert.deepStrictEqual(yield* flow.requests, ["transaction-0"]);
          assert.strictEqual(yield* flow.previewed, 1);
          assert.strictEqual(yield* flow.ended, 1);
        })
      )
  );

  it.effect.each(backCases)(
    "leaves %s request with the host unasked, never for a Review (%s)",
    ([, placement, { start, finish }]) =>
      scenario((history) =>
        Effect.gen(function* () {
          const flow = yield* withWorkflows([heldByHost], undefined, {
            start,
            placement,
          });
          const play = yield* flow.stakeAndConfirm;
          yield* TestHost.settle;
          yield* play
            .expect(steps)
            .toHaveText(/You can leave and continue from Activity/);

          yield* headerBack;
          yield* play.expect(stakeButton).toHaveCount(1);
          yield* play.expect(leaveDialog).toBeAbsent();
          yield* play.expect(confirm).toBeAbsent();
          yield* TestHost.settle;

          assert.strictEqual(history.index(), 0);
          assert.strictEqual(
            history.entries()[0],
            YieldFlowRoute.print(finish)
          );
          assert.deepStrictEqual(yield* flow.requests, ["transaction-0"]);
          assert.strictEqual(yield* flow.previewed, 1);
          assert.strictEqual(yield* flow.ended, 1);
        })
      )
  );

  it.effect("returns to Review while the wallet has sent nothing", () =>
    scenario((history) =>
      Effect.gen(function* () {
        const flow = yield* withWorkflows([Effect.never]);
        const play = yield* flow.stakeAndConfirm;
        yield* play.expect(steps).toHaveCount(1);
        yield* TestHost.settle;

        yield* headerBack;
        yield* play.click(inDialog("Leave"));
        yield* play.expect(confirm).toBeDisabled(false);
        assert.strictEqual(history.index(), 1);
      })
    )
  );
});
