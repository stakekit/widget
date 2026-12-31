import type { Connector } from "@wagmi/core";

import type {
  ConnectorWithFilteredChains,
  ConnectorWithProposals,
} from "../../../wallet-connectors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";

export const configMeta = {
  id: "safe",
  name: "Safe",
  type: "safe",
};

export type ExtraProps = ConnectorWithFilteredChains &
  ConnectorWithProposals &
  WidgetConnector;

type SafeConnector = Connector & ExtraProps;

export const isSafeConnector = (
  connector: Connector
): connector is SafeConnector => connector.id === configMeta.id;
