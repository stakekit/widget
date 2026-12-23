import type { WalletScopeKey } from "../../src/domain/wallet/wallet-scope.ts";
import type { NormalizedWalletState } from "../../src/services/wallet/wallet-state.ts";

type ConnectedWalletState = Extract<
  NormalizedWalletState,
  { readonly status: "connected" }
>;

export const makeConnectedWalletState = (
  scope: WalletScopeKey
): ConnectedWalletState => ({
  additionalAddresses: scope.additionalAddresses,
  address: scope.address,
  chain: {} as ConnectedWalletState["chain"],
  connector: {} as ConnectedWalletState["connector"],
  connectorChains: [],
  network: scope.network,
  status: "connected",
});
