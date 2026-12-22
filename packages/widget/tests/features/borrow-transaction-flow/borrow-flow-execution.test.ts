/**
 * The Borrow flow end to end (spec §5): Plays from the Borrow page's form
 * through Review, Steps and Complete under a memory Router, with the real
 * Transaction Workflow service and a wallet and Borrow API each scenario
 * scripts.
 */
import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect, Schema } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Action } from "../../../src/domain/borrow/action.ts";
import { BorrowFlowRoute } from "../../../src/features/borrow-transaction-flow/components/borrow-flow.ts";
import { ApiRequestError } from "../../../src/services/api/resource-sources.ts";
import {
  borrowAmount,
  broadcast,
  cancelled,
  collateralAmount,
  complete,
  confirm,
  createdAction,
  enterAmounts,
  market,
  reviewBorrow,
  scenario,
  steps,
} from "./flow-harness.ts";

const retry = HtmlLocator.role("button", { name: "Try again" });
const cancel = HtmlLocator.role("button", { name: "Cancel" });
const done = HtmlLocator.role("button", { name: "Done" });

/** The form filled with a borrow against WETH. */
const fillForm = (
  play: Parameters<Parameters<typeof scenario>[2]>[0]["play"]
) =>
  Effect.gen(function* () {
    yield* play.type(collateralAmount, "1");
    yield* play.type(borrowAmount, "25");
    yield* play.expect(reviewBorrow).toBeDisabled(false);
  });

