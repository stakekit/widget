import { Layer } from "effect";
import { type Route, Router } from "effect/ui";

import { HistoryEntries } from "../../src/services/navigation/router.ts";

/** The Widget's Router over a memory `history` the test reads and moves. */
export const testRouterLayer = (options: {
  readonly routes: Route.AnyUnion;
  readonly history: ReturnType<typeof Router.memoryHistory>;
}) =>
  Layer.merge(
    Router.memory({ ...options, restore: false }),
    Layer.succeed(HistoryEntries, {
      urls: options.history.entries,
      current: options.history.current,
    })
  );
