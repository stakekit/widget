/**
 * How a Transaction Flow ends, the same in Yield and Borrow: Plays over the
 * real Router and Transaction Workflow, a control pressed in each phase
 * against where it lands, whether an action can be confirmed there, and what
 * the host is told.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Deferred, Effect, Layer, Schema } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, type Play, TestHost } from "effect/ui/testing";

import { DirectTransactionId } from "../../../src/domain/action/direct-transaction.ts";
import type { BorrowReview } from "../../../src/domain/borrow-flow/review-intake.ts";
import { ActionCommand } from "../../../src/domain/borrow/action-command.ts";
import { Action } from "../../../src/domain/borrow/action.ts";
import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import {
  ActionId,
  TransactionHash,
  WalletAddress,
} from "../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { BorrowFlowRoute } from "../../../src/features/borrow-transaction-flow/views.ts";
import {
  PlanConfidentialHandoff,
  PlanReviewConversion,
} from "../../../src/features/yield-transaction-flow/components/confidential-handoff.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/views.ts";
import { YieldOpportunity } from "../../../src/queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../src/queries/yield-positions/yield-positions.ts";
import { makeDirectTransactionLedger } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import {
  makeBorrowAccountSnapshot,
  makeBorrowSupplyBalanceDto,
} from "../../fixtures/borrow.ts";
import { confidentialFixture } from "../../fixtures/index.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { walletPositions } from "../../support/wallet-positions.ts";
import {
  transaction,
  withdrawReview,
} from "../borrow-transaction-flow/fixtures.ts";
import * as borrow from "../borrow-transaction-flow/flow-harness.ts";
import { earnPosition } from "../portfolio/components/positions-fixtures.ts";
import {
  claimFlow,
  exitFlow,
  previewedAction,
  stake,
  vault,
  vaultAction,
  vaultEnterFlow,
} from "../yield-transaction-flow/fixtures.ts";
import * as earn from "../yield-transaction-flow/flow-harness.ts";

/** Where the Execution stands when the control is pressed. */
type Phase =
  | "nothing sent"
  | "signing"
  | "waiting for a Safe's owners"
  | "sent and confirming"
  | "held by the host"
  | "signing a Direct Transaction"
  | "a Direct Transaction only"
  | "signing after a Direct Transaction"
  | "complete";

/** The Compact header, which knows nothing of the flow, is a plain Back. */
type Control =
  | "the footer"
  | "the page header"
  | "the position header"
  | "the Compact header";

/** What a scenario drives, whichever flow it runs. */
type World = Readonly<{
  play: Readonly<{
    click: (target: Locator.Locator) => Effect.Effect<void, Play.StepError>;
    expect: (target: Locator.Locator) => HtmlPlay.Expect;
  }>;
  /** The history up to where it is, as printed paths without their search. */
  behind: () => ReadonlyArray<string>;
  tracked: Effect.Effect<ReadonlyArray<string>>;
  /** How many times the wallet was asked, and how many actions were made. */
  asked: Effect.Effect<number>;
  made: Effect.Effect<number>;
  /** How many Executions ended. */
  ended: Effect.Effect<number>;
}>;

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const confirm = button("Confirm");
const dialog = HtmlLocator.role("alertdialog");

/** Presses `control`, answering Leave when the flow asks first. */
const press = (
  { play }: World,
  control: Control,
  { asks }: Readonly<{ asks: boolean }>
) =>
  Effect.gen(function* () {
    switch (control) {
      case "the footer":
        yield* play.click(button(/^(Cancel|Leave|Done|Back to positions)$/));
        break;
      case "the page header":
        yield* play.click(Locator.testId("transaction-flow-back"));
        break;
      case "the position header":
        yield* play.click(Locator.testId("position-page-back"));
        break;
      case "the Compact header":
        yield* Router.Back.make().effect;
        break;
    }
    yield* play.expect(dialog).toHaveCount(asks ? 1 : 0);
    if (asks) yield* play.click(Locator.inside(dialog, button("Leave")));
    yield* TestHost.settle;
  });

const pathsBehind = (
  history: Readonly<{
    entries: () => ReadonlyArray<string>;
    index: () => number;
  }>
) =>
  history
    .entries()
    .slice(0, history.index() + 1)
    .map((url) => url.replace(/\?.*$/, ""));

