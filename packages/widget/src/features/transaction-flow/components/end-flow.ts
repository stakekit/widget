import { Effect, Option, Predicate, Schema } from "effect";
import { Command, Router } from "effect/ui";

import { HistoryEntries } from "../../../services/navigation/router.ts";
import { held } from "../../../shared/effect/held-schema.ts";

/** A route value of the Layout's routes. */
const RouteValue = held(
  "Route",
  (value: unknown): value is { readonly _tag: string } =>
    Predicate.hasProperty(value, "_tag") && Predicate.isString(value._tag),
  Schema.Struct({ _tag: Schema.String })
);

/**
 * Ends a flow on `to`: back to the last entry in history that shows it, past
 * every entry the flow pushed, so Back from there never returns to the flow.
 * A flow with no such entry behind it replaces its own (`own`, by route tag).
 * `open` then opens over `to`.
 */
export class EndFlow extends Command.Service<EndFlow>()(
  "@stakekit/widget/features/transaction-flow/EndFlow",
  {
    args: {
      to: RouteValue,
      own: Schema.Array(Schema.String),
      open: Schema.NullOr(RouteValue),
    },
    success: Router.Outcome,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const history = yield* HistoryEntries;
      return ({ to, own, open }) =>
        Effect.suspend(() => {
          const { index } = router.location();
          const { parse, printPath } = router.routes;
          const behind = history
            .urls()
            .slice(0, index + 1)
            .map((url) => Option.getOrNull(parse(url)));
          const isOwn = (route: (typeof behind)[number] | undefined) =>
            route != null && own.includes(route._tag);
          // The user already left the flow another way.
          if (!isOwn(behind[index])) {
            return Effect.succeed<Router.Outcome>("navigated");
          }
          const shown = behind.findLastIndex(
            (route) => route !== null && printPath(route) === printPath(to)
          );
          const landing =
            shown === -1
              ? behind.findLastIndex((route) => !isOwn(route)) + 1
              : shown;
          const back =
            landing === index
              ? Effect.succeed<Router.Outcome>("navigated")
              : router.retry({ _tag: "Go", index: landing });
          return back.pipe(
            Effect.flatMap((outcome) =>
              outcome === "navigated"
                ? // Also drops a search the entry was opened with.
                  router.replace(to)
                : Effect.succeed(outcome)
            ),
            Effect.flatMap((outcome) =>
              outcome === "navigated" && open !== null
                ? router.push(open)
                : Effect.succeed(outcome)
            )
          );
          // Leaving the flow's routes ends the flow, which must not
          // interrupt the rest of the move.
        }).pipe(Effect.uninterruptible);
    })
  );
}
