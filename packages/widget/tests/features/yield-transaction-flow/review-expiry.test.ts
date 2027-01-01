/**
 * Confirming a Review whose preview expired: it is prepared again first, and
 * only what the user saw goes on to Steps. Plays of the flow under a memory
 * Router, its previews scripted and its Executions recorded.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema, Stream } from "effect";
import { TestClock } from "effect/testing";
import { Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { owner, previewedAction } from "./fixtures.ts";
import {
  app,
  confirm,
  flowOf,
  link,
  review,
  routedApp,
  scenario,
  stakeButton,
  steps,
} from "./flow-harness.ts";

type Transaction = YieldAction["transactions"][number];

/** A preview whose transactions are named after `id` and carry `fields`. */
const preview = (
  id: string,
  fields: Partial<Transaction> = {},
  gas?: string
): YieldAction => {
  const action = previewedAction(gas);
  return {
    ...action,
    transactions: action.transactions.map((transaction, index) => ({
      ...transaction,
      createdAt: at(0),
      ...fields,
      id: `${id}-${index}` as Transaction["id"],
    })),
  };
};

/** Seconds after the test clock's start. */
const at = (seconds: number) => DateTime.makeUnsafe(seconds * 1000);
const solana = { network: "solana" } as const;
/** Lasts five minutes, by a server whose clock is ten minutes behind. */
const onFastClock = {
  createdAt: at(-600),
  unsignedTransaction: { raw_data: { expiration: -300_000 } },
};
const tronExpiring = (seconds: number) => ({
  unsignedTransaction: { raw_data: { expiration: seconds * 1000 } },
});

/**
 * Review's previews, answered with `answers` in turn (null fails the
 * request), each after `delay`, and the actions handed to an Execution.
 */
const scripted = (
  answers: ReadonlyArray<YieldAction | null>,
  delay: "0 seconds" | "5 seconds" = "0 seconds"
) => {
  let previews = 0;
  const executed: Array<string> = [];
  return {
    previews: () => previews,
    executed,
    preview: PreviewYieldAction.toLayer(
      Effect.succeed(() =>
        Effect.gen(function* () {
          const action = answers[previews];
          previews += 1;
          if (previews > 1) yield* Effect.sleep(delay);
          if (action === undefined) return yield* Effect.die("no preview left");
          return action === null
            ? { _tag: "Failed" as const, failure: "Request" as const }
            : {
                _tag: "Previewed" as const,
                action,
                previewedAt: yield* DateTime.now,
              };
        })
      )
    ),
    executions: Layer.succeed(
      TransactionExecutions,
      TransactionExecutions.of({
        run: (_id, input) =>
          Stream.suspend(() => {
            if (input._tag === "Yield")
              executed.push(input.transactions[0]?.id ?? "none");
            return Stream.never;
          }),
        retry: () => Effect.void,
        walletRequest: () => Stream.make("Unsent" as const),
      })
    ),
  };
};

const changed = /The details changed/;
const changedNotice = Locator.testId("review-preview-changed");
const reviewPage = Locator.testId("yield-review");

/** Earn's Review with its first preview shown, then read for `seconds`. */
const reviewFor = Effect.fn("reviewFor")(function* (
  script: ReturnType<typeof scripted>,
  seconds: number
) {
  const seed = yield* instanceSeed({ apiKey: "key" });
  const play = yield* HtmlPlay.make(
    app(script.preview, seed),
    Router.props(YieldFlowRoute)
  ).pipe(Effect.provide(script.executions));
  yield* play.click(stakeButton);
  yield* play.expect(confirm).toBeDisabled(false);
  yield* TestClock.adjust(`${seconds} seconds`);
  // Reading a Review prepares nothing.
  assert.strictEqual(script.previews(), 1);
  return play;
});

