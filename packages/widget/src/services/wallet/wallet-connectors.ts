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

/** The External Provider's connector, which switches the host's wallet. */
export type ConnectorWithHostChain = {
  /**
   * The chain the host's wallet is on while the host reports `reported`. A
   * switch the widget asked for counts from its end until the host reports
   * another account, or another chain than before it, as a host may report it
   * late or never.
   */
  hostChainFor: (reported: number | undefined) => number | undefined;
};

export const isConnectorWithHostChain = (
  connector: Connector
): connector is Connector & ConnectorWithHostChain =>
  "hostChainFor" in connector && typeof connector.hostChainFor === "function";
