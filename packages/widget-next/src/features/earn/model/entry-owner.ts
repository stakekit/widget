import type { WalletAddress } from "../../../domain/identity/identifiers.ts";
import type { WalletNetwork } from "../../../domain/wallet/network.ts";
import {
  sameWalletScopeOwner,
  walletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope.ts";
import type { InitParams } from "../../../services/config/init-params.ts";
import { walletScopeFromState } from "../../../services/wallet/wallet-scope-adapter.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";
import {
  clearEarnEntryAmounts,
  type EarnEntryState,
  reconcileEarnEntryOwner,
} from "./earn-selection/entry-state.ts";
import type { EarnEntryIntent } from "./earn-selection/types.ts";

/** The wallet as Earn's entry follows it. */
export type EarnEntryWalletInput = Readonly<{
  /** Whether the wallets have started. */
  ready: boolean;
  connection: NormalizedWalletState;
}>;

/** The configuration and init params Earn's entry starts from. */
export type EarnEntrySettings = Readonly<{
  categoryGrouping: boolean;
  initParams: InitParams | null;
}>;

/**
 * The wallet scope Earn reads with and whether the wallet is still being
 * resolved: until the wallets start, and while one connects.
 */
export const earnEntryWallet = ({ ready, connection }: EarnEntryWalletInput) =>
  ({
    walletScope: walletScopeFromState(connection),
    walletResolution:
      !ready || connection.status === "connecting" ? "pending" : "settled",
  }) as const;

/**
 * Earn's entry state after the wallet or the settings changed: a new
 * Wallet Scope Owner or category grouping starts the entry over, and the
 * init params seed the first selection once the wallet is resolved.
 */
export const reconcileEarnEntry = (
  previous: EarnEntryState | null,
  wallet: EarnEntryWalletInput,
  settings: EarnEntrySettings
): EarnEntryState => {
  const { walletScope, walletResolution } = earnEntryWallet(wallet);
  return reconcileEarnEntryOwner(
    previous,
    walletScope ? walletScopeOwnerKey(walletScope) : null,
    settings.categoryGrouping,
    walletResolution,
    settings.initParams
  );
};

/** The entry once the user changed its intent: the init params are spent. */
export const withEarnIntent = (
  state: EarnEntryState,
  intent: EarnEntryIntent
): EarnEntryState => ({
  ...state,
  initializationPhase: "complete",
  initParams: null,
  intent,
});

/**
 * The entry once a Transaction Workflow started for `owner`: the workflow
 * spends the entered amount of that owner's entry, and leaves another
 * owner's alone.
 */
export const clearEarnAmountsOnWorkflowStart = (
  state: EarnEntryState,
  owner: Readonly<{ address: WalletAddress; network: WalletNetwork }>
): EarnEntryState =>
  state.owner !== null && sameWalletScopeOwner(state.owner, owner)
    ? clearEarnEntryAmounts(state)
    : state;
