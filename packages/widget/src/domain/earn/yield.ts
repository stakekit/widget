import type BigNumber from "bignumber.js";
import {
  Duration,
  Array as EArray,
  Record as ERecord,
  pipe,
  Schema,
} from "effect";

import type { PriceRequest } from "../finance/prices.ts";
import { type ProviderOption, YieldId } from "../identity/identifiers.ts";
import type { Network } from "../network/network.ts";
import {
  equalTokens,
  type HostTokenKey,
  sameTokenContract,
  type Token,
  tokenString,
} from "../token/token.ts";
import {
  YieldCategory,
  type YieldCategory as YieldCategoryType,
  YieldProviderId,
} from "./contract.ts";
import type { EarnProvider } from "./provider.ts";
import type { EarnYieldWithProvider } from "./yield-schema.ts";

type YieldRiskEntry = NonNullable<
  EarnYieldWithProvider["risk"]
>["ratings"][number];
type KnownYieldRiskRatingSource = YieldRiskEntry["source"];
type YieldRiskRatingSource = KnownYieldRiskRatingSource | (string & {});
export type YieldRiskDisplay = {
  rating: string;
  /** Its Risk Score: 1 is the least risky; null when the API sends none. */
  score: number | null;
  source: YieldRiskRatingSource;
};
export type YieldMetadata = Pick<
  EarnYieldWithProvider["metadata"],
  "logoURI" | "name"
> & {
  provider?: EarnProvider | undefined;
};

const knownApiYieldTypes = [
  "staking",
  "restaking",
  "lending",
  "vault",
  "fixed_yield",
  "real_world_asset",
  "concentrated_liquidity_pool",
  "liquidity_pool",
  "liquid_staking",
] as const satisfies ReadonlyArray<EarnYieldWithProvider["mechanics"]["type"]>;

export type KnownApiYieldType = (typeof knownApiYieldTypes)[number];
export const ExtendedYieldType = Schema.Literals([
  ...knownApiYieldTypes,
  "native_staking",
  "pooled_staking",
  "unknown",
]);
export type ExtendedYieldType = typeof ExtendedYieldType.Type;
type YieldActionType = "enter" | "exit";
type YieldArguments = NonNullable<
  EarnYieldWithProvider["mechanics"]["arguments"]
>;
type YieldArgumentFields = NonNullable<YieldArguments["enter"]>["fields"];
type YieldArgumentName = keyof YieldArgumentFields;

/** Preferred yield ID, or `"*"` for the default choice, per host token key, per network. */
export type PreferredTokenYieldsPerNetwork = Readonly<
  Partial<
    Record<Network, Readonly<Partial<Record<HostTokenKey, YieldId | "*">>>>
  >
>;

/** The default Yield Category order: DeFi first, and so selected first. */
export const yieldCategories = [
  YieldCategory.DeFi,
  YieldCategory.Stake,
  YieldCategory.RWA,
] as const satisfies ReadonlyArray<YieldCategoryType>;

/**
 * Maps locally known API yield types to Yield Categories. Unknown future
 * API types are intentionally not included in filtered queries because the app
 * cannot infer which Yield Category they belong to.
 */
const apiYieldTypeToYieldCategory = {
  staking: "stake",
  restaking: "stake",
  liquid_staking: "stake",
  lending: "defi",
  vault: "defi",
  fixed_yield: "defi",
  concentrated_liquidity_pool: "defi",
  liquidity_pool: "defi",
  real_world_asset: "rwa",
} as const satisfies Record<KnownApiYieldType, YieldCategoryType>;

export const getApiYieldTypesForYieldCategory = (
  category: YieldCategoryType
): KnownApiYieldType[] =>
  ERecord.keys(apiYieldTypeToYieldCategory).filter(
    (yieldType) => apiYieldTypeToYieldCategory[yieldType] === category
  );

export const getYieldCategory = (
  yieldDto: EarnYieldWithProvider
): YieldCategoryType | null => {
  const yieldType = getExtendedYieldType(yieldDto);

  if (yieldType === "real_world_asset") return "rwa";

  if (isStakingYieldType(yieldType) || yieldType === "restaking") {
    return "stake";
  }

  if (isDepositYieldType(yieldType)) return "defi";

  return null;
};

