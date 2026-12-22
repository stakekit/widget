/**
 * Review's preview (ported from the `previewYieldFlowAction` cases of the
 * old package's `yield-flow-operations.test.ts`): the action the wallet can
 * execute, or why there is none. The continued Activity action is 24's.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import {
  previewRequestOf,
  type YieldFlowIntake,
} from "../../../src/features/yield-transaction-flow/model/review.ts";
import type { ActionPreviewRequest } from "../../../src/services/api/operations.ts";
import {
  ApiRequestError,
  InputValidationError,
} from "../../../src/services/api/resource-sources.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";
import { outsideComponent } from "../../support/commands.ts";
import {
  makeTransactionWorkflowKit,
  ownerWalletState,
} from "../../support/transaction-workflow.ts";
import { enterFlow, exitFlow, owner } from "./fixtures.ts";

/** Previews `flow` against an API answering with `answer`, recording requests. */
const preview = (
  flow: YieldFlowIntake,
  answer: Effect.Effect<YieldAction, ApiRequestError | InputValidationError>
) =>
  Effect.gen(function* () {
    const requests: Array<ActionPreviewRequest> = [];
    const kit = yield* makeTransactionWorkflowKit({
      wallet: ownerWalletState(owner),
      yieldOperations: {
        previewAction: (request) =>
          Effect.sync(() => requests.push(request)).pipe(
            Effect.andThen(answer)
          ),
      },
    });
    const run = yield* PreviewYieldAction.pipe(
      Effect.provide(PreviewYieldAction.layer.pipe(Layer.provide(kit.layer)))
    );
    const outcome = yield* outsideComponent(
      run({ request: previewRequestOf(flow), confidential: null })
    );
    return { outcome, requests };
  });

const actionOf = (...statuses: ReadonlyArray<string>) =>
  yieldApiActionFixture({
    transactions: statuses.map((status, index) =>
      yieldApiTransactionFixture({
        id: `transaction-${index}`,
        status: status as never,
      })
    ),
  });

describe("Review preview", () => {
  it.effect.each([
    ["an entry", enterFlow(), "BLOCKED"],
    ["an exit", exitFlow(), "FAILED"],
  ] as const)(
    "rejects %s previewed with a transaction the wallet cannot execute",
    ([, flow, status]) =>
      Effect.gen(function* () {
        const { outcome, requests } = yield* preview(
          flow,
          Effect.succeed(actionOf(status))
        );

        expect(outcome).toEqual({ _tag: "Failed", failure: "InvalidAction" });
        expect(requests).toEqual([previewRequestOf(flow)]);
      })
  );

  it.effect("drops skipped transactions and keeps pending ones", () =>
    Effect.gen(function* () {
      const { outcome } = yield* preview(
        enterFlow(),
        Effect.succeed(actionOf("SKIPPED", "PENDING"))
      );

      expect(
        outcome._tag === "Previewed" &&
          outcome.action.transactions.map(({ id, status }) => [id, status])
      ).toEqual([["transaction-1", "PENDING"]]);
    })
  );

  it.effect("keeps an all-skipped preview without transactions", () =>
    Effect.gen(function* () {
      const { outcome } = yield* preview(
        enterFlow(),
        Effect.succeed(actionOf("SKIPPED"))
      );

      expect(
        outcome._tag === "Previewed" && outcome.action.transactions
      ).toEqual([]);
    })
  );

  it.effect("rejects an invalid request, never to be retried", () =>
    Effect.gen(function* () {
      const { outcome } = yield* preview(
        enterFlow(),
        Effect.fail(
          new InputValidationError({
            cause: new Error("invalid amount"),
            issue: "amount must be a decimal string",
            operation: "previewAction",
          })
        )
      );

      expect(outcome).toEqual({ _tag: "Failed", failure: "InvalidRequest" });
    })
  );

  it.effect.each([
    ["without copy of its own", { message: "ActionRefusedError" }, {}],
    ["without a presentable body", null, {}],
    [
      "with an error of its own",
      { message: "UnauthorizedError" },
      { refusal: "UnauthorizedError" },
    ],
  ] as const)(
    "fails an action refused %s, never to be retried",
    ([, body, named]) =>
      Effect.gen(function* () {
        const { outcome } = yield* preview(
          enterFlow(),
          Effect.fail(
            new ApiRequestError({
              cause: new Error("refused"),
              failure: { _tag: "ErrorStatus", body, status: 403 },
              operation: "previewAction",
            })
          )
        );

        expect(outcome).toEqual({
          _tag: "Failed",
          failure: "Refused",
          ...named,
        });
      })
  );

  it.effect("fails an unavailable preview as a request to retry", () =>
    Effect.gen(function* () {
      const { outcome } = yield* preview(
        enterFlow(),
        Effect.fail(
          new ApiRequestError({
            cause: new Error("temporarily unavailable"),
            failure: { _tag: "Unreachable" },
            operation: "previewAction",
          })
        )
      );

      expect(outcome).toEqual({ _tag: "Failed", failure: "Request" });
    })
  );
});
