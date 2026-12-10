import { shouldShowDisconnect } from "../../../services/wallet/wallet-connectors.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";

/** Which wallet controls a Layout's header shows. */
export type HeaderWalletControls = Readonly<{
  /** The network pill, which opens the network dialog. */
  network: boolean;
  /** The account pill, which opens the account dialog. */
  account: boolean;
  /** The button that disconnects the wallet. */
  disconnect: boolean;
}>;

/**
 * The header's wallet controls, once the wallets started and a wallet is
 * connected or connecting on a network. `row` is a header row of its own,
 * which a Host Profile that `hidesHeaderWalletControl` leaves without the
 * pills; `tabs` sits beside the tabs, and `hideAccountAndChainSelector`
 * leaves it empty. `hideChainSelector` drops the network pill in both. The
 * disconnect button shows for a wallet the user can disconnect from the
 * Widget, not the host's, Ledger Live's or Safe's.
 */
export const headerWalletControls = ({
  placement,
  wallet,
  configuration,
}: Readonly<{
  placement: "row" | "tabs";
  wallet: Readonly<{ ready: boolean; connection: NormalizedWalletState }>;
  configuration: Readonly<{
    hideChainSelector: boolean;
    hideAccountAndChainSelector: boolean;
    hostProfile: Readonly<{ hidesHeaderWalletControl: boolean }>;
  }>;
}>): HeaderWalletControls => {
  const { connection } = wallet;
  const active =
    wallet.ready &&
    (connection.status === "connected" || connection.status === "connecting");
  // A connecting wallet without a network yet shows no pill.
  const onNetwork = active && connection.network !== null;
  const disconnect =
    onNetwork &&
    connection.connector !== null &&
    shouldShowDisconnect(connection.connector);
  if (placement === "tabs" && configuration.hideAccountAndChainSelector) {
    return { network: false, account: false, disconnect: false };
  }
  const pills =
    onNetwork &&
    (placement === "tabs" ||
      !configuration.hostProfile.hidesHeaderWalletControl);
  return {
    network: pills && !configuration.hideChainSelector,
    account: pills,
    disconnect,
  };
};
