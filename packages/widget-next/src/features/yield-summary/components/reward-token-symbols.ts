import type { Html } from "effect/ui/html";

import { type Token, tokenString } from "#legacy/domain/token/token.ts";

import { TokenAvatar } from "../../../ui/index.ts";

/**
 * The reward tokens by symbol, separated by commas; a points token shows
 * its logo and its name without "points".
 */
export const RewardTokenSymbols = <M>(
  h: Html.H<M>,
  rewardTokens: ReadonlyArray<Token>
) =>
  rewardTokens.flatMap((token, index) => {
    const separator = index === rewardTokens.length - 1 ? "" : ",\u00a0";
    return token.isPoints
      ? [
          TokenAvatar(h, {
            key: `reward:${tokenString(token)}`,
            size: "xs",
            name: token.name,
            src: token.logoURI,
            decorative: true,
          }),
          `\u00a0${token.name.replace(/points/i, "").trim()}${separator}`,
        ]
      : [`${token.symbol}${separator}`];
  });

/** Whether the provider is Morpho, whose mark shows beside its name. */
export const isMorphoProvider = (providerName: string) =>
  /morpho/i.test(providerName);
