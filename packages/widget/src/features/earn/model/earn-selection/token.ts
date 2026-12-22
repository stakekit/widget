import { Option, Schema } from "effect";

import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import { YieldId } from "../../../../domain/identity/identifiers.ts";
import type { PositionsData } from "../../../../domain/portfolio/positions.ts";
import { hostTokenKey, tokenString } from "../../../../domain/token/token.ts";
import type { InitParams } from "../../../../services/config/init-params.ts";
import type {
  EarnChoice,
  EarnEntry,
  EarnTokenKey,
  EarnTokenOption,
  YieldCatalogRead,
} from "./types.ts";
import { isReachableDefaultYield, resolveYieldOptions } from "./yield.ts";

/**
 * The tokens a default selection may land on, in their listed order: the
 * funded ones with a wallet (largest first), every token without one.
 */
export const defaultTokenCandidates = (
  entry: EarnEntry,
  tokenOptions: ReadonlyArray<EarnTokenOption>
) =>
  entry.walletScope
    ? tokenOptions.filter((option) => option.funded)
    : tokenOptions;

/**
 * Whether the Earn selection is the one picked for the user: no token or
 * yield chosen by the user, seeded by init params or preferred by the host.
 */
export const isDefaultTokenChoice = (
  entry: EarnEntry,
  chosen: EarnChoice | null
) => {
  const network = entry.walletScope?.network ?? null;
  const hostPreferred = network
    ? entry.preferredTokenYieldsPerNetwork?.[network]
    : Object.values(entry.preferredTokenYieldsPerNetwork ?? {})[0];
  return (
    !chosen?.tokenKey &&
    !entry.initParams?.token &&
    !entry.initParams?.yieldId &&
    !hostPreferred
  );
};

/**
 * The first default candidate with a yield the user can reach; `yields`
 * holds the yields of every candidate.
 */
export const findReachableDefaultToken = ({
  entry,
  positions,
  tokenOptions,
  yields,
}: {
  readonly entry: EarnEntry;
  readonly positions: PositionsData;
  readonly tokenOptions: ReadonlyArray<EarnTokenOption>;
  readonly yields: ReadonlyArray<EarnYieldWithProvider>;
}) =>
  defaultTokenCandidates(entry, tokenOptions).find((option) =>
    resolveYieldOptions({ selectedToken: option, yieldsById: yields }).some(
      (yieldOption) =>
        isReachableDefaultYield({
          availableAmount: option.amount,
          positions,
          yieldOption,
        })
    )
  ) ?? null;

/** The directory listing a token's yields. */
export const tokenYieldsRead = (
  selected: Pick<EarnTokenOption, "token" | "availableYields">
): YieldCatalogRead => ({
  network: selected.token.network,
  token: selected.token.address || selected.token.symbol,
  yieldIds: selected.availableYields,
});

/** Whether `directory` lists this token's yields of the same category. */
const isDirectoryOf = (
  directory: YieldCatalogRead,
  option: EarnTokenOption
) => {
  const read = tokenYieldsRead(option);
  return (
    read.network === directory.network &&
    read.token === directory.token &&
    read.yieldIds.some((id) => directory.yieldIds.includes(id))
  );
};

export const resolveToken = ({
  chosenKey,
  entry,
  shownDirectory,
  tokenOptions,
}: {
  chosenKey: EarnTokenKey | null;
  entry: EarnEntry;
  /** The directory on screen: its token stays while the balances rank anew. */
  shownDirectory: YieldCatalogRead | null;
  tokenOptions: ReadonlyArray<EarnTokenOption>;
}) => {
  if (chosenKey) {
    const chosen = findTokenByKey(tokenOptions, chosenKey);
    if (chosen) return chosen;
  }

  if (entry.initParams) {
    const selected = findInitToken(entry.initParams, tokenOptions, "ranked");
    if (selected) return selected;
  }

  if (shownDirectory) {
    const shown = tokenOptions.find((option) =>
      isDirectoryOf(shownDirectory, option)
    );
    if (shown) return shown;
  }

  const network = entry.walletScope?.network ?? null;
  const preferredTokens = network
    ? entry.preferredTokenYieldsPerNetwork?.[network]
    : Object.values(entry.preferredTokenYieldsPerNetwork ?? {})[0];
  if (preferredTokens) {
    const selected = tokenOptions.find(
      (option) => !!preferredTokens[hostTokenKey(option.token)]
    );
    if (selected) {
      return selected;
    }
  }

  // Ranked by the balance's value, so the first funded one is the largest.
  const fundedToken = tokenOptions.find((option) => option.funded);
  if (fundedToken) {
    return fundedToken;
  }

  return tokenOptions[0] ?? null;
};

const findTokenByKey = (
  tokens: ReadonlyArray<EarnTokenOption>,
  tokenKey: EarnTokenKey
) => tokens.find((token) => tokenString(token.token) === tokenKey) ?? null;

/** Before ranking, a tie must wait rather than fall through to a weaker match. */
export const findInitToken = <
  A extends Pick<EarnTokenOption, "token" | "availableYields">,
>(
  { network, token, yieldId }: InitParams,
  options: ReadonlyArray<A>,
  order: "ranked" | "unranked"
) => {
  const match = (matches: (option: A) => boolean) => {
    const index = options.findIndex(matches);
    if (index < 0) return undefined;
    if (order === "unranked" && options.findLastIndex(matches) !== index) {
      return null;
    }
    return options[index];
  };

  if (yieldId) {
    const id = Schema.decodeOption(YieldId)(yieldId).pipe(Option.getOrNull);
    if (id) {
      const selected = match((option) => option.availableYields.includes(id));
      if (selected !== undefined) return selected;
    }
  }

  if (!token) return null;
  if (token._tag === "HostKey") {
    return match((option) => hostTokenKey(option.token) === token.key);
  }

  // Ethereum lists both USDA and USDa: exact case wins on the named network.
  const exact = match(
    (option) =>
      option.token.network === network && option.token.symbol === token.symbol
  );
  if (exact !== undefined) return exact;
  const symbol = token.symbol.toLowerCase();
  return match(
    (option) =>
      option.token.network === network &&
      option.token.symbol.toLowerCase() === symbol
  );
};
