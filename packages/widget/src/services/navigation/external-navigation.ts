import { Context, Effect, Layer } from "effect";

import { HostWindow } from "./router.ts";

/**
 * Opens another document beside the widget (spec §7), such as a KYC
 * provider's verification. A service, so tests observe the navigation instead
 * of following it.
 */
export class ExternalNavigation extends Context.Service<
  ExternalNavigation,
  {
    /** Opens `url` in a new tab that cannot reach the widget's window. */
    readonly openTab: (url: string) => Effect.Effect<void>;
  }
>()(
  "@stakekit/widget/services/navigation/external-navigation/ExternalNavigation"
) {
  /** Opens tabs from the element's document. */
  static readonly layer = Layer.effect(
    ExternalNavigation,
    HostWindow.useSync((window) =>
      ExternalNavigation.of({
        openTab: (url) =>
          Effect.sync(() => {
            window.open(url, "_blank", "noopener,noreferrer");
          }),
      })
    )
  );
}
