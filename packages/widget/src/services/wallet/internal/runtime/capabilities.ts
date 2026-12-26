import type { Connector } from "@wagmi/core";

import { isHostExternalProvider } from "../../external-provider-connector-id.ts";
import type { NormalizedWalletState } from "../../wallet-state.ts";
import { isLedgerLiveConnector } from "../adapters/ledger/ledger-live-connector-meta.ts";
import { isSafeConnector } from "../adapters/safe/safe-connector-meta.ts";

export const canDisconnect = (connector: Connector) =>
  !isHostExternalProvider(connector) &&
  !isLedgerLiveConnector(connector) &&
  !isSafeConnector(connector);

/** Unsupported wallets can retain their connector to switch back. */
export const canSwitchNetwork = (
  connection: NormalizedWalletState
): connection is NormalizedWalletState & { readonly connector: Connector } =>
  (connection.status === "connected" || connection.status === "unsupported") &&
  connection.connector?.switchChain !== undefined;
