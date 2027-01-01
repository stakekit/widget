import { Stream } from "effect";
import { Subscription } from "effect/ui";

import { WalletModal } from "../../../services/wallet/wallet-modal.ts";

/**
 * The WalletConnect pairing link waiting to be copied into a wallet, null
 * without one, as `onChange` messages. The wallet picker draws it, wherever
 * the pairing started; a dialog that can start one steps aside meanwhile.
 */
export const pairingLinkSubscription = <M>(
  onChange: (link: string | null) => M
) =>
  Subscription.make(
    "pairing-link",
    Stream.unwrap(
      WalletModal.useSync((modal) => modal.pairingLink.changes)
    ).pipe(Stream.map((link) => onChange(link ?? null)))
  );
