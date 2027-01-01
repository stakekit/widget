/**
 * An Execution's lifetime in the Borrow flow (ported from the old package's
 * `borrow-execution-lifetime.browser.test.tsx`): Plays from the Borrow
 * page's form through Steps under the real Transaction Workflow service, a
 * scripted wallet and a Borrow API whose action moves step by step.
 */
import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { Action } from "../../../src/domain/borrow/action.ts";
import { WalletOwnerMismatchError } from "../../../src/services/wallet/wallet-errors.ts";
import { transaction as transactionDto } from "./fixtures.ts";
import {
  borrowAmount,
  cancelled,
  collateralAmount,
  complete,
  confirm,
  createdAction,
  reviewBorrow,
  scenario,
  steps,
} from "./flow-harness.ts";

type TransactionDto = Parameters<typeof transactionDto>[0];

/** A transaction of the action, for the connected wallet on Ethereum. */
const transaction = (overrides: TransactionDto = {}) =>
  transactionDto({
    address: createdAction().address,
    chainId: "1",
    network: "ethereum",
    ...overrides,
  });

/** The Borrow API's action, as the workflow reads it. */
const action = (overrides: Parameters<typeof createdAction>[0] = {}) =>
  Schema.decodeSync(Action)(createdAction(overrides));

const retry = HtmlLocator.role("button", { name: "Try again" });
const supplied = Locator.text(
  "Your 1 WETH was supplied as collateral, but the borrow didn't go through.",
  { exact: false }
);

/** Fills the form with a borrow against WETH, then confirms its Review. */
const confirmBorrow = (
  play: Parameters<Parameters<typeof scenario>[2]>[0]["play"]
) =>
  Effect.gen(function* () {
    yield* play.type(collateralAmount, "1");
    yield* play.type(borrowAmount, "25");
    yield* play.click(reviewBorrow);
    yield* play.click(confirm);
  });

const supply = transaction({ id: "tx-supply", type: "SUPPLY" });
const borrow = transaction({ id: "tx-borrow", type: "BORROW" });

