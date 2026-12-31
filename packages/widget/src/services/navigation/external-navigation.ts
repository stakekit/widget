import { Context, Effect, Layer } from "effect";

import { HostWindow } from "./router.ts";

/**
 * Leaves the widget for another document (spec §7), such as Ledger Live's
 * desktop `ledgerlive://earn` redirect from the Complete page, or opens one
 * beside it, such as a KYC provider's verification. A service, so tests
 * observe the navigation instead of following it.
 */
export class ExternalNavigation extends Context.Service<
  ExternalNavigation,
  {
    readonly assign: (url: string) => Effect.Effect<void>;
    /** Opens `url` in a new tab that cannot reach the widget's window. */
    readonly openTab: (url: string) => Effect.Effect<void>;
  }
>()(
  "@stakekit/widget/services/navigation/external-navigation/ExternalNavigation"
) {
  /** Navigates the element's document, or opens a tab from it. */
  static readonly layer = Layer.effect(
    ExternalNavigation,
    HostWindow.useSync((window) =>
      ExternalNavigation.of({
        assign: (url) => Effect.sync(() => window.location.assign(url)),
        openTab: (url) =>
          Effect.sync(() => {
            window.open(url, "_blank", "noopener,noreferrer");
          }),
      })
    )
  );
}
