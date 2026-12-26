import { Equal } from "effect";

import type { YieldSort } from "../../../../domain/earn/yield-sort.ts";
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
    /** The order the yields list in, whatever is chosen and whoever is connected. */
    sort: YieldSort;
    /** Whether the wallet has settled once, which is when the seed is captured. */
    initialized: boolean;
    /** The init params the selection starts from, until the user makes it their own. */
    seed: InitParams | null;
    /**
     * The init params whole, once the wallet's Network did not offer all they
     * name: a link asks the wallet to switch while Earn is already in use.
     */
    awaitedSeed?: InitParams | null;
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
  awaitedSeed: null,
});

/** The entry with what the Earn Catalog offers of its unspent seed. */
export const withEarnSeed = (
  state: EarnEntryState,
  seed: InitParams | null
): EarnEntryState => ({
  ...state,
  seed,
  awaitedSeed: state.awaitedSeed ?? state.seed,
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
      sort: previous?.sort ?? "recommended",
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
  if (previous.owner === null) return { ...previous, owner };
  const startedOver = startEarnEntryOver({ ...previous, owner });
  // On another Network, what the init params name gets its chance until the
  // user chose something.
  return owner === null || owner.network === previous.owner.network
    ? startedOver
    : withEarnSeed(startedOver, previous.awaitedSeed ?? previous.seed);
};