describe("Borrow flow: an Execution's lifetime", () => {
  it.effect("names each transaction's type in its step", () =>
    scenario(
      [Effect.never],
      {
        executeAction: () =>
          Effect.succeed(
            action({
              transactions: [
                transaction({ id: "tx-1", type: "APPROVAL" }),
                transaction({ id: "tx-2", type: "SUPPLY" }),
              ],
            })
          ),
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* confirmBorrow(play);
          yield* play
            .expect(steps)
            .toHaveText(
              /Step 1 of 2 · Token approval[\s\S]*Step 2 of 2 · Supply/
            );
          // Never the raw API enum.
          for (const raw of ["APPROVAL", "SUPPLY"]) {
            yield* play
              .expect(Locator.text(raw, { exact: false }))
              .toBeAbsent();
          }
        })
    )
  );

  it.effect(
    "moves on to the action's next step, keeping the steps already done",
    () =>
      scenario(
        [
          Effect.succeed({ broadcasted: true, signedTx: "0x11" as never }),
          Effect.never,
        ],
        {
          executeAction: () =>
            Effect.succeed(action({ hasNextStep: true, totalSteps: 2 })),
          progress: [
            action({
              hasNextStep: true,
              status: "PROCESSING",
              totalSteps: 2,
              transactions: [transaction({ status: "CONFIRMED" })],
            }),
          ],
          stepAction: () =>
            Effect.succeed(
              action({
                currentStep: 2,
                status: "PROCESSING",
                totalSteps: 2,
                transactions: [transaction({ id: "tx-2", type: "SUPPLY" })],
              })
            ),
        },
        ({ play, requests }) =>
          Effect.gen(function* () {
            yield* confirmBorrow(play);
            // The second batch's transaction is asked for in the wallet,
            // after the first one's, which stays done.
            yield* play
              .expect(Locator.testId("flow-steps-signature-prompt"))
              .toHaveText(/Approve the Supply transaction/);
            yield* play
              .expect(steps)
              .toHaveText(/Step 1 of 2 · Borrow[\s\S]*Step 2 of 2 · Supply/);
            assert.deepStrictEqual(yield* requests, ["tx-1", "tx-2"]);
          })
      )
  );

  it.effect(
    "says the next step is being prepared while the action advances",
    () =>
      scenario(
        [],
        {
          executeAction: () =>
            Effect.succeed(action({ hasNextStep: true, totalSteps: 2 })),
          progress: [
            action({
              hasNextStep: true,
              status: "PROCESSING",
              totalSteps: 2,
              transactions: [transaction({ status: "CONFIRMED" })],
            }),
          ],
          stepAction: () => Effect.never,
        },
        ({ play }) =>
          Effect.gen(function* () {
            yield* confirmBorrow(play);
            yield* play
              .expect(Locator.text("Preparing the next step"))
              .toHaveCount(1);
          })
      )
  );

  it.effect("names every completed transaction's type on Complete", () => {
    const transactions = [
      transaction({ id: "tx-1", type: "APPROVAL" }),
      transaction({ id: "tx-2", type: "SUPPLY" }),
      transaction({ id: "tx-3", type: "BORROW" }),
    ];
    // The provider confirms one transaction per read; reporting the action
    // SUCCESS early would leave the rest unsigned (batch reconciliation).
    const confirmedThrough = (count: number) =>
      transactions.map((tx, index) => ({
        ...tx,
        status:
          index < count
            ? ("CONFIRMED" as const)
            : ("WAITING_FOR_SIGNATURE" as const),
      }));
    return scenario(
      [],
      {
        executeAction: () => Effect.succeed(action({ transactions })),
        progress: [
          action({ status: "PROCESSING", transactions: confirmedThrough(1) }),
          action({ status: "PROCESSING", transactions: confirmedThrough(2) }),
          action({ status: "SUCCESS", transactions: confirmedThrough(3) }),
        ],
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* confirmBorrow(play);
          yield* play.expect(complete).toHaveCount(1);
          for (const label of ["Token approval", "Supply", "Borrow"]) {
            yield* play
              .expect(
                HtmlLocator.role("link", {
                  name: new RegExp(`^View ${label} transaction`),
                })
              )
              .toHaveCount(1);
          }
          yield* play
            .expect(Locator.text("View on explorer", { exact: false }))
            .toBeAbsent();
        })
    );
  });

  it.effect("shows a failed transaction on its step only", () =>
    scenario(
      [],
      {
        progress: [
          action({
            status: "PROCESSING",
            transactions: [transaction({ status: "FAILED" })],
          }),
        ],
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* confirmBorrow(play);
          yield* play
            .expect(
              Locator.inside(
                steps,
                Locator.text("The transaction failed. Go back and start again.")
              )
            )
            .toHaveCount(1);
          yield* play.expect(retry).toBeAbsent();
          // One failure surface: no titled notice repeats it.
          yield* play
            .expect(Locator.text("Borrow failed", { exact: false }))
            .toBeAbsent();
        })
    )
  );

  it.effect("says the collateral went in when the borrow after it failed", () =>
    scenario(
      [],
      {
        executeAction: () =>
          Effect.succeed(action({ transactions: [supply, borrow] })),
        progress: [
          action({
            status: "WAITING_FOR_NEXT",
            transactions: [{ ...supply, status: "CONFIRMED" }, borrow],
          }),
          action({
            status: "FAILED",
            transactions: [
              { ...supply, status: "CONFIRMED" },
              { ...borrow, status: "FAILED" },
            ],
          }),
        ],
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* confirmBorrow(play);
          yield* play.expect(supplied).toHaveCount(1);
          yield* play
            .expect(
              Locator.inside(
                steps,
                Locator.text("The transaction failed. Go back and start again.")
              )
            )
            .toHaveCount(1);
          yield* play
            .expect(Locator.text("FAILED status", { exact: false }))
            .toBeAbsent();
        })
    )
  );

  it.effect(
    "says the collateral went in when the user declined the borrow after it",
    () =>
      scenario(
        [
          Effect.succeed({ broadcasted: true, signedTx: "0x11" as never }),
          cancelled,
        ],
        {
          executeAction: () =>
            Effect.succeed(action({ transactions: [supply, borrow] })),
          progress: [
            action({
              status: "WAITING_FOR_NEXT",
              transactions: [{ ...supply, status: "CONFIRMED" }, borrow],
            }),
          ],
        },
        ({ play }) =>
          Effect.gen(function* () {
            yield* confirmBorrow(play);
            yield* play.expect(supplied).toHaveCount(1);
            yield* play.expect(retry).toHaveCount(1);
            yield* play
              .expect(Locator.text("Borrow failed", { exact: false }))
              .toBeAbsent();
          })
      )
  );

  it.effect(
    "does not say the borrow failed when only the revoke after it was declined",
    () => {
      const revoke = transaction({ id: "tx-revoke", type: "DEAUTHORIZE" });
      const confirmed = { status: "CONFIRMED" } as const;
      const sent = Effect.succeed({
        broadcasted: true as const,
        signedTx: "0x11" as never,
      });
      return scenario(
        [sent, sent, cancelled],
        {
          executeAction: () =>
            Effect.succeed(action({ transactions: [supply, borrow, revoke] })),
          progress: [
            action({
              status: "WAITING_FOR_NEXT",
              transactions: [{ ...supply, ...confirmed }, borrow, revoke],
            }),
            action({
              status: "WAITING_FOR_NEXT",
              transactions: [
                { ...supply, ...confirmed },
                { ...borrow, ...confirmed },
                revoke,
              ],
            }),
          ],
        },
        ({ play, requests }) =>
          Effect.gen(function* () {
            yield* confirmBorrow(play);
            yield* play.expect(retry).toHaveCount(1);
            assert.deepStrictEqual(yield* requests, [
              "tx-supply",
              "tx-borrow",
              "tx-revoke",
            ]);
            yield* play.expect(supplied).toBeAbsent();
          })
      );
    }
  );

  it.effect(
    "does not say the borrow failed while the borrow's outcome is unknown",
    () =>
      scenario(
        [],
        {
          executeAction: () =>
            Effect.succeed(action({ transactions: [supply, borrow] })),
          progress: [
            action({
              status: "WAITING_FOR_NEXT",
              transactions: [{ ...supply, status: "CONFIRMED" }, borrow],
            }),
            action({
              status: "PROCESSING",
              transactions: [
                { ...supply, status: "CONFIRMED" },
                { ...borrow, status: "NOT_FOUND" },
              ],
            }),
          ],
        },
        ({ play }) =>
          Effect.gen(function* () {
            yield* confirmBorrow(play);
            yield* play
              .expect(
                Locator.inside(
                  steps,
                  Locator.text("We couldn't confirm the transaction.", {
                    exact: false,
                  })
                )
              )
              .toHaveCount(1);
            yield* play.expect(supplied).toBeAbsent();
          })
      )
  );

  it.effect("retries after the wallet reconnects, signing once", () =>
    scenario(
      // The wallet service signs nothing while the wallet is away.
      [
        Effect.fail(
          new WalletOwnerMismatchError({
            operation: "transaction",
            reason: "disconnected",
          })
        ),
      ],
      {},
      ({ play, requests, submitted, started }) =>
        Effect.gen(function* () {
          yield* confirmBorrow(play);
          yield* play.expect(retry).toHaveCount(1);
          assert.strictEqual(yield* submitted, 0);

          yield* play.click(retry);
          yield* play.expect(complete).toHaveCount(1);
          assert.deepStrictEqual(yield* requests, ["tx-1", "tx-1"]);
          assert.strictEqual(yield* submitted, 1);
          assert.strictEqual(yield* started, 1);
        })
    )
  );
});
