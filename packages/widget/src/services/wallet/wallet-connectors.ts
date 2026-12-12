import type { Connector } from "@wagmi/core";
import { Stream } from "effect";
import type { Chain } from "viem";

export type ConnectorWithFilteredChains = {
  $filteredChains: Stream.Stream<Chain[]>;
};

export const isConnectorWithFilteredChains = (
  connector: Connector
): connector is Connector & ConnectorWithFilteredChains =>
  "$filteredChains" in connector && Stream.isStream(connector.$filteredChains);
