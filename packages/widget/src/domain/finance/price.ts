import type BigNumber from "bignumber.js";

import type { Token } from "../token/token.ts";
import type { Prices } from "./prices.ts";

/**
 * A token amount's USD value; null without a price. The API prices a token it
 * does not support at zero.
 */
export const getTokenPriceInUSD = ({
  token,
  amount,
  prices,
}: {
  token: Pick<Token, "network" | "address">;
  amount: BigNumber;
  prices: Prices;
}): BigNumber | null => {
  const price = prices.getByToken(token)?.price;
  return price?.isGreaterThan(0) ? amount.times(price) : null;
};