export const getYieldActionArg = <Name extends YieldArgumentName>(
  yieldDto: EarnYieldWithProvider,
  type: YieldActionType,
  name: Name
): YieldArgumentFields[Name] | null =>
  yieldDto.mechanics.arguments?.[type]?.fields[name] ?? null;

export const isYieldActionArgRequired = <Name extends YieldArgumentName>(
  yieldDto: EarnYieldWithProvider,
  type: YieldActionType,
  name: Name
) => !!getYieldActionArg(yieldDto, type, name)?.required;

export const getYieldRewardTokens = (yieldDto: EarnYieldWithProvider) =>
  pipe(
    [
      ...(yieldDto.outputToken ? [yieldDto.outputToken] : []),
      ...(yieldDto.rewardRate?.components?.map(
        (component) => component.token
      ) ?? []),
    ],
    EArray.dedupeWith((a, b) => tokenString(a) === tokenString(b)),
    EArray.filter((token) => tokenString(token) !== tokenString(yieldDto.token))
  );

/**
 * The prices a yield flow values its amounts with: the token it enters with
 * and the yield's gas fee token, in USD.
 */
export const getTokensPricesRequest = ({
  token,
  yieldDto,
}: {
  readonly token: Token | null;
  readonly yieldDto: EarnYieldWithProvider | null;
}): PriceRequest | null =>
  token && yieldDto
    ? { currency: "USD", tokenList: [token, yieldDto.mechanics.gasFeeToken] }
    : null;

export const getYieldRiskDisplay = (
  yieldDto: Pick<EarnYieldWithProvider, "risk">
): YieldRiskDisplay | null => {
  const firstRating = yieldDto.risk?.ratings[0];
  const rating = firstRating?.rating.trim();

  if (!firstRating || !rating) return null;

  return {
    rating,
    score: firstRating.score ?? null,
    source: firstRating.source,
  };
};

export const hasYieldFeeConfigurationEnabled = (
  yieldDto: EarnYieldWithProvider
) => Object.values(yieldDto.mechanics.fee ?? {}).some((fee) => fee != null);

export const getYieldTvlUsd = (yieldDto: EarnYieldWithProvider) =>
  yieldDto.statistics?.tvlUsd ?? null;

/** The yield's TVL in its token's units, the units of its TVL history. */
export const getYieldTvl = (yieldDto: EarnYieldWithProvider) =>
  yieldDto.statistics?.tvl ?? null;

const secondsToDuration = (seconds: number | undefined) =>
  seconds !== undefined && seconds > 0 ? Duration.seconds(seconds) : null;

/** The yield's exact cooldown, to the second; null without one. */
export const getYieldCooldownDuration = (yieldDto: EarnYieldWithProvider) =>
  secondsToDuration(yieldDto.mechanics.cooldownPeriod?.seconds);

const knownApiYieldTypeValues = new Set<string>(knownApiYieldTypes);

const isKnownApiYieldType = (type: string): type is KnownApiYieldType =>
  knownApiYieldTypeValues.has(type);

export const getExtendedYieldType = (
  yieldDto: EarnYieldWithProvider
): ExtendedYieldType => {
  if (isNativeStaking(yieldDto)) {
    return "native_staking";
  }

  if (isPooledStaking(yieldDto)) {
    return "pooled_staking";
  }

  const type = yieldDto.mechanics.type;

  return isKnownApiYieldType(type) ? type : "unknown";
};

export const getYieldOutputToken = (yieldDto: EarnYieldWithProvider) =>
  yieldDto.outputToken && !equalTokens(yieldDto.outputToken, yieldDto.token)
    ? yieldDto.outputToken
    : null;

/**
 * What depositing `entered` into the yield returns in its output token. Null
 * unless it can be computed: the API prices a share of that token, in the
 * yield's token, which is the one entered, and no fee is taken first. A 1:1
 * receipt has a price of 1; without a price, nothing says it is one.
 */
export const getYieldOutputAmount = (
  yieldDto: EarnYieldWithProvider,
  entered: Readonly<{ amount: BigNumber; token: Token }>
) => {
  const token = getYieldOutputToken(yieldDto);
  const share = yieldDto.state?.pricePerShareState;
  return token &&
    share?.price.isGreaterThan(0) &&
    sameTokenContract(share.shareToken, token) &&
    equalTokens(entered.token, yieldDto.token) &&
    !yieldDto.mechanics.fee?.deposit?.isGreaterThan(0)
    ? { amount: entered.amount.dividedBy(share.price), token }
    : null;
};

