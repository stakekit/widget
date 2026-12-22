import {
  createDefaultAddressSelector,
  createDefaultAuthorizationResultCache,
  createDefaultWalletNotFoundHandler,
  SolanaMobileWalletAdapter,
} from "@solana-mobile/wallet-adapter-mobile";
import type { Adapter } from "@solana/wallet-adapter-base";
import type { Cluster } from "@solana/web3.js";

/**
 * The Mobile Wallet Adapter. A wallet that refuses the cached authorization
 * makes the SDK forget it and leave the request pending for good; its adapter
 * keeps the account and reports nothing. Clearing the cache is the one sign of
 * it, reported here as the adapter's `disconnect`.
 */
export const makeSolanaMobileAdapter = ({
  appIdentityUri,
  cluster,
}: {
  readonly appIdentityUri: string | undefined;
  readonly cluster: Cluster;
}): Adapter => {
  const cache = createDefaultAuthorizationResultCache();
  const adapter: SolanaMobileWalletAdapter = new SolanaMobileWalletAdapter({
    addressSelector: createDefaultAddressSelector(),
    appIdentity: appIdentityUri === undefined ? {} : { uri: appIdentityUri },
    authorizationResultCache: {
      ...cache,
      clear: () =>
        cache.clear().then(() => {
          // The adapter's own `disconnect` drops the account and reports itself.
          if (adapter.publicKey && !adapter.connected)
            adapter.emit("disconnect");
        }),
    },
    cluster,
    onWalletNotFound: createDefaultWalletNotFoundHandler(),
  });
  return adapter;
};
