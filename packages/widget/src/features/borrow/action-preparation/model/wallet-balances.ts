import type BigNumber from "bignumber.js";

import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import {
  decodeTokenId,
  type TokenAddress,
  type TokenId,
} from "../../../../domain/borrow/ids.ts";
import type { Market } from "../../../../domain/borrow/market.ts";
import type { BorrowNetwork } from "../../../../domain/borrow/network.ts";
import type { BorrowToken } from "../../../../domain/borrow/token.ts";
import { exactZero } from "../../../../domain/finance/exact.ts";
import type { TokenBalance } from "../../../../domain/finance/models.ts";
import { addressIdentity } from "../../../../domain/identity/identifiers.ts";
import { equalTokens } from "../../../../domain/token/token.ts";

type BorrowBalanceToken = Pick<
  BorrowToken,
  "address" | "decimals" | "name" | "symbol"
>;

type BorrowTokenWalletBalance = {
  readonly amount: string;
  readonly amountValue: BigNumber;
  readonly balance: TokenBalance | null;
  readonly network: BorrowNetwork;
  readonly token: BorrowBalanceToken;
};

type BorrowCollateralWalletBalance = BorrowTokenWalletBalance & {
  readonly collateralToken: CollateralToken;
};

export type BorrowMarketWalletBalances = {
  readonly loanToken: BorrowTokenWalletBalance;
  readonly collateralTokens: ReadonlyArray<BorrowCollateralWalletBalance>;
  readonly selectedCollateralToken: BorrowCollateralWalletBalance | null;
};

/** Whether a balance is of the token at an address. */
export const isBalanceAt = (
  { token }: TokenBalance,
  network: BorrowNetwork,
  address: TokenAddress
) =>
  token.network === network &&
  token.address !== undefined &&
  addressIdentity(token.address) === addressIdentity(address);

/**
 * The Borrow API and the token balance scan label some contracts differently
 * (`WETH`/`wETH`, `USDT0`/`USDT`), so addressed tokens match on network and
 * contract address alone. Native tokens have no address and keep Token
 * Identity matching.
 */
const isBorrowTokenBalanceMatch = ({
  balance,
  network,
  token,
}: {
  readonly balance: TokenBalance;
  readonly network: BorrowNetwork;
  readonly token: BorrowBalanceToken;
}) => {
  if (token.address === undefined || balance.token.address === undefined) {
    return equalTokens({ ...token, network }, balance.token);
  }
  return isBalanceAt(balance, network, token.address);
};

export const deriveBorrowTokenWalletBalance = ({
  balances,
  network,
  token,
}: {
  readonly balances: ReadonlyArray<TokenBalance>;
  readonly network: BorrowNetwork;
  readonly token: BorrowBalanceToken;
}): BorrowTokenWalletBalance => {
  const balance =
    balances.find((candidate) =>
      isBorrowTokenBalanceMatch({ balance: candidate, network, token })
    ) ?? null;
  const amountValue = balance?.amount ?? exactZero();

  return {
    amount: amountValue.toFixed(),
    amountValue,
    balance,
    network,
    token,
  };
};

export const deriveBorrowMarketWalletBalances = ({
  balances,
  market,
  selectedCollateralTokenId,
}: {
  readonly balances: ReadonlyArray<TokenBalance>;
  readonly market: Market;
  readonly selectedCollateralTokenId?: TokenId | null;
}): BorrowMarketWalletBalances => {
  const collateralTokens = market.collateralTokens.map((collateralToken) => ({
    ...deriveBorrowTokenWalletBalance({
      balances,
      network: market.network,
      token: collateralToken.token,
    }),
    collateralToken,
  }));
  const selectedCollateralToken =
    (selectedCollateralTokenId
      ? collateralTokens.find(
          (balance) =>
            decodeTokenId(balance.collateralToken.token) ===
            selectedCollateralTokenId
        )
      : collateralTokens[0]) ?? null;

  return {
    loanToken: deriveBorrowTokenWalletBalance({
      balances,
      network: market.network,
      token: market.loanToken,
    }),
    collateralTokens,
    selectedCollateralToken,
  };
};
