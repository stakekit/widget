import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  type WalletNetworkRecovery,
  walletNetworkRecovery,
} from "../../../services/wallet/wallet-choices.ts";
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
        networks: recovery.chains.map((chain) => chain.name).join(", "),
      });
    case "Unavailable":
      return t("wallet_modal.unsupported_network.unavailable");
  }
};
