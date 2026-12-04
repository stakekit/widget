import type { Connector } from "wagmi";

import { isCosmosConnector } from "./adapters/cosmos/cosmos-connector-meta";
import { isLedgerLiveConnector } from "./adapters/ledger/ledger-live-connector-meta";
import type { ConnectorAdditionalAddresses } from "./connector-additional-addresses";

/**
 * The connectors that know Additional Addresses, each found by its own
 * connector guard. Wagmi copies a connector when it sets it up, so the
 * capability is found through the connector's kind, not its identity.
 */
const additionalAddressesProviders: ReadonlyArray<
  (connector: Connector) => ConnectorAdditionalAddresses | null
> = [
  (connector) =>
    isCosmosConnector(connector) ? connector.additionalAddresses : null,
  (connector) =>
    isLedgerLiveConnector(connector) ? connector.additionalAddresses : null,
];

/** The connector's Additional Addresses capability, if its kind has one. */
export const getConnectorAdditionalAddresses = (
  connector: Connector
): ConnectorAdditionalAddresses | null => {
  for (const provider of additionalAddressesProviders) {
    const additionalAddresses = provider(connector);
    if (additionalAddresses) return additionalAddresses;
  }
  return null;
};
