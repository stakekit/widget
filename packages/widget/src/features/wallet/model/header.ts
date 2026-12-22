import { unsupportedNetworkRecovery } from "./network-recovery.ts";
import type { WalletShare } from "./wallet-share.ts";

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
 * Whether a wallet is connected, or connecting on a network: also one on a
 * network the Widget does not support, unless it has to be connected again.
 */
export const hasWallet = (wallet: Pick<WalletShare, "connection">) =>
  wallet.connection.network !== null ||
  unsupportedNetworkRecovery(wallet) !== null;

/**
 * The header's wallet controls, once the wallets started and a wallet is
 * connected or connecting on a network, or connected on one the Widget does
 * not support, which the network pill then leads back from. `row` is a
 * header row of its own, which a Host Profile that
 * `hidesHeaderWalletControl` leaves without the pills; `tabs` sits beside
 * the tabs, and `hideAccountAndChainSelector` leaves it empty.
 * `hideChainSelector` drops the network pill in both. Ledger Live without an
 * account has no account pill. The disconnect button shows for a wallet the
 * user can disconnect from the Widget, not the host's, Ledger Live's or
 * Safe's.
 */
export const headerWalletControls = ({
  placement,
  wallet,
  configuration,
}: Readonly<{
  placement: "row" | "tabs";
  wallet: WalletShare;
  configuration: Readonly<{
    hideChainSelector: boolean;
    hideAccountAndChainSelector: boolean;
    hostProfile: Readonly<{ hidesHeaderWalletControl: boolean }>;
  }>;
}>): HeaderWalletControls => {
  // A connecting wallet without a network yet shows no pill.
  const shown = wallet.ready && hasWallet(wallet);
  const disconnect = shown && wallet.choices.canDisconnect;
  if (placement === "tabs" && configuration.hideAccountAndChainSelector) {
    return { network: false, account: false, disconnect: false };
  }
  const pills =
    shown &&
    (placement === "tabs" ||
      !configuration.hostProfile.hidesHeaderWalletControl);
  return {
    network: pills && !configuration.hideChainSelector,
    account: pills && wallet.choices.addAccount === null,
    disconnect,
  };
};

/**
 * Whether a page that has the `chain-picker` slot shows it: only for a Host
 * Profile that hides the header's wallet controls, such as Zerion's, which
 * brings its own picker, with a wallet connected on a known chain through a
 * connector that can switch chains.
 */
export const showsChainPickerSlot = (
  { choices }: Pick<WalletShare, "choices">,
  configuration: Readonly<{
    hostProfile: Readonly<{ hidesHeaderWalletControl: boolean }>;
  }>
) =>
  configuration.hostProfile.hidesHeaderWalletControl && choices.host !== null;
