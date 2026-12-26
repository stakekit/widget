import { Context, Effect, Layer } from "effect";
import { Route, Router } from "effect/ui";

/** The window of the element's document, which may be an iframe's. */
export class HostWindow extends Context.Service<HostWindow, Window>()(
  "@stakekit/widget/services/navigation/router/HostWindow"
) {}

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
}): Layer.Layer<Router.Services, never, HostWindow> =>
  Layer.unwrap(
    Effect.gen(function* () {
      const window = yield* HostWindow;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() =>
          window.removeEventListener("beforeunload", confirmUnload)
        )
      );
      return Router.make({
        routes: options.routes,
        history: Router.memoryHistory(options.url),
        restore: false,
        onBlocked: (blocked) => {
          if (blocked) window.addEventListener("beforeunload", confirmUnload);
          else window.removeEventListener("beforeunload", confirmUnload);
        },
      });
    })
  );
