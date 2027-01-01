import { Effect } from "effect";
import { Command } from "effect/ui";

import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";

/**
 * Asks the host to let the user choose an account, to connect one or in place
 * of the connected one: a Raw External Provider's `connect`.
 */
export class ConnectHostWallet extends Command.Service<ConnectHostWallet>()(
  "@stakekit/widget/features/wallet/ConnectHostWallet"
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const wallet = yield* WalletService;
      const tracking = yield* TrackingService;
      return () =>
        tracking
          .trackEvent(trackEventDetail("Connect wallet clicked"))
          .pipe(Effect.andThen(wallet.connectHost));
    })
  );
}
