import {
  getBorrowNetworkForChainId,
  isBorrowNetwork,
} from "../../../../domain/borrow/network.ts";
import {
  walletNetworkRecovery,
  type WalletNetworkRecovery,
} from "../../../../services/wallet/wallet-choices.ts";
import type { NormalizedWalletState } from "../../../../services/wallet/wallet-state.ts";

export type BorrowWalletView =
  | { readonly status: "ready" }
  /** The wallet is mid-connection or mid-chain-switch; its outcome is pending. */
  | { readonly status: "connecting" }
  | { readonly status: "connection-required" }
  | {
      readonly recovery: WalletNetworkRecovery;
      readonly status: "unsupported-network";
    };

const acceptsChain = (chainId: number) =>
  getBorrowNetworkForChainId(chainId) !== null;

export const projectBorrowWalletView = (
  wallet: NormalizedWalletState,
  initialChain?: number
): BorrowWalletView => {
  if (wallet.status === "connecting") return { status: "connecting" };
  if (wallet.status === "disconnected")
    return { status: "connection-required" };
  if (
    wallet.status === "connected" &&
    isBorrowNetwork(wallet.network) &&
    getBorrowNetworkForChainId(wallet.chain.id) === wallet.network
  )
    return { status: "ready" };

  return {
    status: "unsupported-network",
    recovery: walletNetworkRecovery(wallet, acceptsChain, initialChain),
  };
};
