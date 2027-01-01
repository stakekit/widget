import type { Connector } from "@wagmi/core";

import { isHostExternalProvider } from "../../external-provider-connector-id.ts";
import type { NormalizedWalletState } from "../../wallet-state.ts";

export const canDisconnect = (connector: Connector) =>
  !isHostExternalProvider(connector);

/** Unsupported wallets can retain their connector to switch back. */
export const canSwitchNetwork = (
  connection: NormalizedWalletState
): connection is NormalizedWalletState & { readonly connector: Connector } =>
  (connection.status === "connected" || connection.status === "unsupported") &&
  connection.connector?.switchChain !== undefined;
