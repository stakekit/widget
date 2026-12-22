import { type CreateConnectorFn, ProviderNotFoundError } from "@wagmi/core";
import { Effect } from "effect";
import type { Store } from "mipd";

import type { WalletAvailability } from "../../../wallet-descriptors.ts";
import { WalletNotAvailableError } from "../../../wallet-errors.ts";
import { connectEvmWallet } from "./decline.ts";

/** An injected wallet detected while its EIP-6963 provider is announced. */
export const announcedWalletAvailability = ({
  installUrl,
  rdns,
  store,
}: {
  readonly installUrl?: string;
  readonly rdns: string;
  readonly store: Pick<Store, "findProvider">;
}): WalletAvailability => ({
  _tag: "Injected",
  detect: Effect.sync(() => store.findProvider({ rdns }) !== undefined),
  ...(installUrl === undefined ? {} : { installUrl }),
});

/**
 * Rejects `connect` with {@link WalletNotAvailableError} when wagmi finds no
 * injected provider, e.g. the extension was removed after the picker opened.
 */
export const failWhenProviderMissing =
  (walletId: string, createConnector: CreateConnectorFn): CreateConnectorFn =>
  (config) => {
    const connector = createConnector(config);
    return {
      ...connector,
      async connect(parameters) {
        try {
          return await connectEvmWallet(connector, parameters);
        } catch (cause) {
          if (cause instanceof ProviderNotFoundError) {
            throw new WalletNotAvailableError({ walletId });
          }
          throw cause;
        }
      },
    };
  };