const hasPositivePricePerShare = (yieldDto: EarnYieldWithProvider) =>
  yieldDto.state?.pricePerShareState?.price.isGreaterThan(0) ?? false;

export const hasYieldBearingOutputToken = (yieldDto: EarnYieldWithProvider) =>
  getYieldOutputToken(yieldDto) !== null && hasPositivePricePerShare(yieldDto);

/**
 * A Makina vault: its withdrawal dates are estimates that wait on the
 * provider's finalization, and it reports a deposit capacity.
 */
export const isMakinaYield = (
  yieldDto: Pick<EarnYieldWithProvider, "providerId">
) => yieldDto.providerId === YieldProviderId.Makina;

const isStakingYieldType = (yieldType: ExtendedYieldType) =>
  yieldType === "staking" ||
  yieldType === "liquid_staking" ||
  yieldType === "native_staking" ||
  yieldType === "pooled_staking";

export const isUnstakeYieldType = (yieldType: ExtendedYieldType) =>
  isStakingYieldType(yieldType) || yieldType === "restaking";

export const isDepositYieldType = (yieldType: ExtendedYieldType) =>
  yieldType === "lending" ||
  yieldType === "vault" ||
  yieldType === "fixed_yield" ||
  yieldType === "real_world_asset" ||
  yieldType === "concentrated_liquidity_pool" ||
  yieldType === "liquidity_pool";

const yieldTypesSortRank: { [Key in ExtendedYieldType]: number } = {
  real_world_asset: 1,
  staking: 2,
  liquid_staking: 3,
  native_staking: 4,
  pooled_staking: 5,
  restaking: 6,
  lending: 7,
  vault: 8,
  fixed_yield: 9,
  liquidity_pool: 10,
  concentrated_liquidity_pool: 11,
  unknown: 12,
};

export const getYieldTypesSortRank = (yieldDto: EarnYieldWithProvider) =>
  yieldTypesSortRank[getExtendedYieldType(yieldDto)];

const isEthereumStaking = (yieldDto: EarnYieldWithProvider) =>
  yieldDto.mechanics.type === "staking" &&
  yieldDto.token.network === "ethereum" &&
  yieldDto.token.symbol === "ETH";

const isNativeStaking = (yieldDto: EarnYieldWithProvider) => {
  if (
    !isEthereumStaking(yieldDto) ||
    !isYieldActionArgRequired(yieldDto, "enter", "amount")
  ) {
    return false;
  }

  return (
    getYieldActionArg(yieldDto, "enter", "amount")?.minimum.isEqualTo(32) ??
    false
  );
};

const isPooledStaking = (yieldDto: EarnYieldWithProvider) =>
  isEthereumStaking(yieldDto) && !isNativeStaking(yieldDto);

export const getYieldProviderOptions = (
  yieldDto: EarnYieldWithProvider
): ReadonlyArray<ProviderOption> =>
  getYieldActionArg(yieldDto, "enter", "providerId")?.options ?? [];

/**
 * Keeps a still-advertised selection; otherwise defaults to the first option
 * when the argument is required or only one option is advertised.
 */
export const resolveYieldProviderOption = (
  yieldDto: EarnYieldWithProvider,
  selected: ProviderOption | null
): ProviderOption | null => {
  const argument = getYieldActionArg(yieldDto, "enter", "providerId");
  const options = argument?.options ?? [];

  if (selected !== null && options.includes(selected)) return selected;

  return argument?.required || options.length === 1
    ? (options[0] ?? null)
    : null;
};

export const isYieldValidatorSelectionRequired = (
  yieldDto: EarnYieldWithProvider
) =>
  yieldDto.mechanics.requiresValidatorSelection ||
  isYieldActionArgRequired(yieldDto, "enter", "validatorAddress") ||
  isYieldActionArgRequired(yieldDto, "enter", "validatorAddresses");

const decodeYieldId = Schema.decodeSync(YieldId);