const wrap = {
  approval: null,
  chainId: 11155111,
  data: "0x00",
  id: DirectTransactionId.make("conversion-wrap"),
  network: "ethereum-sepolia",
  to: confidentialFixture.cUsdc.address,
  type: "WRAP",
} as const;

const deposit = vaultEnterFlow("underlying");
/** Earn's Review of a confidential deposit that wraps its token first. */
const depositReview = YieldFlowRoute.EarnReview({
  search: deposit._tag === "Enter" ? { intake: deposit.intake } : {},
});

/** Its plans, the confirmed one once `ready`. */
const wrapPlans = (ready: Effect.Effect<void> = Effect.void) =>
  Layer.mergeAll(
    PlanReviewConversion.toLayer(() =>
      Effect.succeed({ pending: ["WRAP" as const], gas: "0" })
    ),
    PlanConfidentialHandoff.toLayer(
      Effect.sync(() => {
        const ledger = makeDirectTransactionLedger();
        return ({ preparation, prepared }) =>
          Effect.as(ready, {
            _tag: "Prepare" as const,
            conversion: [wrap],
            ledger,
            preparation,
            prepared,
            plannedStepTypes: ["DEPOSIT" as const],
          });
      })
    )
  );

/** A Review's preview, answered at once with `action`. */
const previewing = (action: YieldAction, onPreview = () => {}) =>
  PreviewYieldAction.toLayer(() =>
    Effect.map(DateTime.now, (previewedAt) => {
      onPreview();
      return { _tag: "Previewed" as const, action, previewedAt };
    })
  );

/** The wallet sends the wrap itself. */
const wrapped: earn.WalletAnswer = Effect.succeed({
  broadcasted: true,
  signedTx: TransactionHash.make(`0x${"a".repeat(64)}`),
});

const yieldAnswers: Record<Phase, ReadonlyArray<earn.WalletAnswer>> = {
  "nothing sent": [earn.cancelled],
  signing: [Effect.never],
  "waiting for a Safe's owners": [earn.proposed],
  "sent and confirming": [
    Effect.succeed({
      broadcasted: true,
      signedTx: TransactionHash.make("0xsent"),
    }),
  ],
  "held by the host": [earn.heldByHost],
  "signing a Direct Transaction": [Effect.never],
  "a Direct Transaction only": [wrapped, earn.cancelled],
  "signing after a Direct Transaction": [wrapped, Effect.never],
  complete: [],
};

/** A Yield flow confirmed from `start`'s Review, in `phase`. */
const yieldFlow =
  (start: YieldFlowRoute, options: earn.AppOptions = {}) =>
  <A, E, R>(phase: Phase, body: (world: World) => Effect.Effect<A, E, R>) => {
    const direct =
      phase === "signing a Direct Transaction" ||
      phase === "a Direct Transaction only" ||
      phase === "signing after a Direct Transaction";
    const reads = Layer.mergeAll(
      YieldPositions.toLayer(
        earn.answering(
          walletPositions([{ ...earnPosition(), yieldId: stake.id }])
        )
      ),
      ...(direct ? [YieldOpportunity.toLayer(earn.answering(vault))] : [])
    );
    return earn.scenarioOver(reads)((history, tracked) =>
      Effect.gen(function* () {
        const workflows = yield* earn.scriptedWorkflows(
          yieldAnswers[phase],
          undefined,
          {
            ...(direct ? { action: vaultAction } : {}),
            confirms: phase !== "sent and confirming",
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                Effect.succeed({ _tag: "Confirmed", hash }),
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-direct"),
            },
          }
        );
        let made = 0;
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          earn.app(
            previewing(direct ? vaultAction : previewedAction(), () => {
              made += 1;
            }),
            seed,
            {
              ...options,
              plans: wrapPlans(),
              start: direct ? depositReview : start,
            }
          ),
          Router.props(YieldFlowRoute)
        ).pipe(Effect.provide(workflows.services));
        yield* play.click(earn.stakeButton);
        yield* play.expect(confirm).toBeDisabled(false);
        yield* play.click(confirm);
        yield* play
          .expect(phase === "complete" ? earn.complete : earn.steps)
          .toHaveCount(1);
        yield* TestHost.settle;
        return yield* body({
          play,
          behind: () => pathsBehind(history),
          tracked: Effect.sync(tracked),
          asked: Effect.map(workflows.requests, ({ length }) => length),
          made: Effect.sync(() => made),
          ended: workflows.ended,
        });
      })
    );
  };

