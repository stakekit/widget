import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";

export const configMeta = {
  type: "cardanoWallet",
} as const;

export type ExtraProps = ConnectorWithFilteredChains & WidgetConnector;

/**
 * Marks a wallet that may restore after reload. Each wallet has its own key, so
 * an abandoned connect that is approved late leaves the connected wallet's
 * alone.
 */
export const connectedStorageKey = (walletId: string) =>
  `cardano.connected.${walletId}` as const;

export type StorageItem = {
  [key: `cardano.connected.${string}`]: true;
};
