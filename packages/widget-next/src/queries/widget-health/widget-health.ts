import { Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { HealthStatus } from "#legacy/domain/health/models.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";

/** The health check failed: the API could not be read or answered badly. */
export class WidgetHealthError extends Schema.TaggedError<WidgetHealthError>()(
  "WidgetHealthError",
  {}
) {}

/**
 * The API's health (spec §7): polled every 30 seconds while the widget is
 * shown, so maintenance starts and ends without a reload.
 */
export class WidgetHealth extends Query.Service<WidgetHealth>()(
  "@stakekit/widget-next/queries/WidgetHealth",
  {
    success: HealthStatus,
    error: WidgetHealthError,
    staleTime: "30 seconds",
    refetchInterval: "30 seconds",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return () =>
        source.getHealth.pipe(Effect.mapError(() => new WidgetHealthError()));
    })
  );
}

/**
 * Maintenance follows the last known health: a failed poll after a healthy
 * one is a transient fact about the refetch, not an outage. A check that has
 * never succeeded fails closed.
 */
export const isUnderMaintenance = (
  health: AsyncResult.AsyncResult<HealthStatus, WidgetHealthError>
): boolean =>
  Option.match(AsyncResult.value(health), {
    onNone: () => AsyncResult.isFailure(health),
    onSome: ({ status }) => status !== "OK",
  });