const { owner } = borrow;
const marketId = borrow.market.id;

/**
 * Switching `symbol` as collateral, as the position's details prepare it
 * while the collateral is worth `existingCollateralUsd`.
 */
const collateralSwitch = (
  symbol: "WETH" | "WBTC",
  existingCollateralUsd: string
): BorrowReview => ({
  ...withdrawReview,
  command: Schema.decodeSync(ActionCommand)({
    action: "disableCollateral",
    address: Schema.encodeSync(WalletAddress)(owner.address),
    args: {
      marketId,
      tokenAddress:
        symbol === "WETH"
          ? "0x0000000000000000000000000000000000000003"
          : "0x0000000000000000000000000000000000000004",
    },
    integrationId: borrow.market.integrationId,
  }),
  summary: {
    action: "disableCollateral",
    collateralTokenSymbol: symbol,
    existingCollateralUsd,
    marketLabel: "USDC",
    network: "ethereum",
    projectedCollateralUsd: "0",
    providerName: "Aave V3",
    riskStatus: "unavailable",
    warnings: [],
  },
});

/** The position page's switch, which works beside Review and the flow. */
const openSwitch = (symbol: "WETH" | "WBTC", existingCollateralUsd = "2") =>
  Router.push(
    BorrowFlowRoute,
    BorrowFlowRoute.BorrowPositionReview({
      params: { marketId },
      search: { intake: collateralSwitch(symbol, existingCollateralUsd) },
    })
  ).effect;

const openPosition = Router.push(
  BorrowFlowRoute,
  BorrowFlowRoute.BorrowPosition({ params: { marketId } })
).effect;

const unsettled = Schema.decodeSync(Action)(
  borrow.createdAction({
    status: "PROCESSING",
    transactions: [
      transaction({
        address: owner.address,
        chainId: "1",
        network: "ethereum",
        status: "BROADCASTED",
      }),
    ],
  })
);

/** A Borrow flow confirmed on the Review `open` reaches, in `phase`. */
const borrowFlow =
  (
    open: (
      play: Parameters<Parameters<typeof borrow.scenario>[2]>[0]["play"]
    ) => Effect.Effect<unknown, Play.StepError, Router.Services>,
    options: borrow.ScenarioOptions = {}
  ) =>
  <A, E, R>(phase: Phase, body: (world: World) => Effect.Effect<A, E, R>) =>
    borrow.scenario(
      {
        "nothing sent": [borrow.cancelled],
        signing: [Effect.never],
        "waiting for a Safe's owners": [borrow.proposed],
        "sent and confirming": [],
        "held by the host": [],
        "signing a Direct Transaction": [],
        "a Direct Transaction only": [],
        "signing after a Direct Transaction": [],
        complete: [],
      }[phase],
      phase === "sent and confirming" ? { progress: [unsettled] } : {},
      ({ play, history, tracked, requests, created, ended }) =>
        Effect.gen(function* () {
          yield* open(play);
          yield* play.expect(confirm).toBeDisabled(false);
          yield* play.click(confirm);
          yield* play
            .expect(phase === "complete" ? borrow.complete : borrow.steps)
            .toHaveCount(1);
          yield* TestHost.settle;
          return yield* body({
            play,
            behind: () => pathsBehind(history),
            tracked,
            asked: Effect.map(requests, ({ length }) => length),
            made: created,
            ended,
          });
        }),
      options
    );

const fillEntry = (
  play: Parameters<Parameters<typeof borrow.scenario>[2]>[0]["play"]
) =>
  Effect.gen(function* () {
    yield* play.type(borrow.collateralAmount, "1");
    yield* play.type(borrow.borrowAmount, "25");
    yield* play.click(borrow.reviewBorrow);
  });

const actionId = ActionId.make("action");
const positionParams = {
  integrationId: stake.id,
  balanceId: BalanceDataKey.make("default"),
};
const position = YieldFlowRoute.PositionDetails({ params: positionParams });
const exitReview = YieldFlowRoute.PositionExitReview({
  params: positionParams,
  search: { intake: exitFlow().intake },
});

