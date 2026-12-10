import { WalletScopeKey } from "../../domain/wallet/wallet-scope.ts";
import type { NormalizedWalletState } from "./wallet-state.ts";

export const walletScopeFromState = (
  state: NormalizedWalletState
): WalletScopeKey | null =>
  state.address && state.network
    ? new WalletScopeKey({
        additionalAddresses: state.additionalAddresses,
        address: state.address,
        network: state.network,
      })
    : null;
