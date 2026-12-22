import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { MarketId, TokenId } from "../../../../domain/borrow/ids.ts";
import type { Market } from "../../../../domain/borrow/market.ts";
import { BorrowNetwork } from "../../../../domain/borrow/network.ts";
import type { TokenBalance } from "../../../../domain/finance/models.ts";
import { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../../domain/wallet/wallet-scope.ts";
import type { BorrowOwner } from "../../../../queries/borrow-positions/borrow-positions.ts";
import type { BorrowReadError } from "../../../../queries/borrow-resource-error.ts";
import type { ApiReadError } from "../../../../queries/conventions.ts";
import {
  applyBorrowFormAction,
  type BorrowFormAction,
  makeDefaultBorrowFormIntent,
  pinBorrowFormDefaults,
  shouldResetBorrowFormForCatalog,
} from "./borrow-entry.ts";

/** What the user entered on Borrow, for the wallet's owner it belongs to. */
export const BorrowFormState = Schema.Struct({
  owner: Schema.Struct({ address: WalletAddress, network: BorrowNetwork }),
  intent: Schema.Struct({
    borrowAmount: Schema.String,
    collateralAmount: Schema.String,
    selectedCollateralTokenId: Schema.NullOr(TokenId),
    selectedMarketId: Schema.NullOr(MarketId),
  }),
  /** The catalog dropped the selection, so the form started over. */
  catalogResetNotice: Schema.Boolean,
});
export type BorrowFormState = typeof BorrowFormState.Type;

const defaultBorrowForm = (owner: BorrowOwner): BorrowFormState => ({
  owner,
  intent: makeDefaultBorrowFormIntent(),
  catalogResetNotice: false,
});

/** The form of `owner`: the kept one when it is theirs, else a fresh one. */
export const borrowFormOf = (
  form: BorrowFormState | null,
  owner: BorrowOwner
): BorrowFormState =>
  form !== null && sameWalletScopeOwner(form.owner, owner)
    ? form
    : defaultBorrowForm(owner);

/**
 * The form after an action. Before it, the defaults the form shows (the first
 * listed market, its best collateral) become explicit, so a catalog or balance
 * change never moves them; a market choice leaves the collateral its default.
 * Choosing what the form shows keeps its amounts. As the form does, it keeps
 * to the last read while a refresh is failing.
 */
export const changedBorrowForm = ({
  action,
  form,
  markets,
  owner,
  tokenBalances,
}: {
  readonly action: BorrowFormAction;
  readonly form: BorrowFormState | null;
  readonly markets: AsyncResult.AsyncResult<
    ReadonlyArray<Market>,
    BorrowReadError
  >;
  readonly owner: BorrowOwner;
  readonly tokenBalances: AsyncResult.AsyncResult<
    ReadonlyArray<TokenBalance>,
    ApiReadError
  >;
}): BorrowFormState => {
  const { intent } = borrowFormOf(form, owner);
  const pinned = pinBorrowFormDefaults({
    intent,
    markets: AsyncResult.getOrElse(markets, () => []),
    tokenBalances: Option.getOrNull(AsyncResult.value(tokenBalances)),
  });
  return {
    owner,
    intent: applyBorrowFormAction({
      action,
      intent:
        action.type === "market/select"
          ? { ...intent, selectedMarketId: pinned.selectedMarketId }
          : pinned,
    }),
    catalogResetNotice: false,
  };
};

/**
 * The form once a settled catalog arrives: started over, with a notice,
 * when the catalog no longer lists its market or collateral; `null` when it
 * stays as it is.
 */
export const borrowFormForCatalog = ({
  form,
  markets,
  owner,
}: {
  readonly form: BorrowFormState | null;
  readonly markets: ReadonlyArray<Market>;
  readonly owner: BorrowOwner;
}): BorrowFormState | null =>
  shouldResetBorrowFormForCatalog({
    intent: borrowFormOf(form, owner).intent,
    markets,
  })
    ? { ...defaultBorrowForm(owner), catalogResetNotice: true }
    : null;

/**
 * The form once a Transaction Workflow of `started` began: its amounts are
 * spent. The market and collateral stay selected, so the details keep
 * describing the market the workflow runs against.
 */
export const borrowFormAfterWorkflowStart = (
  form: BorrowFormState | null,
  started: WalletScopeOwner
): BorrowFormState | null =>
  form !== null && sameWalletScopeOwner(form.owner, started)
    ? {
        ...form,
        intent: applyBorrowFormAction({
          action: { type: "amounts/clear" },
          intent: form.intent,
        }),
      }
    : form;