const manageReview = YieldFlowRoute.PositionManageReview({
  params: positionParams,
  search: { intake: claimFlow().intake },
});

type Flow = Readonly<{
  run: <A, E, R>(
    phase: Phase,
    body: (world: World) => Effect.Effect<A, E, R>
  ) => Effect.Effect<A, unknown, unknown>;
  controls: ReadonlyArray<Control>;
  phases: ReadonlyArray<Phase>;
  /** The history on Review, and once the flow ended. */
  review: ReadonlyArray<string>;
  ended: ReadonlyArray<string>;
}>;

const phases = [
  "nothing sent",
  "signing",
  "waiting for a Safe's owners",
  "sent and confirming",
  "complete",
] as const satisfies ReadonlyArray<Phase>;

const flows: Readonly<Record<string, Flow>> = {
  "Earn's flow": {
    run: yieldFlow(earn.review, { trail: "tabs.earn" }) as Flow["run"],
    controls: ["the footer", "the page header", "the Compact header"],
    phases: [
      ...phases,
      "held by the host",
      "signing a Direct Transaction",
      "a Direct Transaction only",
      "signing after a Direct Transaction",
    ],
    review: ["/", "/review"],
    ended: ["/"],
  },
  "a position's Exit": {
    run: yieldFlow(exitReview, { placement: "pane" }) as Flow["run"],
    controls: ["the footer", "the position header", "the Compact header"],
    phases: [...phases, "held by the host"],
    review: ["/", YieldFlowRoute.printPath(exitReview)],
    // Opened from another page, the flow is replaced by its position.
    ended: ["/", YieldFlowRoute.printPath(position)],
  },
  "a position's Manage": {
    run: yieldFlow(manageReview) as Flow["run"],
    controls: ["the footer", "the position header", "the Compact header"],
    phases: ["sent and confirming", "held by the host"],
    review: ["/", YieldFlowRoute.printPath(manageReview)],
    ended: ["/", YieldFlowRoute.printPath(position)],
  },
  "the Borrow entry's flow": {
    run: borrowFlow(fillEntry) as Flow["run"],
    controls: ["the footer", "the page header", "the Compact header"],
    phases,
    review: ["/borrow", "/borrow/review"],
    ended: ["/borrow"],
  },
  "a market position's flow": {
    run: borrowFlow(() =>
      openPosition.pipe(Effect.andThen(openSwitch("WETH")))
    ) as Flow["run"],
    controls: ["the footer", "the page header", "the Compact header"],
    phases,
    review: [
      "/borrow",
      `/positions/borrow/${marketId}`,
      `/positions/borrow/${marketId}/review`,
    ],
    ended: ["/borrow", `/positions/borrow/${marketId}`],
  },
};

/** What leaving in each phase does, in every flow and by every control. */
const endings: Record<
  Phase,
  Readonly<{ asks: boolean; lands: "review" | "ended" }>
> = {
  "nothing sent": { asks: false, lands: "review" },
  // Its request stays open in the wallet, which can still send it.
  signing: { asks: true, lands: "ended" },
  "waiting for a Safe's owners": { asks: true, lands: "ended" },
  "sent and confirming": { asks: true, lands: "ended" },
  "held by the host": { asks: false, lands: "ended" },
  "signing a Direct Transaction": { asks: true, lands: "review" },
  "a Direct Transaction only": { asks: true, lands: "review" },
  "signing after a Direct Transaction": { asks: true, lands: "ended" },
  complete: { asks: false, lands: "ended" },
};

const cases = Object.entries(flows).flatMap(([name, flow]) =>
  flow.phases.flatMap((phase) =>
    flow.controls.map((control) => [name, phase, control, flow] as const)
  )
);

describe("Leaving a Transaction Flow", () => {
  it.effect.each(cases)("%s, %s, by %s", ([, phase, control, flow]) => {
    const { asks, lands } = endings[phase];
    return flow.run(phase, (world) =>
      Effect.gen(function* () {
        const asked = yield* world.asked;
        const made = yield* world.made;
        yield* press(world, control, { asks });

        assert.deepStrictEqual(world.behind(), flow[lands]);
        yield* lands === "review"
          ? world.play.expect(confirm).toBeDisabled(false)
          : world.play.expect(confirm).toBeAbsent();
        assert.strictEqual(
          (yield* world.tracked).filter(
            (event) => event === "Action steps cancelled"
          ).length,
          lands === "review" ? 1 : 0
        );
        // Passing Review on the way out neither signs nor prepares an action.
        assert.strictEqual(yield* world.asked, asked);
        assert.strictEqual(yield* world.ended, 1);
        if (lands === "ended") assert.strictEqual(yield* world.made, made);
      })
    ) as Effect.Effect<void>;
  });
});