const ethenaUsdeStakingYieldId = decodeYieldId("ethena-usde-staking");
const bittensorSubnetStakingYieldId = decodeYieldId("bittensor-subnet-staking");
/** Root staking and subnet staking, which share one validator list. */
const bittensorStakingYieldIds: ReadonlySet<YieldId> = new Set([
  decodeYieldId("bittensor-native-staking"),
  bittensorSubnetStakingYieldId,
]);

const tronNativeStakingYieldId = decodeYieldId("tron-trx-native-staking");

export const isEthenaUsdeStaking = (yieldId: YieldId) =>
  yieldId === ethenaUsdeStakingYieldId;

/** Staking TRX itself, not through a contract such as JustLend's. */
export const isTronNativeStaking = (yieldId: YieldId) =>
  yieldId === tronNativeStakingYieldId;

export const isBittensorStaking = (yieldId: YieldId) =>
  bittensorStakingYieldIds.has(yieldId);

/** Staking in a subnet's own token, not TAO on the root network. */
export const isBittensorSubnetStaking = (yieldId: YieldId) =>
  yieldId === bittensorSubnetStakingYieldId;

const zeroRewardRateYieldIdWhitelist = new Set<YieldId>([
  decodeYieldId(
    "optimism-usdc-gtusdcb-0x4ffc4e5f1f1f5c43dc9bc27b53728da13b02be35-4626-vault"
  ),
]);

export const isNonZeroRewardRateYield = (
  yieldDto: Pick<EarnYieldWithProvider, "id" | "rewardRate">
) =>
  yieldDto.rewardRate.total.isGreaterThan(0) ||
  zeroRewardRateYieldIdWhitelist.has(yieldDto.id);

/**
 * Yields closed to deposits (`status.enter: false`) that stay visible while
 * their investment schedule pauses deposits. Entry remains disabled for them.
 */
const displayOnlyYields = new Map<
  YieldId,
  { readonly network: Network; readonly yieldType: KnownApiYieldType }
>([
  [
    decodeYieldId("base-usdc-midas-mglo-vault"),
    { network: "base", yieldType: "real_world_asset" },
  ],
  [
    decodeYieldId("robinhood-usdg-midas-mglo-vault"),
    { network: "robinhood", yieldType: "real_world_asset" },
  ],
  [
    decodeYieldId("ethereum-usdc-midas-mglobal-vault"),
    { network: "ethereum", yieldType: "real_world_asset" },
  ],
]);

export const isDisplayOnlyYield = (id: YieldId) => displayOnlyYields.has(id);

export const isYieldVisible = (
  yieldDto: Pick<EarnYieldWithProvider, "id" | "status">
) => yieldDto.status.enter || isDisplayOnlyYield(yieldDto.id);

/**
 * API yield types that can hold a display-only yield within a token-catalog
 * scope; empty when the scope cannot contain one.
 */
export const getDisplayOnlyYieldTypes = (scope: {
  readonly network?: Network;
  readonly yieldTypes?: ReadonlyArray<KnownApiYieldType>;
}): KnownApiYieldType[] => [
  ...new Set(
    Array.from(displayOnlyYields.values())
      .filter(
        ({ network, yieldType }) =>
          (!scope.network || scope.network === network) &&
          (!scope.yieldTypes || scope.yieldTypes.includes(yieldType))
      )
      .map(({ yieldType }) => yieldType)
  ),
];

type TokenYieldOption = {
  readonly token: Parameters<typeof equalTokens>[0];
  readonly availableYields: ReadonlyArray<YieldId>;
};

/**
 * Adds the display-only yields found among all offered yields to the
 * enterable token options, appending tokens that only offer such yields.
 */
export const withDisplayOnlyYields = <Option extends TokenYieldOption>(
  enterable: ReadonlyArray<Option>,
  offered: ReadonlyArray<Option>
): ReadonlyArray<Option> => {
  const options = [...enterable];

  for (const offeredOption of offered) {
    const displayOnly =
      offeredOption.availableYields.filter(isDisplayOnlyYield);
    if (displayOnly.length === 0) continue;

    const index = options.findIndex((option) =>
      equalTokens(option.token, offeredOption.token)
    );
    const option = options[index];
    if (!option) {
      options.push({ ...offeredOption, availableYields: displayOnly });
      continue;
    }

    options[index] = {
      ...option,
      availableYields: [
        ...option.availableYields,
        ...displayOnly.filter((id) => !option.availableYields.includes(id)),
      ],
    };
  }

  return options;
};
