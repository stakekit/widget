import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import {
  ActionCommand,
  ActionSimulation as ActionSimulationResult,
} from "#legacy/domain/earn/action-models.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiInputReadError } from "../conventions.ts";

/**
 * An estimate of what an enter or exit of one Yield, address and amount
 * costs, without creating it. Each typed amount is its own entry: it waits
 * 400 ms for the amount to settle and is dropped the moment nothing watches
 * it, so typing on interrupts the wait or the request of the amount it
 * replaces, and a stale estimate never lands.
 */
export class ActionSimulation extends Query.Service<ActionSimulation>()(
  "@stakekit/widget-next/queries/ActionSimulation",
  {
    args: {
      command: ActionCommand,
      intent: Schema.Literals(["enter", "exit"]),
    },
    success: Schema.toType(ActionSimulationResult),
    error: ApiInputReadError,
    staleTime: 0,
    idleTimeToLive: 0,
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
