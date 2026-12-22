import { isEvmWalletNetwork } from "../../../domain/wallet/network.ts";
import {
  sameWalletScopeOwner,
  walletScopeOwnerKey,
  type WalletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope.ts";
import type { ExternalProviderSnapshot } from "../../config/external-provider-snapshot.ts";
import { canTrackExternalRequests } from "../../wallet/external-provider.ts";
import { isConnectorWithHostChain } from "../../wallet/wallet-connectors.ts";
import type { WalletState } from "../../wallet/wallet-state.ts";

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
  const { chain, connector } = connection;
  const hostChain = isConnectorWithHostChain(connector)
    ? connector.hostChainFor(host.currentChain)
    : host.currentChain;
  if (
    owner.address !== address ||
    (hostChain !== undefined && hostChain !== chain.id)
  )
    return null;
  return { owner, host };
};

export const sameObserver = (left: Observer | null, right: Observer | null) =>
  left === right ||
  (left !== null &&
    right !== null &&
    left.host.provider === right.host.provider &&
    sameWalletScopeOwner(left.owner, right.owner));