describe("Confirming an expired preview", () => {
  it.effect.each([
    ["its deadline passed", { expiresAt: at(60) }, 60],
    ["its TRON expiry passed", tronExpiring(300), 300],
    [
      "its TRON expiry passed in a JSON payload",
      {
        unsignedTransaction: JSON.stringify(
          tronExpiring(300).unsignedTransaction
        ),
      },
      300,
    ],
    ["its TRON expiry passed on a fast clock", onFastClock, 300],
    ["it is a Solana preview 61 seconds old", solana, 61],
  ] as const)(
    "goes on with a fresh one that shows the same, once %s",
    ([, fields, seconds]) =>
      scenario(() =>
        Effect.gen(function* () {
          const script = scripted([preview("old", fields), preview("fresh")]);
          const play = yield* reviewFor(script, seconds);

          yield* play.click(confirm);
          yield* play.expect(steps).toHaveCount(1);
          assert.strictEqual(script.previews(), 2);
          assert.deepStrictEqual(script.executed, ["fresh-0"]);
        })
      )
  );

  it.effect.each([
    ["its deadline passed", { expiresAt: at(60) }, 60],
    ["it is a Solana preview 61 seconds old", solana, 61],
  ] as const)(
    "stays on Review and asks again when a fresh one shows otherwise, once %s",
    ([, fields, seconds]) =>
      scenario(() =>
        Effect.gen(function* () {
          const script = scripted([
            preview("old", fields),
            preview("fresh", {}, "0.002"),
          ]);
          const play = yield* reviewFor(script, seconds);

          yield* play.click(confirm);
          yield* play.expect(changedNotice).toHaveText(changed);
          yield* play.expect(HtmlLocator.role("status")).toHaveText(changed);
          yield* play
            .expect(Locator.testId("yield-review"))
            .toHaveText(/0\.004 ETH/);
          yield* play.expect(steps).toBeAbsent();
          assert.deepStrictEqual(script.executed, []);

          yield* play.click(confirm);
          yield* play.expect(steps).toHaveCount(1);
          assert.strictEqual(script.previews(), 2);
          assert.deepStrictEqual(script.executed, ["fresh-0"]);
        })
      )
  );

  it.effect.each([
    ["before its deadline", { expiresAt: at(60) }, 59],
    ["before its TRON expiry", tronExpiring(300), 299],
    ["before its TRON expiry on a fast clock", onFastClock, 299],
    ["on a Solana preview 60 seconds old", solana, 60],
    ["on a preview without an expiry", {}, 3600],
  ] as const)("prepares nothing again %s", ([, fields, seconds]) =>
    scenario(() =>
      Effect.gen(function* () {
        const script = scripted([preview("old", fields)]);
        const play = yield* reviewFor(script, seconds);

        yield* play.click(confirm);
        yield* play.expect(steps).toHaveCount(1);
        assert.strictEqual(script.previews(), 1);
        assert.deepStrictEqual(script.executed, ["old-0"]);
      })
    )
  );

  it.effect("stays on Review when a fresh one can't be prepared", () =>
    scenario(() =>
      Effect.gen(function* () {
        const script = scripted([
          preview("old", solana),
          null,
          preview("fresh"),
        ]);
        const play = yield* reviewFor(script, 61);

        yield* play.click(confirm);
        yield* play
          .expect(reviewPage)
          .toHaveText(/couldn’t prepare the transaction preview/);
        yield* play.expect(confirm).toBeDisabled(true);
        assert.deepStrictEqual(script.executed, []);

        yield* play.click(HtmlLocator.role("button", { name: "Try again" }));
        yield* play.click(confirm);
        yield* play.expect(steps).toHaveCount(1);
        assert.deepStrictEqual(script.executed, ["fresh-0"]);
      })
    )
  );

  it.effect("hands nothing off once another wallet connects meanwhile", () =>
    scenario(() =>
      Effect.gen(function* () {
        const script = scripted(
          [preview("old", solana), preview("fresh")],
          "5 seconds"
        );
        const other = new WalletScopeKey({
          address: WalletAddress.make(
            "0x0000000000000000000000000000000000000001"
          ),
          network: "ethereum",
        });
        const Flow = flowOf(script.preview);
        const Switched = UiSchema.TaggedEnum({ Switched: {} });
        /** The flow, whose wallet a button switches. */
        const SwitchingWallet = Html.component({
          name: "SwitchingWallet",
          props: Schema.Struct({ route: YieldFlowRoute }),
          model: Schema.Struct({ switched: Schema.Boolean }),
          message: Switched,
        }).make({
          init: () => ({ switched: false }),
          update: { Switched: ($) => $.evolve({ switched: true }) },
          view: (h, { switched }) =>
            h.div.children(
              h.button.on("click", Switched.Switched()).children("Switch"),
              Flow(h, {
                key: "flow",
                props: {
                  route: h.props.route,
                  owner: switched ? other : owner,
                },
              })
            ),
        });
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          routedApp(seed, (h, route) =>
            route._tag === "Earn"
              ? link(h, "Stake", review)
              : SwitchingWallet(h, { key: "wallet", props: { route } })
          ),
          Router.props(YieldFlowRoute)
        ).pipe(Effect.provide(script.executions));
        yield* play.click(stakeButton);
        yield* play.expect(confirm).toBeDisabled(false);
        yield* TestClock.adjust("61 seconds");
        yield* play.click(confirm);
        yield* TestHost.settle;
        assert.strictEqual(script.previews(), 2);

        yield* play.click(HtmlLocator.role("button", { name: "Switch" }));
        yield* TestClock.adjust("5 seconds");
        yield* play.expect(steps).toBeAbsent();
        assert.deepStrictEqual(script.executed, []);
      })
    )
  );
});
