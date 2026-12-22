import { Context, Effect, Layer } from "effect";
import { Route, Router } from "effect/ui";

/** The window of the element's document, which may be an iframe's. */
export class HostWindow extends Context.Service<HostWindow, Window>()(
  "@stakekit/widget/services/navigation/router/HostWindow"
) {}

/**
 * What the Router's history holds, which the Router itself doesn't tell: the
 * URL of every entry, by the index `Router.location` reports.
 */
export class HistoryEntries extends Context.Service<
  HistoryEntries,
  Readonly<{ urls: () => ReadonlyArray<string> }>
>()("@stakekit/widget/services/navigation/router/HistoryEntries") {}

/** Asks the browser to confirm leaving the page, as a held block does. */
const confirmUnload = (event: BeforeUnloadEvent) => {
  event.preventDefault();
};

/**
 * A Layout's Router (spec §4): in memory, starting at `url`, with
 * `restore: false` so a revisited page starts fresh. While a page holds a
 * block (Leave Confirmation), leaving the document asks first
 * (`beforeunload`), as today.
 */
export const widgetRouterLayer = (options: {
  readonly routes: Route.AnyUnion;
  readonly url: string;
}): Layer.Layer<Router.Services | HistoryEntries, never, HostWindow> =>
  Layer.unwrap(
    Effect.gen(function* () {
      const window = yield* HostWindow;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() =>
          window.removeEventListener("beforeunload", confirmUnload)
        )
      );
      const history = Router.memoryHistory(options.url);
      return Layer.merge(
        Router.make({
          routes: options.routes,
          history,
          restore: false,
          onBlocked: (blocked) => {
            if (blocked) window.addEventListener("beforeunload", confirmUnload);
            else window.removeEventListener("beforeunload", confirmUnload);
          },
        }),
        Layer.succeed(HistoryEntries, { urls: history.entries })
      );
    })
  );
