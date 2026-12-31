import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";

export const configMeta = {
  type: "cardanoWallet",
} as const;

export type ExtraProps = ConnectorWithFilteredChains & WidgetConnector;

export type StorageItem = {
  "cardano.disconnected": boolean;
  "cardano.lastConnectedWallet": {
    address: string;
    id: string;
  } | null;
};
