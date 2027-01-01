import { Context, Effect, Layer, Queue, Stream } from "effect";
import { Route, Router } from "effect/ui";

/** The window of the element's document, which may be an iframe's. */
export class HostWindow extends Context.Service<HostWindow, Window>()(
  "@stakekit/widget/services/navigation/router/HostWindow"
) {}

/** What the Router's history holds, which the Router itself doesn't tell. */
export class HistoryEntries extends Context.Service<
  HistoryEntries,
  Readonly<{
    /** The URL of every entry, by the index `Router.location` reports. */
    urls: () => ReadonlyArray<string>;
    /**
     * The entry shown: the same object whenever the user is back on it, in
     * another Layout too, and another one once the entry shows another page.
     */
    current: () => object;
  }>
>()("@stakekit/widget/services/navigation/router/HistoryEntries") {}

/** What the Router writes for one page: its URL and the Router's own state. */
type HistoryEntry = Readonly<{ url: string; state: unknown }>;

/**
 * A Widget Instance's history (spec §4), in memory and above its Layouts:
 * the page and the way back from it outlive the Layout that shows them.
 */
export class WidgetHistory extends Context.Service<
  WidgetHistory,
  Readonly<{
    /** For the Layout that mounts, each entry's URL as `urlOf` maps it. */
    mount: (urlOf: (url: string) => string) => Router.History;
    urls: () => ReadonlyArray<string>;
    /** The current entry's URL, then one per navigation. */
    current: Stream.Stream<string>;
  }>
>()("@stakekit/widget/services/navigation/router/WidgetHistory") {
  /** A history that starts at `url`. */
  static layer(url: string): Layer.Layer<WidgetHistory> {
    return Layer.sync(WidgetHistory, () => {
      const start: HistoryEntry = { url, state: undefined };
      const history = { entries: [start], index: 0 };
      const popped = new Set<Parameters<Router.History["listen"]>[0]>();
      const watchers = new Set<(url: string) => void>();
      const current = () => history.entries[history.index] ?? start;
      const moved = () => {
        for (const watcher of watchers) watcher(current().url);
      };
      const router: Router.History = {
        current,
        push: (pushed, state) => {
          history.index += 1;
          history.entries.splice(history.index, Infinity, {
            url: pushed,
            state,
          });
          moved();
        },
        replace: (replacement, state) => {
          history.entries[history.index] = { url: replacement, state };
          moved();
        },
        go: (delta) => {
          const target = history.index + delta;
          const entry = history.entries[target];
          if (delta === 0 || entry === undefined) return;
          history.index = target;
          moved();
          for (const listener of popped) listener(entry.url, entry.state);
        },
        // No route of the Widget's loads a page.
        load: () => undefined,
        listen: (listener) => {
          popped.add(listener);
          return () => {
            popped.delete(listener);
          };
        },
      };
      return WidgetHistory.of({
        mount: (urlOf) => {
          history.entries = history.entries.map((entry) => {
            const url = urlOf(entry.url);
            return url === entry.url ? entry : { ...entry, url };
          });
          return router;
        },
        urls: () => history.entries.map((entry) => entry.url),
        current: Stream.callback<string>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const watcher = (next: string) => {
                Queue.offerUnsafe(queue, next);
              };
              watcher(current().url);
              watchers.add(watcher);
              return watcher;
            }),
            (watcher) => Effect.sync(() => watchers.delete(watcher))
          )
        ),
      });
    });
  }
}

/** Asks the browser to confirm leaving the page, as a held block does. */
const confirmUnload = (event: BeforeUnloadEvent) => {
  event.preventDefault();
};

/**
 * A Layout's Router (spec §4), over the Widget Instance's history as `urlOf`
 * maps it to the Layout's routes, with `restore: false` so a revisited page
 * starts fresh. While a page holds a block (Leave Confirmation), leaving the
 * document asks first (`beforeunload`), as today.
 */
export const widgetRouterLayer = (options: {
  readonly routes: Route.AnyUnion;
  readonly urlOf: (url: string) => string;
}): Layer.Layer<
  Router.Services | HistoryEntries,
  never,
  HostWindow | WidgetHistory
> =>
  Layer.unwrap(
    Effect.gen(function* () {
      const window = yield* HostWindow;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() =>
          window.removeEventListener("beforeunload", confirmUnload)
        )
      );
      const widgetHistory = yield* WidgetHistory;
      const history = widgetHistory.mount(options.urlOf);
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
        Layer.succeed(HistoryEntries, {
          urls: widgetHistory.urls,
          current: history.current,
        })
      );
    })
  );