describe("What a Transaction Flow announces", () => {
  it.effect.each([
    [
      "Earn's flow",
      "signing",
      "Step 1 of 2 · Approval. Waiting for signature. Check your wallet. Approve the Approval transaction",
    ],
    [
      "Earn's flow",
      "nothing sent",
      "Cancelled in wallet. Nothing was sent. Try again",
    ],
    [
      "Earn's flow",
      "waiting for a Safe's owners",
      "Step 1 of 2 · Approval. In progress. Waiting for the Safe's owners to approve",
    ],
    ["Earn's flow", "complete", "Successfully staked"],
    [
      "the Borrow entry's flow",
      "signing",
      "Waiting for signature. Check your wallet.",
    ],
    ["the Borrow entry's flow", "complete", "Borrow complete"],
  ] as const)("%s, %s", ([name, phase, text]) => {
    const flow = flows[name];
    if (flow === undefined) throw new Error(`No flow ${name}`);
    return flow.run(phase, ({ play }) =>
      Effect.gen(function* () {
        yield* play
          .expect(
            Locator.and(
              HtmlLocator.role("status"),
              Locator.text(text, { exact: false })
            )
          )
          .toHaveCount(1);
        if (phase === "complete") {
          yield* play
            .expect(
              HtmlLocator.role("heading", { name: new RegExp(`^${text}`) })
            )
            .toHaveCount(1);
        }
      })
    ) as Effect.Effect<void>;
  });
});

describe("A flow's page while it leaves", () => {
  it.effect.each([
    ["Steps", "sent and confirming", earn.steps, "Leave"],
    ["Complete", "complete", earn.complete, "Done"],
  ] as const)("keeps drawing %s with its figures", ([, phase, page, action]) =>
    yieldFlow(earn.review, { exiting: true })(phase, (world) =>
      Effect.gen(function* () {
        yield* press(world, "the Compact header", {
          asks: phase !== "complete",
        });

        assert.deepStrictEqual(world.behind(), ["/"]);
        yield* world.play
          .expect(Locator.inside(page, button(action)))
          .toHaveCount(1);
      })
    )
  );
});