describe("Borrow flow", () => {
  it.effect("reviews the form's borrow, confirms it once and completes", () =>
    Effect.gen(function* () {
      const answered = yield* Deferred.make<void>();
      yield* scenario(
        [],
        {
          executeAction: () =>
            Deferred.await(answered).pipe(
              Effect.as(Schema.decodeSync(Action)(createdAction()))
            ),
        },
        ({ play, history, created, requests, started, tracked }) =>
          Effect.gen(function* () {
            yield* fillForm(play);
            yield* play.click(reviewBorrow);
            yield* play.expect(confirm).toHaveCount(1);
            assert.include(yield* tracked, "Borrow review clicked");

            // While the action is created, Confirm waits (the Session's
            // rule refusing a second confirmation is its Story's).
            yield* play.click(confirm);
            yield* play
              .expect(
                HtmlLocator.role("button", {
                  name: "Preparing your transactions",
                })
              )
              .toBeDisabled();
            yield* play
              .expect(
                HtmlLocator.role("heading", { name: "Estimated position" })
              )
              .toHaveCount(1);
            yield* play.expect(Locator.text("25 USDC")).toHaveCount(1);
            yield* Deferred.succeed(answered, undefined);
            yield* play.expect(complete).toHaveCount(1);
            yield* play
              .expect(HtmlLocator.role("heading", { name: "Borrow complete" }))
              .toHaveCount(1);
            yield* play
              .expect(
                HtmlLocator.role("link", { name: /View Borrow transaction/ })
              )
              .toHaveCount(1);

            assert.strictEqual(yield* created, 1);
            assert.deepStrictEqual(yield* requests, ["tx-1"]);
            assert.strictEqual(yield* started, 1);
            // Steps was replaced by Complete on the same Execution.
            assert.strictEqual(history.entries().at(-1), "/borrow/complete");
          })
      );
    })
  );

  it.effect(
    "replacing Review interrupts creation before the next confirmation",
    () =>
      Effect.gen(function* () {
        const interrupted = yield* Deferred.make<void>();
        yield* scenario(
          [],
          {
            executeAction: ({ args }) =>
              args.amount === "25"
                ? Effect.never.pipe(
                    Effect.onInterrupt(() =>
                      Deferred.succeed(interrupted, undefined).pipe(
                        Effect.asVoid
                      )
                    )
                  )
                : Effect.succeed(Schema.decodeSync(Action)(createdAction())),
          },
          ({ play, created, started }) =>
            Effect.gen(function* () {
              yield* fillForm(play);
              yield* play.click(reviewBorrow);
              yield* play.click(confirm);
              assert.strictEqual(yield* created, 1);

              const route = yield* Router.currentRoute(BorrowFlowRoute);
              if (
                route._tag !== "BorrowReview" ||
                route.search.intake === undefined
              ) {
                throw new Error("Expected a Borrow Review");
              }
              const { review, details } = route.search.intake;
              const { command, summary } = review;
              if (summary.action !== "borrowAndSupply") {
                throw new Error("Expected a borrow against new collateral");
              }
              yield* Router.replace(
                BorrowFlowRoute,
                BorrowFlowRoute.BorrowReview({
                  search: {
                    intake: {
                      details,
                      review: {
                        ...review,
                        command: {
                          ...command,
                          args: { ...command.args, amount: "50" },
                        },
                        summary: { ...summary, borrowAmount: "50" },
                      },
                    },
                  },
                })
              ).effect;

              yield* play.expect(Locator.text("50 USDC")).toHaveCount(1);
              yield* play.expect(confirm).toBeDisabled(false);
              yield* TestHost.settle;
              assert.isTrue(yield* Deferred.isDone(interrupted));
              assert.strictEqual(yield* started, 0);
              yield* play.click(confirm);
              yield* play.expect(complete).toHaveCount(1);
              assert.strictEqual(yield* created, 2);
              assert.strictEqual(yield* started, 1);
            })
        );
      })
  );

  it.effect("keeps the form across Review and back, then spends it", () =>
    scenario([], {}, ({ play, history }) =>
      Effect.gen(function* () {
        yield* fillForm(play);
        yield* play.click(reviewBorrow);
        yield* play.expect(confirm).toHaveCount(1);

        // Back on the form: what was typed is still there.
        history.go(-1);
        yield* play.expect(reviewBorrow).toBeDisabled(false);
        yield* play.expect(borrowAmount).toHaveValue("25");

        // The workflow that starts spends the amounts; Done begins anew.
        history.go(1);
        yield* play.click(confirm);
        yield* play.expect(complete).toHaveCount(1);
        yield* play.click(done);
        yield* play.expect(enterAmounts).toHaveCount(1);
        yield* play.expect(borrowAmount).toHaveValue("");
      })
    )
  );

  it.effect("keeps the form while another page replaces the Borrow page", () =>
    scenario([], {}, ({ play }) =>
      Effect.gen(function* () {
        yield* fillForm(play);

        yield* Router.Push.make({
          route: BorrowFlowRoute.BorrowPosition({
            params: { marketId: market.id },
          }),
        }).effect;
        yield* play.expect(borrowAmount).toBeAbsent();

        yield* Router.Back.make().effect;
        yield* play.expect(borrowAmount).toHaveValue("25");
        yield* play.expect(collateralAmount).toHaveValue("1");
      })
    )
  );

  it.effect("shows the API's reason on Review when it refuses the action", () =>
    scenario(
      [],
      {
        executeAction: () =>
          Effect.fail(
            new ApiRequestError({
              cause: undefined,
              failure: {
                _tag: "ErrorStatus",
                body: { message: "Insufficient WETH." },
                status: 412,
              } as never,
              operation: "borrow-action-create",
            })
          ),
      },
      ({ play, started }) =>
        Effect.gen(function* () {
          yield* fillForm(play);
          yield* play.click(reviewBorrow);
          yield* play.click(confirm);

          yield* play.expect(Locator.text("Insufficient WETH.")).toHaveCount(1);
          yield* play.expect(confirm).toBeDisabled(false);
          yield* play.expect(steps).toBeAbsent();
          assert.strictEqual(yield* started, 0);
        })
    )
  );

  it.effect.each([
    ["UNWRAP", "Unwrap"],
    ["TYPE_ADDED_LATER", "Contract interaction"],
  ] as const)(
    "runs a withdrawal followed by %s through Steps",
    ([secondType, label]) =>
      Effect.gen(function* () {
        const answer = yield* Deferred.make<void>();
        const progress = (
          status: "CREATED" | "PROCESSING" | "SUCCESS",
          first: "WAITING_FOR_SIGNATURE" | "CONFIRMED",
          second: "WAITING_FOR_SIGNATURE" | "CONFIRMED"
        ) => {
          const { transactions, ...created } = createdAction({ status });
          const [sent] = transactions;
          return Schema.decodeSync(Action)({
            ...created,
            transactions: [
              { ...sent!, id: "tx-1", status: first, type: "WITHDRAW" },
              { ...sent!, id: "tx-2", status: second, type: secondType },
            ],
          });
        };
        yield* scenario(
          [Deferred.await(answer).pipe(Effect.andThen(broadcast)), broadcast],
          {
            executeAction: () =>
              Effect.sync(() =>
                progress(
                  "CREATED",
                  "WAITING_FOR_SIGNATURE",
                  "WAITING_FOR_SIGNATURE"
                )
              ),
            progress: [
              progress("PROCESSING", "CONFIRMED", "WAITING_FOR_SIGNATURE"),
              progress("SUCCESS", "CONFIRMED", "CONFIRMED"),
            ],
          },
          ({ play, requests }) =>
            Effect.gen(function* () {
              yield* fillForm(play);
              yield* play.click(reviewBorrow);
              yield* play.click(confirm);
              yield* play
                .expect(Locator.inside(steps, Locator.text(label)))
                .toHaveCount(1);

              yield* Deferred.succeed(answer, undefined);
              yield* play.expect(complete).toHaveCount(1);
              yield* play
                .expect(
                  HtmlLocator.role("link", {
                    name: new RegExp(`View ${label} transaction`),
                  })
                )
                .toHaveCount(1);
              assert.deepStrictEqual(yield* requests, ["tx-1", "tx-2"]);
            })
        );
      })
  );

  it.effect("retries a cancelled signature in the same Execution", () =>
    scenario([cancelled], {}, ({ play, requests, started }) =>
      Effect.gen(function* () {
        yield* fillForm(play);
        yield* play.click(reviewBorrow);
        yield* play.click(confirm);
        yield* play.expect(retry).toHaveCount(1);

        yield* play.click(retry);
        yield* play.expect(complete).toHaveCount(1);
        assert.deepStrictEqual(yield* requests, ["tx-1", "tx-1"]);
        assert.strictEqual(yield* started, 1);
      })
    )
  );

  it.effect(
    "cancels an unguarded Execution back to the form, past Review",
    () =>
      scenario([cancelled], {}, ({ play }) =>
        Effect.gen(function* () {
          yield* fillForm(play);
          yield* play.click(reviewBorrow);
          yield* play.click(confirm);
          yield* play.expect(retry).toHaveCount(1);

          yield* play.click(cancel);
          yield* play.expect(enterAmounts).toHaveCount(1);
          yield* play.expect(confirm).toBeAbsent();
          yield* play.expect(HtmlLocator.role("alertdialog")).toBeAbsent();
        })
      )
  );

  it.effect(
    "leaves a sent transaction after its submission failed, holding its hash",
    () =>
      scenario([], { failFirstSubmit: true }, ({ play, heldHashes }) =>
        Effect.gen(function* () {
          yield* fillForm(play);
          yield* play.click(reviewBorrow);
          yield* play.click(confirm);
          yield* play
            .expect(
              Locator.text("The transaction couldn't be sent. Try again.")
            )
            .toHaveCount(1);
          // Sent, it can no longer be cancelled: the footer offers Leave.
          yield* play.expect(cancel).toBeAbsent();
          yield* play.click(HtmlLocator.role("button", { name: "Leave" }));

          // Borrow actions are not continued from Activity.
          const dialog = HtmlLocator.role("alertdialog");
          yield* play
            .expect(
              Locator.inside(
                dialog,
                Locator.text("its remaining steps won't be completed")
              )
            )
            .toHaveCount(1);
          yield* play.click(
            Locator.inside(
              dialog,
              HtmlLocator.role("button", { name: "Leave" })
            )
          );
          yield* play.expect(enterAmounts).toHaveCount(1);
          yield* TestHost.settle;
          assert.strictEqual((yield* heldHashes).length, 1);
        })
      )
  );

  it.effect("asks before leaving while the wallet signs", () =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<void>();
      yield* scenario(
        [Deferred.await(answer).pipe(Effect.andThen(Effect.never))],
        {},
        ({ play, history }) =>
          Effect.gen(function* () {
            yield* fillForm(play);
            yield* play.click(reviewBorrow);
            yield* play.click(confirm);
            yield* play.expect(steps).toHaveCount(1);
            yield* TestHost.settle;

            history.go(-1);
            const dialog = HtmlLocator.role("alertdialog");
            yield* play.expect(dialog).toHaveCount(1);
            yield* play.click(
              Locator.inside(
                dialog,
                HtmlLocator.role("button", { name: "Stay" })
              )
            );
            yield* play.expect(dialog).toBeAbsent();
            yield* play.expect(steps).toHaveCount(1);
          })
      );
    })
  );

  it.effect("leaves Steps for the entry when the action ended at once", () =>
    scenario(
      [],
      {
        executeAction: () =>
          Effect.succeed(
            Schema.decodeSync(Action)(createdAction({ status: "FAILED" }))
          ),
      },
      ({ play, started }) =>
        Effect.gen(function* () {
          yield* fillForm(play);
          yield* play.click(reviewBorrow);
          yield* play.click(confirm);
          yield* play.expect(steps).toBeAbsent();
          yield* play.expect(confirm).toBeDisabled(false);
          assert.strictEqual(yield* started, 0);
        })
    )
  );
});
