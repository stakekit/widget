import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import {
  ActionCommand,
  ActionSimulation as ActionSimulationResult,
} from "../../domain/earn/action-models.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
import { ApiInputReadError } from "../conventions.ts";

/**
 * An estimate of what an enter or exit of one Yield, address and amount
 * costs, without creating it. Each typed amount is its own entry: it waits
 * 400 ms for the amount to settle, and an amount the page stops asking for
 * abandons its wait or request, so typing on never lands a stale estimate.
 * A settled estimate stays cached like any other entry: a page coming back
 * to the same amount shows it at once while it refetches.
 */
export class ActionSimulation extends Query.Service<ActionSimulation>()(
  "@stakekit/widget/queries/ActionSimulation",
  {
    args: {
      command: ActionCommand,
      intent: Schema.Literals(["enter", "exit"]),
    },
    success: Schema.toType(ActionSimulationResult),
    error: ApiInputReadError,
    staleTime: 0,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (request) =>
        Effect.sleep("400 millis").pipe(
          Effect.andThen(() => source.simulateAction(request))
        );
    })
  );
}
