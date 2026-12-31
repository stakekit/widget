import { Equal } from "effect";

import { isEvmWalletNetwork } from "../../../domain/wallet/network";
import {
  sameWalletScopeOwner,
  walletScopeOwnerKey,
  type WalletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope";
import type { ExternalProviderSnapshot } from "../../config/external-provider-snapshot";
import { canTrackExternalRequests } from "../../wallet/external-provider";
import type { WalletState } from "../../wallet/wallet-state";

/** Whose requests are followed, and the host wallet that answers for them. */
export type Observer = {
  readonly owner: WalletScopeOwnerKey;
  readonly host: ExternalProviderSnapshot;
};

/**
 * The connected Wallet Scope Owner with the host wallet it belongs to.
 * Configuration and the normalized wallet can change in either order: null
 * until they agree, so one provider never gets the other wallet's request IDs.
 */
export const observerOf = (
  { connection }: WalletState,
  host: ExternalProviderSnapshot | undefined
): Observer | null => {
  if (connection.status !== "connected" || !canTrackExternalRequests(host))
    return null;
  const owner = walletScopeOwnerKey(connection);
  const address = isEvmWalletNetwork(owner.network)
    ? host.currentAddress.toLowerCase()
    : host.currentAddress;
  if (
    owner.address !== address ||
    (host.currentChain !== undefined &&
      host.currentChain !== connection.chain.id)
  )
    return null;
  return { owner, host };
};

/**
 * Whether both follow the same requests through the same host wallet. As
 * `config.values`, it takes a new object with the same callbacks for the same
 * provider: a host that renders again builds one each time.
 */
export const sameObserver = (left: Observer | null, right: Observer | null) =>
  left === right ||
  (left !== null &&
    right !== null &&
    Equal.equals(left.host.provider, right.host.provider) &&
    sameWalletScopeOwner(left.owner, right.owner));
