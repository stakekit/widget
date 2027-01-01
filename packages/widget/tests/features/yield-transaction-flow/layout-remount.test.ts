/**
 * What a confidential deposit already sent when another Layout, or the same
 * one after maintenance, mounts over the Widget Instance's history.
 */
import { assert, describe, it } from "@effect/vitest";
import { Context, DateTime, Effect, Exit, Layer, Scope } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import {
  type DirectTransaction,
  DirectTransactionId,
} from "../../../src/domain/action/direct-transaction.ts";
import { TransactionHash } from "../../../src/domain/identity/identifiers.ts";
import {
  PlanConfidentialHandoff,
  PlanReviewConversion,
} from "../../../src/features/yield-transaction-flow/components/confidential-handoff.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { YieldOpportunity } from "../../../src/queries/yield-opportunity/yield-opportunity.ts";
import {
  HostWindow,
  WidgetHistory,
  widgetRouterLayer,
} from "../../../src/services/navigation/router.ts";
import { DirectTransactionLedgers } from "../../../src/services/transaction-workflow/direct-transaction-ledgers.ts";
import { confidentialFixture } from "../../fixtures/index.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { owner, vault, vaultAction, vaultEnterFlow } from "./fixtures.ts";
import {
  answering,
  app,
  cancelled,
  confirm,
  scenarioOver,
  scriptedWorkflows,
  stakeButton,
  type WalletAnswer,
} from "./flow-harness.ts";

const wrap: DirectTransaction = {
  approval: null,
  chainId: 11155111,
  data: "0x00",
  id: DirectTransactionId.make("conversion-wrap"),
  network: "ethereum-sepolia",
  to: confidentialFixture.cUsdc.address,
  type: "WRAP",
};

const wrapped: WalletAnswer = Effect.succeed({
  broadcasted: true,
  signedTx: TransactionHash.make("0xeeee"),
});

const deposit = vaultEnterFlow("underlying");
const start = YieldFlowRoute.EarnReview({
  search: deposit._tag === "Enter" ? { intake: deposit.intake } : {},
});

const leave = Locator.inside(
  HtmlLocator.role("alertdialog"),
  HtmlLocator.role("button", { name: "Leave" })
);
const retry = HtmlLocator.role("button", { name: "Try again" });

const previewed = PreviewYieldAction.toLayer(() =>
  Effect.map(DateTime.now, (previewedAt) => ({
    _tag: "Previewed" as const,
    action: vaultAction,
    previewedAt,
  }))
);

const hostWindow = {
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
} as unknown as Window;

/** Layouts that mount one after another over one Widget Instance. */
const widget = Effect.fn("test.widget")(function* (
  answers: ReadonlyArray<WalletAnswer>
) {
  const workflows = yield* scriptedWorkflows(answers, owner, {
    action: vaultAction,
    evmRpc: {
      awaitOutcome: ({ hash }) => Effect.succeed({ _tag: "Confirmed", hash }),
      estimateFee: () => Effect.succeed(0n),
      prepare: () => Effect.succeed("unsigned-wrap"),
    },
    zama: {
      countMissingOperatorGrants: () => Effect.succeed(0),
      planConversion: () => Effect.succeed([wrap]),
    },
  });
  const instance = yield* Layer.build(
    Layer.merge(WidgetHistory.layer("/"), DirectTransactionLedgers.layer)
  );
  const seed = yield* instanceSeed({ apiKey: "key" });
  const mountLayout = Effect.gen(function* () {
    const scope = yield* Scope.make();
    const router = yield* widgetRouterLayer({
      routes: YieldFlowRoute,
      urlOf: (url) => url,
    }).pipe(
      Layer.provide([
        Layer.succeed(HostWindow, hostWindow),
        Layer.succeedContext(instance),
      ]),
      Layer.buildWithScope(scope)
    );
    const services = Context.mergeAll(workflows.services, instance, router);
    const play = yield* HtmlPlay.make(
      app(previewed, seed, {
        start,
        plans: Layer.merge(
          PlanReviewConversion.layer,
          PlanConfidentialHandoff.layer
        ).pipe(Layer.provide(Layer.succeedContext(services))),
      }),
      Router.props(YieldFlowRoute)
    ).pipe(Effect.provide(services), Scope.provide(scope));
    yield* TestHost.settle;
    return {
      back: Context.get(router, Router.Router).back,
      play,
      unmount: Scope.close(scope, Exit.void),
    } as const;
  });
  /** Wraps, declines the deposit, and goes back to Review. */
  const declineDeposit = Effect.gen(function* () {
    const layout = yield* mountLayout;
    yield* layout.play.click(stakeButton);
    yield* layout.play.click(confirm);
    yield* layout.play.expect(retry).toHaveCount(1);
    yield* layout.back;
    yield* layout.play.click(leave);
    yield* layout.play.expect(confirm).toBeDisabled(false);
    return layout;
  });
  return {
    asked: Effect.map(workflows.requests, (ids) =>
      ids.map((id) => id.replace(/^.*:/, ""))
    ),
    declineDeposit,
    mountLayout,
  } as const;
});

const vaultScenario = scenarioOver(YieldOpportunity.toLayer(answering(vault)));

describe("A Layout that mounts on the Review of a deposit already wrapped", () => {
  it.effect("resumes the wrap instead of asking for it again", () =>
    vaultScenario(() =>
      Effect.gen(function* () {
        const { asked, declineDeposit, mountLayout } = yield* widget([
          wrapped,
          cancelled,
          cancelled,
        ]);
        yield* (yield* declineDeposit).unmount;

        const { play } = yield* mountLayout;
        yield* play.click(confirm);
        yield* play.expect(retry).toHaveCount(1);

        assert.deepStrictEqual(yield* asked, [
          "conversion-wrap",
          "deposit",
          "deposit",
        ]);
      })
    )
  );

  it.effect("wraps for the same deposit submitted again from Earn", () =>
    vaultScenario(() =>
      Effect.gen(function* () {
        const { asked, declineDeposit, mountLayout } = yield* widget([
          wrapped,
          cancelled,
          wrapped,
          cancelled,
        ]);
        yield* (yield* declineDeposit).unmount;

        const { back, play } = yield* mountLayout;
        yield* back;
        yield* play.click(stakeButton);
        yield* play.click(confirm);
        yield* play.expect(retry).toHaveCount(1);

        assert.deepStrictEqual(yield* asked, [
          "conversion-wrap",
          "deposit",
          "conversion-wrap",
          "deposit",
        ]);
      })
    )
  );
});
