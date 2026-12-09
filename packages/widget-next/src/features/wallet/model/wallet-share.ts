import type {
  LedgerConnectorState,
  NormalizedWalletState,
} from "#legacy/services/wallet/wallet-state.ts";

/**
 * The wallet as the Widget Instance's components read it (spec §4): the
 * wallet services stay its authority; the wallet scope's owner holds their
 * latest state and shares it (`WalletKey`).
 */
export type WalletShare = Readonly<{
  /**
   * Whether the wallets have started. Until then, and after a Wallet
   * Bootstrap that failed, the wallet reads as disconnected.
   */
  ready: boolean;
  connection: NormalizedWalletState;
  ledger: LedgerConnectorState;
  /** The API enables no network the wallets can use: no yield to offer. */
  noEnabledNetworks: boolean;
  /**
   * Whether the host's External Provider is on a chain the Widget enables;
   * always true without one.
   */
  externalProviderChainsEnabled: boolean;
}>;
