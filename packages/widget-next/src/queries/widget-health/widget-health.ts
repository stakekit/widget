import { Effect, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { HealthStatus } from "#legacy/domain/health/models.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiReadError } from "../conventions.ts";

/**
 * The API's health (spec §7): polled every 30 seconds while the widget is
 * shown, so maintenance starts and ends without a reload.
 */
export class WidgetHealth extends Query.Service<WidgetHealth>()(
  "@stakekit/widget-next/queries/WidgetHealth",
  {
    success: HealthStatus,
    error: ApiReadError,
    staleTime: "30 seconds",
    refetchInterval: "30 seconds",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return () => source.getHealth;
    })
  );
}

/**
 * Maintenance follows the last known health: a failed poll after a healthy
 * one is a transient fact about the refetch, not an outage. A check that has
 * never succeeded fails closed, including while it retries.
 */
export const isUnderMaintenance = (
  health: AsyncResult.AsyncResult<HealthStatus, ApiReadError>
): boolean =>
  Option.match(AsyncResult.value(health), {
    onNone: () => AsyncResult.isFailure(health),
    onSome: ({ status }) => status !== "OK",
  });