describe("Leaving for another page while the flow is still drawn", () => {
  it.effect.each(
    [
      YieldFlowRoute.Activity(),
      YieldFlowRoute.Positions(),
      YieldFlowRoute.Borrow(),
    ].map((route) => [YieldFlowRoute.printPath(route), route] as const)
  )("stops running a request the host holds: %s", ([, route]) =>
    yieldFlow(earn.review, { exiting: true })("held by the host", (world) =>
      Effect.gen(function* () {
        assert.strictEqual(yield* world.ended, 0);
        yield* Router.push(YieldFlowRoute, route).effect;
        yield* TestHost.settle;

        yield* world.play.expect(dialog).toBeAbsent();
        assert.strictEqual(yield* world.ended, 1);
      })
    )
  );

  it.effect.each(
    [
      BorrowFlowRoute.Earn(),
      BorrowFlowRoute.Positions(),
      BorrowFlowRoute.Activity(),
    ].map((route) => [BorrowFlowRoute.printPath(route), route] as const)
  )("stops running a Borrow action: %s", ([, route]) =>
    borrowFlow(fillEntry)("nothing sent", (world) =>
      Effect.gen(function* () {
        assert.strictEqual(yield* world.ended, 0);
        yield* Router.push(BorrowFlowRoute, route).effect;
        yield* TestHost.settle;

        assert.strictEqual(yield* world.ended, 1);
      })
    )
  );

  it.effect("opens no Steps for a vault deposit planned afterwards", () =>
    earn.scenarioOver(YieldOpportunity.toLayer(earn.answering(vault)))(
      (history) =>
        Effect.gen(function* () {
          const planned = yield* Deferred.make<void>();
          const workflows = yield* earn.scriptedWorkflows([]);
          const seed = yield* instanceSeed({ apiKey: "key" });
          const play = yield* HtmlPlay.make(
            earn.app(previewing(vaultAction), seed, {
              exiting: true,
              plans: wrapPlans(Deferred.await(planned)),
              start: depositReview,
            }),
            Router.props(YieldFlowRoute)
          ).pipe(Effect.provide(workflows.services));
          yield* play.click(earn.stakeButton);
          yield* play.expect(confirm).toBeDisabled(false);
          yield* play.click(confirm);

          yield* Router.push(YieldFlowRoute, YieldFlowRoute.Positions()).effect;
          yield* TestHost.settle;
          yield* Deferred.succeed(planned, undefined);
          yield* TestHost.settle;

          assert.deepStrictEqual(pathsBehind(history), [
            "/",
            "/review",
            "/positions",
          ]);
          assert.deepStrictEqual(yield* workflows.requests, []);
        })
    )
  );

  it.effect("opens no Steps for a Borrow action created afterwards", () =>
    Effect.gen(function* () {
      const created = yield* Deferred.make<void>();
      yield* borrow.scenario(
        [],
        {
          executeAction: () =>
            Deferred.await(created).pipe(
              Effect.as(Schema.decodeSync(Action)(borrow.createdAction()))
            ),
        },
        ({ play, history, requests }) =>
          Effect.gen(function* () {
            yield* fillEntry(play);
            yield* play.click(confirm);

            yield* Router.push(BorrowFlowRoute, BorrowFlowRoute.Positions())
              .effect;
            yield* TestHost.settle;
            yield* Deferred.succeed(created, undefined);
            yield* TestHost.settle;

            assert.deepStrictEqual(pathsBehind(history), [
              "/borrow",
              "/borrow/review",
              "/positions",
            ]);
            assert.deepStrictEqual(yield* requests, []);
          })
      );
    })
  );
});

describe("Leaving a deposit's open request after its wrap", () => {
  it.effect("names the token to deposit next instead of wrapping more", () =>
    yieldFlow(earn.review)("signing after a Direct Transaction", (world) =>
      Effect.gen(function* () {
        yield* world.play.click(button("Leave"));
        yield* world.play
          .expect(dialog)
          .toHaveText(
            /can still be approved there\. Your tokens are already wrapped as cUSDC\. If you leave without approving it, choose cUSDC for your next deposit/
          );
      })
    )
  );
});

describe("View position", () => {
  it.effect("ends an Earn flow first, so Back skips it", () =>
    yieldFlow(earn.review)("complete", (world) =>
      Effect.gen(function* () {
        yield* world.play.click(button("View position"));
        yield* TestHost.settle;
        assert.deepStrictEqual(world.behind(), [
          "/",
          YieldFlowRoute.printPath(position),
        ]);

        yield* Router.Back.make().effect;
        yield* world.play.expect(earn.stakeButton).toHaveCount(1);
        assert.deepStrictEqual(world.behind(), ["/"]);
      })
    )
  );

  it.effect("returns a position's flow to the position it opened from", () =>
    yieldFlow(exitReview)("complete", (world) =>
      Effect.gen(function* () {
        yield* world.play.click(button("View position"));
        yield* TestHost.settle;
        assert.deepStrictEqual(world.behind(), [
          "/",
          YieldFlowRoute.printPath(position),
        ]);
      })
    )
  );

  it.effect("ends a Borrow entry's flow first, so Back skips it", () =>
    borrowFlow(fillEntry, {
      account: makeBorrowAccountSnapshot({
        supplyBalances: [makeBorrowSupplyBalanceDto()],
      }),
    })("complete", (world) =>
      Effect.gen(function* () {
        yield* world.play.click(button("View position"));
        yield* TestHost.settle;
        assert.deepStrictEqual(world.behind(), [
          "/borrow",
          `/positions/borrow/${marketId}`,
        ]);

        yield* Router.Back.make().effect;
        yield* world.play.expect(borrow.enterAmounts).toHaveCount(1);
      })
    )
  );
});

type Sessionless<Route> = ReadonlyArray<
  readonly [route: Route, lands: Array<string>]
>;

