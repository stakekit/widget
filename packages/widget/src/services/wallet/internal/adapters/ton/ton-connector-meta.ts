import type { Connector } from "@wagmi/core";
import type { Effect } from "effect";

import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";

export const configMeta = {
  type: "tonWallet",
} as const;

export type ExtraProps = ConnectorWithFilteredChains & {
  signTransaction: (tx: string) => Effect.Effect<string, Error>;
};

type TonConnector = Connector & ExtraProps;

export type StorageItem = {
  "ton.disconnected": boolean;
  /** TonConnect's own session items, by the SDK's key. */
  [key: `tonconnect:${string}`]: string;
};

export const isTonConnector = (
  connector: Connector
): connector is TonConnector => connector.type === "tonWallet";
