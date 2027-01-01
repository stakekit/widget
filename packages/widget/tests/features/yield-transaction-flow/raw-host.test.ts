/**
 * The Yield flow over a Raw External Provider: a request the host has not
 * answered closes Confirm until it does, and the host's live list of
 * enterable yields closes an entry's Review.
 */
import { assert, describe, it } from "@effect/vitest";
import type { Connector } from "@wagmi/core";
import { DateTime, Deferred, Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import {
  ActionId,
  TransactionHash,
  TransactionId,
} from "../../../src/domain/identity/identifiers.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import type { SKRawExternalProviders } from "../../../src/public-api/types.ts";
import { checkHostConfiguration } from "../../../src/services/config/host-configuration.ts";
import { WalletOutcomeUnknownError } from "../../../src/services/wallet/wallet-errors.ts";
import { decliningRawWallet } from "../../support/host-wallet.ts";
import { instanceSeed, plainConnect } from "../../support/instance-seed.ts";
import { mockConnector, rawConnector } from "../../support/wallet.ts";
import { exitFlow, owner, previewedAction, stake } from "./fixtures.ts";
import {
  app,
  type AppOptions,
  cancelled,
  confirm,
  scenario,
  scriptedWorkflows,
  stakeButton,
  steps,
  type WalletAnswer,
} from "./flow-harness.ts";

const rawHost = (enterableYieldIds?: ReadonlyArray<string>) =>
  ({
    apiKey: "key",
    externalProviders: {
      type: "raw",
      provider: decliningRawWallet,
      currentAddress: owner.address,
      ...(enterableYieldIds && { enterableYieldIds }),
    } satisfies SKRawExternalProviders,
  }) as const;

/**
 * Each preview is a new action with new transactions, as the API's are, also
 * for a flow opened again.
 */
const preview = PreviewYieldAction.toLayer(
  Effect.sync(() => {
    const previewed = () =>
      Effect.gen(function* () {
        const count = (previews += 1);
        const action = previewedAction();
        return {
          _tag: "Previewed" as const,
          action: {
            ...action,
            id: ActionId.make(`action-${count}`),
            transactions: action.transactions.map((transaction, index) => ({
              ...transaction,
              id: TransactionId.make(`transaction-${count}-${index}`),
            })),
          },
          previewedAt: yield* DateTime.now,
        };
      });
    return previewed;
  })
);
let previews = 0;

const leave = Locator.inside(
  HtmlLocator.role("alertdialog"),
  HtmlLocator.role("button", { name: "Leave" })
);
const review = Locator.testId("yield-review");

/**
 * Earn's flow on a new Review, after the user left the last one's Steps before
 * the wallet answered its request with `answer`.
 */
const leftUnanswered = Effect.fn("leftUnanswered")(function* (
  history: Router.History & { readonly go: (delta: number) => void },
  connector: Connector = rawConnector
) {
  const answer = yield* Deferred.make<
    Effect.Success<WalletAnswer>,
    Effect.Error<WalletAnswer>
  >();
  const workflows = yield* scriptedWorkflows(
    [Deferred.await(answer), Effect.never],
    owner,
    { connector }
  );
  const seed = yield* instanceSeed(rawHost());
  const play = yield* HtmlPlay.make(
    app(preview, seed),
    Router.props(YieldFlowRoute)
  ).pipe(Effect.provide(workflows.services));
  yield* play.click(stakeButton);
  yield* play.expect(confirm).toBeDisabled(false);
  yield* play.click(confirm);
  yield* play.expect(steps).toHaveCount(1);
  yield* TestHost.settle;

  history.go(-1);
  yield* play.click(leave);
  yield* play.click(stakeButton);
  yield* play.expect(review).toHaveCount(1);
  yield* TestHost.settle;
  return { answer, play, requests: workflows.requests };
});

describe("A request the raw host has not answered", () => {
  it.effect("keeps Confirm closed on every Review after it", () =>
    scenario((history) =>
      Effect.gen(function* () {
        const { play, requests } = yield* leftUnanswered(history);

        yield* play.expect(confirm).toBeDisabled();
        yield* play.expect(review).toHaveText(/hasn’t answered/);

        // Nothing holds the user here, and Earn starts no second action.
        history.go(-1);
        yield* play.click(stakeButton);
        yield* play.expect(review).toHaveText(/hasn’t answered/);
        yield* play.expect(confirm).toBeDisabled();
        assert.strictEqual((yield* requests).length, 1);
      })
    )
  );

  it.effect("opens Confirm once the user declined it", () =>
    scenario((history) =>
      Effect.gen(function* () {
        const { answer, play, requests } = yield* leftUnanswered(history);

        yield* Deferred.complete(answer, cancelled);
        yield* play.expect(confirm).toBeDisabled(false);
        yield* play.click(confirm);
        yield* play.expect(steps).toHaveCount(1);
        yield* TestHost.settle;
        assert.strictEqual((yield* requests).length, 2);
      })
    )
  );

  for (const [name, answered] of [
    [
      "was sent",
      Effect.succeed({
        broadcasted: true,
        signedTx: TransactionHash.make("0xsent"),
      }),
    ],
    [
      "may have been sent",
      Effect.fail(new WalletOutcomeUnknownError({ cause: "no answer" })),
    ],
  ] satisfies ReadonlyArray<readonly [string, WalletAnswer]>) {
    it.effect(`ends the flow where it started once it ${name}`, () =>
      scenario((history) =>
        Effect.gen(function* () {
          const { answer, play, requests } = yield* leftUnanswered(history);

          yield* Deferred.complete(answer, answered);
          yield* play.expect(stakeButton).toHaveCount(1);
          yield* play.expect(review).toBeAbsent();
          assert.strictEqual((yield* requests).length, 1);
        })
      )
    );
  }

  it.effect("holds no other wallet's user back", () =>
    scenario((history) =>
      Effect.gen(function* () {
        const { play, requests } = yield* leftUnanswered(
          history,
          mockConnector
        );

        yield* play.expect(confirm).toBeDisabled(false);
        yield* play.click(confirm);
        yield* play.expect(steps).toHaveCount(1);
        yield* TestHost.settle;
        assert.strictEqual((yield* requests).length, 2);
      })
    )
  );
});

describe("The raw host's list of enterable yields", () => {
  /** A Review open while the list has its yield, which then leaves it. */
  const closedWhileOpen = (start?: AppOptions["start"]) =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed(rawHost([stake.id]));
      const play = yield* HtmlPlay.make(
        app(preview, seed, start && { start }),
        Router.props(YieldFlowRoute)
      );
      yield* play.click(stakeButton);
      yield* play.expect(confirm).toBeDisabled(false);

      const host = rawHost([]);
      const next = checkHostConfiguration(
        host,
        { ...seed, host: rawHost([stake.id]) },
        plainConnect
      );
      if (next._tag !== "Accepted") return yield* Effect.die("not accepted");
      // The yield itself is not read again: the API may be failing.
      yield* seed.service.apply(next.configuration);
      return play;
    });

  it.effect("closes an entry's open Review", () =>
    scenario(() =>
      Effect.gen(function* () {
        const play = yield* closedWhileOpen();
        yield* play.expect(confirm).toBeDisabled();
        yield* play.expect(review).toHaveText(/closed to deposits/);
      })
    )
  );

  it.effect("leaves an exit's Review open", () =>
    scenario(() =>
      Effect.gen(function* () {
        const play = yield* closedWhileOpen(
          YieldFlowRoute.PositionExitReview({
            params: { integrationId: stake.id, balanceId: "default" },
            search: { intake: exitFlow().intake },
          })
        );
        yield* TestHost.settle;
        yield* play.expect(confirm).toBeDisabled(false);
      })
    )
  );
});
