import type { WalletChoices } from "../../../services/wallet/wallet-choices.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";

/**
 * The wallet as the Widget Instance's components read it (spec §4): the
 * wallet services stay its authority; the wallet scope's owner holds their
 * latest state and shares it (`WalletKey`).
 */
export type WalletShare = Readonly<{
  /**
   * Whether the wallets have started. Until then, and in a Widget without a
   * wallet (its region refused), the wallet reads as disconnected.
   */
  ready: boolean;
  /**
   * The Widget goes on without a wallet, which never starts: the API refused
   * the user's region as the wallets were to start.
   */
  unavailable: boolean;
  connection: NormalizedWalletState;
  choices: WalletChoices;
  /**
   * The API enables no network the wallets can use: no yield to offer. Read
   * once the wallets have started.
   */
  noEnabledNetworks: boolean;
  /**
   * Whether the host's External Provider is on a chain the Widget enables;
   * always true without one.
   */
  externalProviderChainsEnabled: boolean;
}>;
