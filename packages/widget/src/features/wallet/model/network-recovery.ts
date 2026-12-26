import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  type WalletNetworkRecovery,
  walletNetworkRecovery,
} from "../../../services/wallet/wallet-choices.ts";
import type { Chain } from "../../../services/wallet/wallet-descriptors.ts";
import type { WalletShare } from "./wallet-share.ts";

/**
 * The way back for a wallet on a network the Widget does not support, the
 * host's `initialChain` first; null for any other wallet, and for one that
 * has to be connected again.
 */
export const unsupportedNetworkRecovery = (
  { connection }: Pick<WalletShare, "connection">,
  initialChain?: number
): WalletNetworkRecovery | null => {
  if (connection.status !== "unsupported") return null;
  const recovery = walletNetworkRecovery(connection, () => true, initialChain);
  return recovery._tag === "Connect" ? null : recovery;
};

/** The networks to choose in a wallet, as copy names them. */
export const networkNames = (chains: ReadonlyArray<Chain>) =>
  chains.map((chain) => chain.name).join(", ");

/** What a wallet on an unsupported network is told, by its way back. */
export const unsupportedNetworkBody = (
  { t }: Translator,
  recovery: WalletNetworkRecovery
) => {
  switch (recovery._tag) {
    case "Connect":
    case "SwitchChain":
      return t("wallet_modal.unsupported_network.description");
    case "SwitchManually":
      return t("wallet_modal.unsupported_network.switch_manually", {
        networks: networkNames(recovery.chains),
      });
    case "Unavailable":
      return t("wallet_modal.unsupported_network.unavailable");
  }
};
