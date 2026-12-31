import { Context, Effect, Layer } from "effect";

import { isMobileWalletEnvironment } from "../../browser-environment.ts";

type WalletEnvironmentService = {
  readonly href: Effect.Effect<string>;
  readonly isMobileWallet: Effect.Effect<boolean>;
};

export class WalletEnvironment extends Context.Service<
  WalletEnvironment,
  WalletEnvironmentService
>()(
  "@stakekit/widget/services/wallet/internal/platform/wallet-environment/WalletEnvironment"
) {
  static readonly layer = Layer.succeed(
    WalletEnvironment,
    WalletEnvironment.of({
      href: Effect.sync(() =>
        typeof window === "undefined"
          ? "http://localhost/"
          : window.location.href
      ),
      isMobileWallet: Effect.sync(
        () => typeof window !== "undefined" && isMobileWalletEnvironment()
      ),
    })
  );
}
