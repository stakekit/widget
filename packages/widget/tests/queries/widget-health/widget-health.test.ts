import { describe, expect, it, vi } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import {
  isUnderMaintenance,
  WidgetHealth,
} from "../../../src/queries/widget-health/widget-health.ts";
import type { YieldResourceSource } from "../../../src/services/api/resource-sources.ts";
import {
  advance,
  flush,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const timestamp = DateTime.makeUnsafe(0);

const provideHealth = (
  getHealth: YieldResourceSource["Service"]["getHealth"]
) =>
  Effect.provide(
    queryTestLayer(
      WidgetHealth.layer.pipe(
        Layer.provide(yieldResourceSourceLayer({ getHealth }))
      )
    )
  );

describe("WidgetHealth", () => {
  it.effect("projects healthy and maintenance states", () => {
    let status: "FAIL" | "OK" = "OK";
    return Effect.gen(function* () {
      const health = yield* watch(WidgetHealth.changes({}));
      expect(isUnderMaintenance(health.latest())).toBe(false);

      status = "FAIL";
      yield* WidgetHealth.invalidate();
      yield* flush;
      expect(isUnderMaintenance(health.latest())).toBe(true);
    }).pipe(provideHealth(Effect.sync(() => ({ status, timestamp }))));
  });

  it.effect("fails with the request's error and recovers on retry", () => {
    let offline = true;
    const requestError = unreachable("yield-api-health");
    return Effect.gen(function* () {
      const health = yield* watch(WidgetHealth.changes({}));
      const failed = health.latest();

      expect(Option.getOrThrow(AsyncResult.error(failed))).toBe(requestError);
      expect(isUnderMaintenance(failed)).toBe(true);

      offline = false;
      yield* WidgetHealth.invalidate();
      yield* flush;
      expect(isUnderMaintenance(health.latest())).toBe(false);
    }).pipe(
      provideHealth(
        Effect.suspend(() =>
          offline
            ? Effect.fail(requestError)
            : Effect.succeed({ status: "OK" as const, timestamp })
        )
      )
    );
  });

  it.effect("keeps the last known health when a later poll fails", () => {
    let offline = false;
    return Effect.gen(function* () {
      const health = yield* watch(WidgetHealth.changes({}));
      expect(isUnderMaintenance(health.latest())).toBe(false);

      offline = true;
      yield* WidgetHealth.invalidate();
      yield* flush;
      expect(AsyncResult.isFailure(health.latest())).toBe(true);
      expect(isUnderMaintenance(health.latest())).toBe(false);
    }).pipe(
      provideHealth(
        Effect.suspend(() =>
          offline
            ? Effect.fail(unreachable("yield-api-health"))
            : Effect.succeed({ status: "OK" as const, timestamp })
        )
      )
    );
  });

  it.effect(
    "stays under maintenance while retrying a check that never succeeded",
    () => {
      let attempts = 0;
      return Effect.gen(function* () {
        const health = yield* watch(WidgetHealth.changes({}));
        expect(isUnderMaintenance(health.latest())).toBe(true);

        yield* WidgetHealth.invalidate();
        yield* flush;
        expect(health.latest().waiting).toBe(true);
        expect(isUnderMaintenance(health.latest())).toBe(true);
      }).pipe(
        provideHealth(
          Effect.suspend(() => {
            attempts += 1;
            return attempts === 1
              ? Effect.fail(unreachable("yield-api-health"))
              : Effect.never;
          })
        )
      );
    }
  );

  it.effect(
    "polls every 30 seconds while shown, skips while hidden, checks once when shown, and stops unwatched",
    () => {
      const getHealth = vi.fn(() => ({ status: "OK" as const, timestamp }));
      return Effect.gen(function* () {
        const health = yield* watch(WidgetHealth.changes({}));
        expect(getHealth).toHaveBeenCalledTimes(1);

        yield* advance("30 seconds");
        expect(getHealth).toHaveBeenCalledTimes(2);

        yield* TestQuery.setVisible(false);
        yield* advance("120 seconds");
        expect(getHealth).toHaveBeenCalledTimes(2);

        yield* TestQuery.setVisible(true);
        yield* flush;
        expect(getHealth).toHaveBeenCalledTimes(3);

        yield* advance("29 seconds");
        expect(getHealth).toHaveBeenCalledTimes(3);
        yield* advance("1 second");
        expect(getHealth).toHaveBeenCalledTimes(4);

        yield* health.stop;
        yield* advance("60 seconds");
        expect(getHealth).toHaveBeenCalledTimes(4);
      }).pipe(provideHealth(Effect.sync(getHealth)));
    }
  );
});
