import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { TestClock } from "effect/testing";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { ActionSimulation } from "../../../src/queries/action-simulation/action-simulation.ts";
import type { ActionSimulationRequest } from "../../../src/services/api/resource-sources.ts";
import { yieldApiYieldFixture } from "../../fixtures/index.ts";
import {
  advance,
  queryTestLayer,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x1234567890123456789012345678901234567890"
);

const argsFor = (amount: string): ActionSimulationRequest => ({
  command: {
    address,
    arguments: { amount },
    yieldId: yieldApiYieldFixture().id,
  },
  intent: "enter",
});

const provideSimulation = (
  simulateAction: (request: ActionSimulationRequest) => Effect.Effect<never>
) =>
  Effect.provide(
    queryTestLayer(
      ActionSimulation.layer.pipe(
        Layer.provide(yieldResourceSourceLayer({ simulateAction }))
      )
    )
  );

/** An amount field whose estimate follows what is typed, as Earn's does. */
const EstimateMessage = UiSchema.TaggedEnum({
  Typed: { amount: Schema.String },
});

const AmountEstimate = Html.component({
  name: "AmountEstimate",
  model: Schema.Struct({ amount: Schema.String }),
  message: EstimateMessage,
  queries: {
    estimate: {
      query: ActionSimulation,
      args: ({ model }) =>
        model.amount === "" ? undefined : argsFor(model.amount),
    },
  },
}).make({
  init: () => ({ amount: "" }),
  update: { Typed: (_, { amount }) => ({ amount }) },
  view: (h, model) =>
    h.input
      .attrs({ "aria-label": "Amount" })
      .value(model.amount)
      .on("input", ({ value }) => EstimateMessage.Typed({ amount: value })),
});

describe("ActionSimulation", () => {
  it.effect(
    "simulates only the amount the user settled on, not each one typed before it",
    () => {
      const simulateAction = vi.fn(
        (_request: ActionSimulationRequest) => Effect.never
      );
      return Effect.gen(function* () {
        const play = yield* HtmlPlay.make(AmountEstimate, {});
        const amount = HtmlLocator.role("textbox", { name: "Amount" });

        // Typing "1", then "12": the estimate of "1" stops being watched
        // before its 400 ms wait ends, which interrupts the wait.
        yield* play.type(amount, "1");
        yield* TestClock.adjust("200 millis");
        yield* play.type(amount, "12");
        yield* TestClock.adjust("400 millis");
        yield* TestHost.settle;

        expect(simulateAction).toHaveBeenCalledTimes(1);
        expect(simulateAction.mock.calls[0]?.[0].command.arguments).toEqual({
          amount: "12",
        });
      }).pipe(
        Effect.provide(
          queryTestLayer(
            ActionSimulation.layer.pipe(
              Layer.provide(yieldResourceSourceLayer({ simulateAction }))
            )
          ).pipe(Layer.provideMerge(TestHost.layer()))
        )
      );
    }
  );

  it.effect("waits for the amount to settle before asking the API", () => {
    const simulateAction = vi.fn(
      (_request: ActionSimulationRequest) => Effect.never
    );
    return Effect.gen(function* () {
      yield* watch(ActionSimulation.changes(argsFor("5")));
      yield* advance("399 millis");
      expect(simulateAction).not.toHaveBeenCalled();

      yield* advance("1 millis");
      expect(simulateAction).toHaveBeenCalledTimes(1);
    }).pipe(provideSimulation(simulateAction));
  });
});
