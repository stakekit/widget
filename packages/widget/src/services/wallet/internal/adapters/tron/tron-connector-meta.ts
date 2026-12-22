import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";
import type { UnsignedTronTransaction } from "./transaction.ts";

export const configMeta = {
  tronLink: {
    id: "tronLink",
    name: "TronLink",
    type: "tronLinkProvider",
  },
  tronWc: {
    id: "tronWc",
    name: "WalletConnect",
    type: "tronWcProvider",
  },
  tronBg: {
    id: "tronBg",
    name: "Bitget",
    type: "tronBgProvider",
  },
  tronLedger: {
    id: "tronLedger",
    name: "Ledger",
    type: "tronLedgerProvider",
  },
} as const;

/** What the Tron wagmi connector consumes from a wallet. */
export type TronWallet = Readonly<{
  address: () => string | null;
  connect: (input: { readonly isReconnecting: boolean }) => Promise<void>;
  disconnect: () => Promise<void>;
  signTransaction: (transaction: UnsignedTronTransaction) => Promise<unknown>;
  /** Whether a previous connection can resume without user interaction. */
  isAuthorized: () => Promise<boolean>;
  /**
   * Calls `listener` with the accounts the wallet shares whenever it reports
   * them; none when it disconnected. Returns the release of every listener on
   * the wallet, which leaves it connected.
   */
  followAccounts: (
    listener: (accounts: ReadonlyArray<string>) => void
  ) => () => void;
}>;

export type ExtraProps = ConnectorWithFilteredChains & WidgetConnector;

export type StorageItem = { "tron.disconnected": boolean };
