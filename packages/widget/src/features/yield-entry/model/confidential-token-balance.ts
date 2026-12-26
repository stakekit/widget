import type BigNumber from "bignumber.js";
import { HashMap, Option, Schema } from "effect";

import {
  ConfidentialTokenBalanceKey,
  type RevealedBalances,
} from "../../../domain/earn/confidential-balance.ts";
import { getConfidentialAssetToken } from "../../../domain/earn/confidential.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { fromBaseUnits } from "../../../domain/finance/base-units.ts";
import type { WalletAddress } from "../../../domain/identity/identifiers.ts";
import { sameTokenContract, type Token } from "../../../domain/token/token.ts";

/** Where revealing a confidential entry token's balance stands. */
export const EntryBalanceReveal = Schema.Literals([
  "idle",
  "revealing",
  "failed",
]);
export type EntryBalanceReveal = typeof EntryBalanceReveal.Type;

/** Only an owner can reveal this wrapper's balance. Its underlying prices it 1:1. */
export const confidentialEntryUnderlying = (
  yieldDto: EarnYieldWithProvider | null,
  token: Token | null
) => {
  if (!yieldDto || !token) return null;
  const asset = getConfidentialAssetToken(yieldDto);
  return asset && sameTokenContract(asset, token) ? yieldDto.token : null;
};

type YieldEntryTokenBalance = Readonly<{
  readonly availableAmount: BigNumber | null;
  /** Confidential balance the owner has not revealed. */
  readonly hiddenTokenBalance: boolean;
  /** Confidential balance the owner revealed and may hide again. */
  readonly revealedTokenBalance: boolean;
}>;

type YieldEntryTokenBalanceInput = Readonly<{
  readonly owner: WalletAddress | null;
  /** Balance the API reports for a non-confidential token. */
  readonly publicAmount: BigNumber | null;
  readonly token: Token | null;
  readonly confidential: boolean;
}>;

// Unrevealed balances stay unknown so an over-balance transfer cannot clamp to zero.
export const resolveYieldEntryTokenBalance = ({
  owner,
  publicAmount,
  token,
  values,
  confidential,
}: YieldEntryTokenBalanceInput & {
  readonly values: RevealedBalances | null;
}): YieldEntryTokenBalance => {
  if (!token || !confidential) {
    return {
      availableAmount: publicAmount,
      hiddenTokenBalance: false,
      revealedTokenBalance: false,
    };
  }
  const revealed =
    owner && values
      ? HashMap.get(
          values.tokenBalances,
          new ConfidentialTokenBalanceKey({ owner, token })
        )
      : Option.none();
  if (Option.isNone(revealed)) {
    return {
      availableAmount: null,
      hiddenTokenBalance: true,
      revealedTokenBalance: false,
    };
  }
  return {
    availableAmount: fromBaseUnits(revealed.value, token.decimals),
    hiddenTokenBalance: false,
    revealedTokenBalance: true,
  };
};
