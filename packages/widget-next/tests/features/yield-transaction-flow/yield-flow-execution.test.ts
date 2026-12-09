/**
 * The Yield flow's Execution scenarios from the transaction-flow lifetimes
 * prototype (spec §5), and the old `yield-flow-navigation` cases: Plays of
 * the flow under a memory Router with the real Transaction Workflow service
 * and a wallet whose answers each scenario scripts.
 */
import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect, Layer, Ref } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { YieldAction } from "#legacy/domain/earn/action-models.ts";
import {
  SignedTransactionPayload,
  TransactionHash,
} from "#legacy/domain/identity/identifiers.ts";
import { WalletRequestCancelledError } from "#legacy/services/wallet/wallet-errors.ts";
import type {
  WalletBroadcastResult,
  WalletSignedPayloadResult,
  WalletSignTransactionInput,
} from "#legacy/services/wallet/wallet-transactions.ts";

import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import {
  makeTransactionWorkflowKit,
  ownerWalletState,
} from "../../support/transaction-workflow.ts";
import { owner, previewedAction } from "./fixtures.ts";
import {
  app,
  complete,
  confirm,
  review,
  scenario,
  stakeButton,
  steps,
} from "./flow-harness.ts";

type WalletAnswer = Effect.Effect<
  WalletBroadcastResult | WalletSignedPayloadResult,
  WalletRequestCancelledError
>;

const signed: WalletAnswer = Effect.succeed({
  broadcasted: false,
  signedTx: SignedTransactionPayload.make("0xsigned"),
});

const cancelled: WalletAnswer = Effect.fail(
  new WalletRequestCancelledError({ operation: "transaction" })
);

/** A wallet's broadcast of the transaction it signed, under `hash`. */
const broadcast = (hash: string): WalletAnswer =>
  Effect.succeed({ broadcasted: true, signedTx: TransactionHash.make(hash) });

/**
 * The flow over the real Transaction Workflow service: the wallet answers
 * each request with the next of `answers` (signing once they run out), and
 * the API confirms every transaction. Records the wallet's requests, the
 * workflows started and ended, and the Held Hashes registered.
 */
const withWorkflows = Effect.fn("withWorkflows")(function* (
  answers: ReadonlyArray<WalletAnswer>,
  action: YieldAction = previewedAction()
) {
  const queued = yield* Ref.make(answers);
  const requests = yield* Ref.make<ReadonlyArray<string>>([]);
  const heldHashes = yield* Ref.make<ReadonlyArray<string>>([]);
  const kit = yield* makeTransactionWorkflowKit({
    wallet: ownerWalletState(owner),
    signing: {
      signTransaction: (input: WalletSignTransactionInput) =>
        Ref.update(requests, (ids) => [...ids, input.txMeta.txId]).pipe(
          Effect.andThen(
            Ref.modify(queued, ([next, ...rest]) => [next ?? signed, rest])
          ),
          Effect.flatten
        ),
    },
    yieldOperations: {
      submitSignedTransaction: () =>
        Effect.succeed({
          explorerUrl: null,
          hash: null,
          status: "BROADCASTED",
        } as never),
      submitTransactionHash: () =>
        Effect.succeed({
          explorerUrl: null,
          hash: null,
          status: "BROADCASTED",
        } as never),
      submitTransactionHashInBackground: ({ payload }) =>
        Ref.update(heldHashes, (hashes) => [...hashes, payload.hash]).pipe(
          Effect.as({
            explorerUrl: null,
            hash: payload.hash,
            status: "BROADCASTED",
          } as never)
        ),
      getTransactionStatus: () =>
        Effect.succeed({ explorerUrl: null, status: "CONFIRMED" } as never),
    },
  });
  const services = yield* Layer.build(
    TransactionExecutions.layer.pipe(Layer.provide(kit.layer))
  );
  const workflows = (
    tag: "TransactionWorkflowStarted" | "TransactionWorkflowEnded"
  ) =>
    Effect.map(
      kit.published,
      (events) => events.filter((event) => event._tag === tag).length
    );
  return {
    /**
     * The flow, previewing `action` at once: Earn → Stake → Review →
     * Confirm.
     */
    stakeAndConfirm: Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const play = yield* HtmlPlay.make(
        app(
          PreviewYieldAction.toLayer(() =>
            Effect.succeed({ _tag: "Previewed" as const, action })
          ),
          seed
        ),
        Router.props(YieldFlowRoute)
      );
      yield* play.click(stakeButton);
      yield* play.expect(confirm).toBeDisabled(false);
      yield* play.click(confirm);
      return play;
    }).pipe(Effect.provide(services)),
    requests: Ref.get(requests),
    heldHashes: Ref.get(heldHashes),
    started: workflows("TransactionWorkflowStarted"),
    ended: workflows("TransactionWorkflowEnded"),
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
