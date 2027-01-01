/**
 * The Yield flow's Execution scenarios from the transaction-flow lifetimes
 * prototype (spec §5), and the old `yield-flow-navigation` cases: Plays of
 * the flow under a memory Router with the real Transaction Workflow service
 * and a wallet whose answers each scenario scripts.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Deferred, Effect } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import { TransactionHash } from "../../../src/domain/identity/identifiers.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import type { HostInput } from "../../../src/services/config/host-configuration.ts";
import { decliningHostWallet } from "../../support/host-wallet.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { owner, previewedAction } from "./fixtures.ts";
import {
  app,
  cancelled,
  complete,
  confirm,
  proposed,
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
 * with `answers` (`scriptedWorkflows`), in a widget `host` configures.
 */
const withWorkflows = Effect.fn("withWorkflows")(function* (
  answers: ReadonlyArray<WalletAnswer>,
  action: YieldAction = previewedAction(),
  {
    host = {},
    confirms = true,
  }: Readonly<{ host?: Omit<HostInput, "apiKey">; confirms?: boolean }> = {}
) {
  const workflows = yield* scriptedWorkflows(answers, owner, { confirms });
  return {
    ...workflows,
    /**
     * The flow, previewing `action` at once: Earn → Stake → Review →
     * Confirm.
     */
    stakeAndConfirm: Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key", ...host });
      const play = yield* HtmlPlay.make(
        app(
          PreviewYieldAction.toLayer(() =>
            Effect.map(DateTime.now, (previewedAt) => ({
              _tag: "Previewed" as const,
              action,
              previewedAt,
            }))
          ),
          seed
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
    "leaving an open wallet request asks first, ends on Earn, and holds a late hash",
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
          yield* play.expect(cancel).toBeAbsent();

          // Back while the wallet holds the request: blocked, and asked.
          history.go(-1);
          yield* play
            .expect(leaveDialog)
            .toHaveText(/still open in your wallet and can still be approved/);
          yield* play.expect(steps).toHaveCount(1);
          yield* play.click(inDialog("Stay"));
          yield* play.expect(leaveDialog).toBeAbsent();
          yield* play.expect(steps).toHaveCount(1);

          // Back again, and leave: the Execution ends on Earn, never on a
          // Review that could ask for a second transaction.
          history.go(-1);
          yield* play.click(inDialog("Leave"));
          yield* play.expect(stakeButton).toHaveCount(1);
          yield* play.expect(confirm).toBeAbsent();
          yield* TestHost.settle;
          assert.strictEqual(history.index(), 0);
          assert.strictEqual(yield* flow.ended, 1);

          // The wallet answers after the Execution ended: the service holds
          // the hash; nothing in the flow starts again.
          yield* Deferred.succeed(answer, undefined);
          yield* TestHost.settle;
          yield* TestClock.adjust("1 second");
          assert.deepStrictEqual(yield* flow.heldHashes, ["0xheld"]);
          assert.deepStrictEqual(yield* flow.requests, ["transaction-0"]);
          assert.strictEqual(yield* flow.started, 1);
        })
      )
  );

  it.effect(
    "waits for a Safe's owners, says so once, and follows the proposal on Retry",
    () =>
      scenario(() =>
        Effect.gen(function* () {
          const approved = yield* Deferred.make<void>();
          const flow = yield* withWorkflows([
            proposed,
            Deferred.await(approved).pipe(Effect.andThen(broadcast("0xsafe"))),
          ]);
          const play = yield* flow.stakeAndConfirm;
          const announced = Locator.and(
            HtmlLocator.role("status"),
            Locator.text(
              "Step 1 of 2 · Approval. In progress. Waiting for the Safe's owners to approve",
              { exact: false }
            )
          );
          yield* play.expect(announced).toHaveCount(1);
          yield* play.expect(retry).toHaveCount(1);
          yield* play.expect(cancel).toBeAbsent();

          // Looking again asks the user for nothing, so nothing new is said.
          yield* play.click(retry);
          yield* play.expect(announced).toHaveCount(1);
          yield* play
            .expect(Locator.testId("flow-steps-signature-prompt"))
            .toBeAbsent();
          yield* play.expect(cancel).toBeAbsent();

          yield* Deferred.succeed(approved, undefined);
          yield* play.expect(complete).toHaveCount(1);
          assert.strictEqual(yield* flow.started, 1);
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
          yield* play.expect(stakeButton).toHaveCount(1);
          yield* play.expect(confirm).toBeAbsent();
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

  it.effect.each([
    ["shows", false],
    ["leaves out", true],
  ] as const)(
    "%s the estimated gas, as Review does with hideGasFee %s",
    ([, hideGasFee]) =>
      scenario(() =>
        Effect.gen(function* () {
          const flow = yield* withWorkflows([Effect.never], undefined, {
            host: { hideGasFee },
          });
          const play = yield* flow.stakeAndConfirm;
          yield* play
            .expect(Locator.testId("flow-steps-details"))
            .toHaveCount(1);
          yield* play
            .expect(Locator.testId("steps-details-gas"))
            .toHaveCount(hideGasFee ? 0 : 1);
        })
      )
  );

  it.effect("says approvals wait in a host's wallet until it answers", () =>
    scenario(() =>
      Effect.gen(function* () {
        const answer = yield* Deferred.make<void>();
        const flow = yield* withWorkflows(
          [Deferred.await(answer).pipe(Effect.andThen(broadcast("0xsent")))],
          undefined,
          {
            confirms: false,
            host: {
              externalProviders: {
                type: "generic",
                currentAddress: owner.address,
                provider: {
                  ...decliningHostWallet,
                  getTransactionStatus: async () => ({ status: "pending" }),
                },
              },
            },
          }
        );
        const play = yield* flow.stakeAndConfirm;
        const notice = Locator.text("Approvals happen in your wallet");
        yield* play.expect(notice).toHaveCount(1);

        // It sent the transaction itself: no request waits for anybody.
        yield* Deferred.succeed(answer, undefined);
        yield* play.expect(notice).toBeAbsent();
        yield* play.expect(steps).toHaveCount(1);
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

        // Review starts clean: confirming again hands off a new Execution.
        yield* play.expect(confirm).toBeDisabled(false);
        yield* play.click(confirm);
        yield* play.expect(complete).toHaveCount(1);
        assert.strictEqual(yield* flow.started, 2);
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
