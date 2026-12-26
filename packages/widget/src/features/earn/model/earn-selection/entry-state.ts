import { Equal } from "effect";

import type { WalletScopeOwnerKey } from "../../../../domain/wallet/wallet-scope.ts";
import { sameWalletScopeOwner } from "../../../../domain/wallet/wallet-scope.ts";
import type { InitParams } from "../../../../services/config/init-params.ts";
import {
  type EarnEntryValues,
  nothingChosen,
  nothingEntered,
} from "./types.ts";

export type EarnEntryState = EarnEntryValues &
  Readonly<{
    owner: WalletScopeOwnerKey | null;
    categoryGrouping: boolean;
    /** Whether the wallet has settled once, which is when the seed is captured. */
    initialized: boolean;
    /** The init params the selection starts from, until the user makes it their own. */
    seed: InitParams | null;
  }>;

export const sameOwner = (
  first: WalletScopeOwnerKey | null,
  second: WalletScopeOwnerKey | null
) =>
  first === null || second === null
    ? first === second
    : sameWalletScopeOwner(first, second);

/**
 * A started Transaction Workflow consumes the entered amount. The choice,
 * validators, provider and any seed stay, so the details pane keeps describing
 * what the workflow executes against.
 */
export const clearEarnEntryAmounts = (
  previous: EarnEntryState
): EarnEntryState => {
  const next: EarnEntryState = {
    ...previous,
    entered: {
      ...previous.entered,
      amountTouched: false,
      stakeAmount: "",
      useMaxAmount: false,
    },
  };

  return Equal.equals(previous, next) ? previous : next;
};

/** The entry without its choice, all that was entered for it, and the seed. */
export const startEarnEntryOver = (state: EarnEntryState): EarnEntryState => ({
  ...state,
  ...nothingChosen,
  seed: null,
});

/** The entry with what the Earn Catalog offers of its unspent seed. */
export const withEarnSeed = (
  state: EarnEntryState,
  seed: InitParams | null
): EarnEntryState => ({
  ...state,
  seed,
  entered: { ...state.entered, requestedValidator: seed?.validator ?? null },
});

export const reconcileEarnEntryOwner = (
  previous: EarnEntryState | null,
  {
    owner,
    categoryGrouping,
    walletResolution,
    initParams,
  }: Readonly<{
    owner: WalletScopeOwnerKey | null;
    categoryGrouping: boolean;
    walletResolution: "pending" | "settled";
    initParams: InitParams | null;
  }>
): EarnEntryState => {
  const settled = walletResolution === "settled";
  if (!previous || (settled && !previous.initialized)) {
    const seed = settled ? initParams : null;
    return {
      owner,
      categoryGrouping,
      initialized: settled,
      seed,
      chosen: null,
      entered: {
        ...nothingEntered,
        requestedValidator: seed?.validator ?? null,
      },
    };
  }
  if (!settled) return previous;
  if (previous.categoryGrouping !== categoryGrouping) {
    return startEarnEntryOver({ ...previous, owner, categoryGrouping });
  }
  if (sameOwner(previous.owner, owner)) return previous;
  // A seed and values entered with no wallet connected pass to the first owner;
  // the selection drops what its Network doesn't offer.
  return previous.owner === null
    ? { ...previous, owner }
    : startEarnEntryOver({ ...previous, owner });
};