/** Every flow's Steps and Complete, and the page the flow starts from. */
const sessionless: Sessionless<YieldFlowRoute> = [
  [YieldFlowRoute.EarnSteps(), ["/"]],
  [YieldFlowRoute.EarnComplete(), ["/"]],
  ...[
    YieldFlowRoute.PositionStakeSteps({ params: positionParams }),
    YieldFlowRoute.PositionStakeComplete({ params: positionParams }),
    YieldFlowRoute.PositionExitSteps({ params: positionParams }),
    YieldFlowRoute.PositionExitComplete({ params: positionParams }),
    YieldFlowRoute.PositionManageSteps({ params: positionParams }),
    YieldFlowRoute.PositionManageComplete({ params: positionParams }),
  ].map((route): Sessionless<typeof route>[number] => [
    route,
    ["/", YieldFlowRoute.printPath(position)],
  ]),
  ...[
    YieldFlowRoute.ActivityActionSteps({ params: { actionId } }),
    YieldFlowRoute.ActivityActionComplete({ params: { actionId } }),
  ].map((route): Sessionless<typeof route>[number] => [
    route,
    ["/", "/activity/action"],
  ]),
];

const borrowSessionless: Sessionless<BorrowFlowRoute> = [
  [BorrowFlowRoute.BorrowSteps(), ["/borrow"]],
  [BorrowFlowRoute.BorrowComplete(), ["/borrow"]],
  ...[
    BorrowFlowRoute.BorrowPositionSteps({ params: { marketId } }),
    BorrowFlowRoute.BorrowPositionComplete({ params: { marketId } }),
  ].map((route): Sessionless<typeof route>[number] => [
    route,
    ["/borrow", `/positions/borrow/${marketId}`],
  ]),
];

describe("Steps or Complete opened with no Flow Session", () => {
  it.effect.each(
    sessionless.map(
      ([route, lands]) =>
        [YieldFlowRoute.printPath(route), route, lands] as const
    )
  )("%s leaves for the page its flow starts from", ([, route, lands]) =>
    earn.scenario((history) =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        yield* HtmlPlay.make(
          earn.app(
            PreviewYieldAction.toLayer(() => Effect.never),
            seed
          ),
          Router.props(YieldFlowRoute)
        );
        yield* Router.push(YieldFlowRoute, route).effect;
        yield* TestHost.settle;
        assert.deepStrictEqual(pathsBehind(history), lands);
      })
    )
  );

  it.effect.each(
    borrowSessionless.map(
      ([route, lands]) =>
        [BorrowFlowRoute.printPath(route), route, lands] as const
    )
  )("%s leaves for the page its flow starts from", ([, route, lands]) =>
    borrow.scenario([], {}, ({ history }) =>
      Effect.gen(function* () {
        yield* Router.push(BorrowFlowRoute, route).effect;
        yield* TestHost.settle;
        assert.deepStrictEqual(pathsBehind(history), lands);
      })
    )
  );
});

describe("A deep link to a pending action beside its Steps", () => {
  const { intake } = claimFlow();
  const openLink = (linked: typeof intake) =>
    Router.push(
      YieldFlowRoute,
      YieldFlowRoute.PositionManageReview({
        params: positionParams,
        search: { intake: linked },
      })
    ).effect;

  it.effect("leaves for the position when it is the same claim, grown", () =>
    yieldFlow(manageReview)("signing", (world) =>
      Effect.gen(function* () {
        // The rewards accrued since, which their claim's passthrough names.
        yield* openLink({
          ...intake,
          amount: { amount: "2", token: intake.interactedToken },
          request: { ...intake.request, passthrough: "claim of 2" },
        });
        yield* world.play.click(Locator.inside(dialog, button("Leave")));
        yield* TestHost.settle;

        assert.deepStrictEqual(world.behind(), [
          "/",
          YieldFlowRoute.printPath(position),
        ]);
        yield* world.play.expect(confirm).toBeAbsent();
        assert.strictEqual(yield* world.asked, 1);
      })
    )
  );

  it.effect("opens the Review of another action", () =>
    yieldFlow(manageReview)("signing", (world) =>
      Effect.gen(function* () {
        yield* openLink({
          ...intake,
          request: { ...intake.request, action: "RESTAKE_REWARDS" },
        });
        yield* world.play.click(Locator.inside(dialog, button("Leave")));
        yield* world.play.expect(confirm).toBeDisabled(false);
      })
    )
  );
});

