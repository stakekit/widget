import { Context, Effect, Layer } from "effect";

import { HostWindow } from "./router.ts";

/**
 * Leaves the widget for another document (spec §7), such as Ledger Live's
 * desktop `ledgerlive://earn` redirect from the Complete page. A service, so
 * tests observe the navigation instead of following it.
 */
export class ExternalNavigation extends Context.Service<
  ExternalNavigation,
  { readonly assign: (url: string) => Effect.Effect<void> }
>()("@stakekit/widget-next/services/navigation/ExternalNavigation") {
  /** Navigates the element's document. */
  static readonly layer = Layer.effect(
    ExternalNavigation,
    HostWindow.useSync((window) =>
      ExternalNavigation.of({
        assign: (url) => Effect.sync(() => window.location.assign(url)),
      })
    )
  );
}
