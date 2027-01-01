import type BigNumber from "bignumber.js";
import { dedupeWith } from "effect/Array";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { equalTokens, type Token } from "../../../domain/token/token.ts";

export type PositionEnterTokenOption = Readonly<{
  /** Balance the API reports; null when unknown or confidential. */
  readonly amount: BigNumber | null;
  /** Confidential balance only its owner can reveal. */
  readonly hiddenBalance: boolean;
  readonly selected: boolean;
  readonly token: Token;
}>;

/**
 * Tokens that can enter the yield, as the Earn page offers them: the input
 * tokens the API accepts (for a confidential vault, the confidential wrapper
 * too), the yield token first when it is one. It need not be: Lido's is the
 * stETH it pays out, and only ETH enters.
 */
export const getPositionEnterTokens = ({
  inputTokens,
  token,
}: EarnYieldWithProvider): ReadonlyArray<Token> =>
  dedupeWith(
    [
      ...inputTokens.filter((input) => equalTokens(input, token)),
      ...inputTokens,
    ],
    equalTokens
  );

/**
 * The chosen token while the yield still accepts it, else the first one it
 * does; null when none of its input tokens could be read.
 */
export const resolvePositionEnterToken = (
  yieldDto: EarnYieldWithProvider,
  chosen: Token | null
): Token | null => {
  const tokens = getPositionEnterTokens(yieldDto);
  return (
    (chosen && tokens.find((token) => equalTokens(token, chosen))) ??
    tokens[0] ??
    null
  );
};