describe("Switching collateral beside a Borrow flow", () => {
  const onPosition = ["/borrow", `/positions/borrow/${marketId}`];
  const review = `/positions/borrow/${marketId}/review`;
  const reviewed = (symbol: string) =>
    Locator.text(`Disable ${symbol} as collateral`);

  it.effect.each(["the footer", "the page header"] as const)(
    "leaves for the position past both Reviews once sent, by %s",
    (control) =>
      borrowFlow(() =>
        openPosition.pipe(
          Effect.andThen(openSwitch("WETH")),
          Effect.andThen(openSwitch("WBTC"))
        )
      )("sent and confirming", (world) =>
        Effect.gen(function* () {
          yield* press(world, control, { asks: true });
          assert.deepStrictEqual(world.behind(), onPosition);
          yield* world.play.expect(confirm).toBeAbsent();
        })
      )
  );

  it.effect("cancels back to the Review it confirmed", () =>
    borrowFlow(() =>
      openPosition.pipe(
        Effect.andThen(openSwitch("WETH")),
        Effect.andThen(openSwitch("WBTC"))
      )
    )("nothing sent", (world) =>
      Effect.gen(function* () {
        yield* press(world, "the footer", { asks: false });
        assert.deepStrictEqual(world.behind(), [...onPosition, review, review]);
        yield* world.play.expect(reviewed("WBTC")).toHaveCount(1);
      })
    )
  );

  it.effect.each([
    ["signing", true],
    ["waiting for a Safe's owners", true],
    ["sent and confirming", true],
    ["complete", false],
  ] as const)(
    "leaves for the position when pressed again, its figures moved, while %s",
    ([phase, asks]) =>
      borrowFlow(() => openPosition.pipe(Effect.andThen(openSwitch("WETH"))))(
        phase,
        (world) =>
          Effect.gen(function* () {
            const asked = yield* world.asked;
            yield* openSwitch("WETH", "3");
            if (asks) {
              yield* world.play.click(Locator.inside(dialog, button("Leave")));
            }
            yield* TestHost.settle;

            assert.deepStrictEqual(world.behind(), onPosition);
            yield* world.play.expect(confirm).toBeAbsent();
            assert.strictEqual(yield* world.made, 1);
            assert.strictEqual(yield* world.asked, asked);
          })
      )
  );

  it.effect("is reviewed again when pressed again with nothing sent", () =>
    borrowFlow(() => openPosition.pipe(Effect.andThen(openSwitch("WETH"))))(
      "nothing sent",
      (world) =>
        Effect.gen(function* () {
          yield* openSwitch("WETH", "3");
          yield* world.play.expect(reviewed("WETH")).toHaveCount(1);
          yield* world.play.expect(confirm).toBeDisabled(false);
        })
    )
  );

  it.effect("opens another collateral's Review while one is sent", () =>
    borrowFlow(() => openPosition.pipe(Effect.andThen(openSwitch("WETH"))))(
      "sent and confirming",
      (world) =>
        Effect.gen(function* () {
          yield* openSwitch("WBTC");
          yield* world.play.click(Locator.inside(dialog, button("Leave")));
          yield* world.play.expect(reviewed("WBTC")).toHaveCount(1);
          yield* world.play.expect(confirm).toBeDisabled(false);

          // Back passes the Steps it left, never the Review already sent.
          yield* world.play.click(Locator.testId("transaction-flow-back"));
          yield* TestHost.settle;
          assert.deepStrictEqual(world.behind(), onPosition);
          yield* world.play.expect(confirm).toBeAbsent();
        })
    )
  );

  it.effect("opens another collateral's Review from Complete", () =>
    borrowFlow(() => openPosition.pipe(Effect.andThen(openSwitch("WETH"))))(
      "complete",
      (world) =>
        Effect.gen(function* () {
          yield* openSwitch("WBTC");
          yield* world.play.expect(reviewed("WBTC")).toHaveCount(1);
          yield* world.play.click(confirm);
          yield* world.play.expect(borrow.complete).toHaveCount(1);

          yield* press(world, "the footer", { asks: false });
          assert.deepStrictEqual(world.behind(), onPosition);
        })
    )
  );
});
