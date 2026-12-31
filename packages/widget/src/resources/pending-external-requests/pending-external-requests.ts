import { Effect, Stream } from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { WalletScopeOwnerKey } from "../../domain/wallet/wallet-scope";
import { walletRuntime } from "../../runtime/wallet-runtime";
import { ExternalRequests } from "../../services/external-requests/external-requests";

/**
 * The owner's External Transaction Requests as the ExternalRequests service
 * last read them; null until it has. The service polls, whether or not
 * anything reads this.
 */
export const pendingExternalRequestsAtom = Atom.family(
  (owner: WalletScopeOwnerKey) =>
    walletRuntime
      .atom(
        ExternalRequests.use((requests) =>
          Effect.succeed(requests.snapshots(owner))
        ).pipe(Stream.unwrap)
      )
      .pipe(Atom.withLabel("pendingExternalRequestsAtom"))
);
