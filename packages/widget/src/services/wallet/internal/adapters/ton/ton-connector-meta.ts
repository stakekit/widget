import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";

export const configMeta = {
  type: "tonWallet",
} as const;

export type ExtraProps = ConnectorWithFilteredChains & WidgetConnector;

export type StorageItem = {
  "ton.disconnected": boolean;
  /** TonConnect's own session items, by the SDK's key. */
  [key: `tonconnect:${string}`]: string;
};
