// @ts-nocheck
import * as Schema from "effect/Schema";
// non-recursive definitions
export type Networks =
  | "ethereum"
  | "ethereum-goerli"
  | "ethereum-holesky"
  | "ethereum-sepolia"
  | "ethereum-hoodi"
  | "arbitrum"
  | "base"
  | "base-sepolia"
  | "gnosis"
  | "optimism"
  | "polygon"
  | "polygon-amoy"
  | "starknet"
  | "zksync"
  | "linea"
  | "unichain"
  | "plume"
  | "monad-testnet"
  | "monad"
  | "robinhood"
  | "robinhood-testnet"
  | "arc-testnet"
  | "arc"
  | "avalanche-c"
  | "avalanche-c-atomic"
  | "avalanche-p"
  | "binance"
  | "celo"
  | "fantom"
  | "harmony"
  | "moonriver"
  | "okc"
  | "viction"
  | "core"
  | "sonic"
  | "plasma"
  | "katana"
  | "hyperevm"
  | "tempo"
  | "pharos"
  | "xlayer"
  | "agoric"
  | "akash"
  | "axelar"
  | "band-protocol"
  | "bitsong"
  | "canto"
  | "chihuahua"
  | "comdex"
  | "coreum"
  | "cosmos"
  | "crescent"
  | "cronos"
  | "cudos"
  | "desmos"
  | "dydx"
  | "evmos"
  | "fetch-ai"
  | "gravity-bridge"
  | "injective"
  | "irisnet"
  | "juno"
  | "kava"
  | "ki-network"
  | "mars-protocol"
  | "nym"
  | "okex-chain"
  | "onomy"
  | "osmosis"
  | "persistence"
  | "quicksilver"
  | "regen"
  | "secret"
  | "sentinel"
  | "sommelier"
  | "stafi"
  | "stargaze"
  | "stride"
  | "teritori"
  | "tgrade"
  | "umee"
  | "sei"
  | "mantra"
  | "celestia"
  | "saga"
  | "zetachain"
  | "dymension"
  | "humansai"
  | "neutron"
  | "polkadot"
  | "kusama"
  | "westend"
  | "bittensor"
  | "aptos"
  | "binancebeacon"
  | "cardano"
  | "near"
  | "solana"
  | "solana-devnet"
  | "stellar"
  | "stellar-testnet"
  | "sui"
  | "tezos"
  | "tron"
  | "ton"
  | "ton-testnet"
  | "hyperliquid";
export const Networks = Schema.Literals([
  "ethereum",
  "ethereum-goerli",
  "ethereum-holesky",
  "ethereum-sepolia",
  "ethereum-hoodi",
  "arbitrum",
  "base",
  "base-sepolia",
  "gnosis",
  "optimism",
  "polygon",
  "polygon-amoy",
  "starknet",
  "zksync",
  "linea",
  "unichain",
  "plume",
  "monad-testnet",
  "monad",
  "robinhood",
  "robinhood-testnet",
  "arc-testnet",
  "arc",
  "avalanche-c",
  "avalanche-c-atomic",
  "avalanche-p",
  "binance",
  "celo",
  "fantom",
  "harmony",
  "moonriver",
  "okc",
  "viction",
  "core",
  "sonic",
  "plasma",
  "katana",
  "hyperevm",
  "tempo",
  "pharos",
  "xlayer",
  "agoric",
  "akash",
  "axelar",
  "band-protocol",
  "bitsong",
  "canto",
  "chihuahua",
  "comdex",
  "coreum",
  "cosmos",
  "crescent",
  "cronos",
  "cudos",
  "desmos",
  "dydx",
  "evmos",
  "fetch-ai",
  "gravity-bridge",
  "injective",
  "irisnet",
  "juno",
  "kava",
  "ki-network",
  "mars-protocol",
  "nym",
  "okex-chain",
  "onomy",
  "osmosis",
  "persistence",
  "quicksilver",
  "regen",
  "secret",
  "sentinel",
  "sommelier",
  "stafi",
  "stargaze",
  "stride",
  "teritori",
  "tgrade",
  "umee",
  "sei",
  "mantra",
  "celestia",
  "saga",
  "zetachain",
  "dymension",
  "humansai",
  "neutron",
  "polkadot",
  "kusama",
  "westend",
  "bittensor",
  "aptos",
  "binancebeacon",
  "cardano",
  "near",
  "solana",
  "solana-devnet",
  "stellar",
  "stellar-testnet",
  "sui",
  "tezos",
  "tron",
  "ton",
  "ton-testnet",
  "hyperliquid",
]).annotate({ identifier: "Networks" });
export type GetBalancesArgumentsDto = {
  readonly cAddressBech?: string;
  readonly pAddressBech?: string;
  readonly autoSweepDayOfMonth?: number;
  readonly autoSweepTimezone?: string;
};
export const GetBalancesArgumentsDto = Schema.Struct({
  cAddressBech: Schema.optionalKey(Schema.String),
  pAddressBech: Schema.optionalKey(Schema.String),
  autoSweepDayOfMonth: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(31).annotate({
          expected: "a value less than or equal to 31",
        })
      )
  ),
  autoSweepTimezone: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "GetBalancesArgumentsDto" });
export type BalanceType =
  | "active"
  | "entering"
  | "exiting"
  | "withdrawable"
  | "claimable"
  | "locked";
export const BalanceType = Schema.Literals([
  "active",
  "entering",
  "exiting",
  "withdrawable",
  "claimable",
  "locked",
]).annotate({ identifier: "BalanceType" });
export type ArgumentFieldDto = {
  readonly name:
    | "amount"
    | "amountRaw"
    | "slippageBps"
    | "amounts"
    | "shareAmount"
    | "shareAmountRaw"
    | "validatorAddress"
    | "validatorAddresses"
    | "receiverAddress"
    | "providerId"
    | "duration"
    | "inputToken"
    | "inputTokenNetwork"
    | "outputToken"
    | "outputTokenNetwork"
    | "subnetId"
    | "tronResource"
    | "feeConfigurationId"
    | "cosmosPubKey"
    | "tezosPubKey"
    | "cAddressBech"
    | "pAddressBech"
    | "executionMode"
    | "route"
    | "ledgerWalletApiCompatible"
    | "useMaxAmount"
    | "useInstantExecution"
    | "useAutoClaim"
    | "rangeMin"
    | "rangeMax"
    | "percentage"
    | "tokenId"
    | "skipPrechecks"
    | "useMaxAllowance"
    | "feePayerAddress"
    | "encryptedAmount"
    | "encryptedAmountProof"
    | "encryptedLegAmounts"
    | "encryptedLegProof"
    | "decryptedAmount"
    | "decryptionProof";
  readonly type: "string" | "number" | "address" | "enum" | "boolean";
  readonly label: string;
  readonly description?: string;
  readonly required?: boolean;
  readonly options?: ReadonlyArray<string>;
  readonly optionsRef?: string;
  readonly default?: Schema.Json;
  readonly placeholder?: string;
  readonly minimum?: string | null;
  readonly maximum?: string | null;
  readonly isArray?: boolean;
};
export const ArgumentFieldDto = Schema.Struct({
  name: Schema.Literals([
    "amount",
    "amountRaw",
    "slippageBps",
    "amounts",
    "shareAmount",
    "shareAmountRaw",
    "validatorAddress",
    "validatorAddresses",
    "receiverAddress",
    "providerId",
    "duration",
    "inputToken",
    "inputTokenNetwork",
    "outputToken",
    "outputTokenNetwork",
    "subnetId",
    "tronResource",
    "feeConfigurationId",
    "cosmosPubKey",
    "tezosPubKey",
    "cAddressBech",
    "pAddressBech",
    "executionMode",
    "route",
    "ledgerWalletApiCompatible",
    "useMaxAmount",
    "useInstantExecution",
    "useAutoClaim",
    "rangeMin",
    "rangeMax",
    "percentage",
    "tokenId",
    "skipPrechecks",
    "useMaxAllowance",
    "feePayerAddress",
    "encryptedAmount",
    "encryptedAmountProof",
    "encryptedLegAmounts",
    "encryptedLegProof",
    "decryptedAmount",
    "decryptionProof",
  ]),
  type: Schema.Literals(["string", "number", "address", "enum", "boolean"]),
  label: Schema.String,
  description: Schema.optionalKey(Schema.String),
  required: Schema.optionalKey(Schema.Boolean),
  options: Schema.optionalKey(Schema.Array(Schema.String)),
  optionsRef: Schema.optionalKey(Schema.String),
  default: Schema.optionalKey(Schema.Json.annotate({ expected: "JSON value" })),
  placeholder: Schema.optionalKey(Schema.String),
  minimum: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  maximum: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  isArray: Schema.optionalKey(Schema.Boolean),
}).annotate({ identifier: "ArgumentFieldDto" });
export type TokenDto = {
  readonly symbol: string;
  readonly name: string;
  readonly decimals: number;
  readonly network:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly address?: string;
  readonly logoURI?: string;
  readonly isPoints?: boolean;
  readonly coinGeckoId?: string;
};
export const TokenDto = Schema.Struct({
  symbol: Schema.String,
  name: Schema.String,
  decimals: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  network: Schema.Literals([
    "ethereum",
    "ethereum-goerli",
    "ethereum-holesky",
    "ethereum-sepolia",
    "ethereum-hoodi",
    "arbitrum",
    "base",
    "base-sepolia",
    "gnosis",
    "optimism",
    "polygon",
    "polygon-amoy",
    "starknet",
    "zksync",
    "linea",
    "unichain",
    "plume",
    "monad-testnet",
    "monad",
    "robinhood",
    "robinhood-testnet",
    "arc-testnet",
    "arc",
    "avalanche-c",
    "avalanche-c-atomic",
    "avalanche-p",
    "binance",
    "celo",
    "fantom",
    "harmony",
    "moonriver",
    "okc",
    "viction",
    "core",
    "sonic",
    "plasma",
    "katana",
    "hyperevm",
    "tempo",
    "pharos",
    "xlayer",
    "agoric",
    "akash",
    "axelar",
    "band-protocol",
    "bitsong",
    "canto",
    "chihuahua",
    "comdex",
    "coreum",
    "cosmos",
    "crescent",
    "cronos",
    "cudos",
    "desmos",
    "dydx",
    "evmos",
    "fetch-ai",
    "gravity-bridge",
    "injective",
    "irisnet",
    "juno",
    "kava",
    "ki-network",
    "mars-protocol",
    "nym",
    "okex-chain",
    "onomy",
    "osmosis",
    "persistence",
    "quicksilver",
    "regen",
    "secret",
    "sentinel",
    "sommelier",
    "stafi",
    "stargaze",
    "stride",
    "teritori",
    "tgrade",
    "umee",
    "sei",
    "mantra",
    "celestia",
    "saga",
    "zetachain",
    "dymension",
    "humansai",
    "neutron",
    "polkadot",
    "kusama",
    "westend",
    "bittensor",
    "aptos",
    "binancebeacon",
    "cardano",
    "near",
    "solana",
    "solana-devnet",
    "stellar",
    "stellar-testnet",
    "sui",
    "tezos",
    "tron",
    "ton",
    "ton-testnet",
    "hyperliquid",
  ]),
  address: Schema.optionalKey(Schema.String),
  logoURI: Schema.optionalKey(Schema.String),
  isPoints: Schema.optionalKey(Schema.Boolean),
  coinGeckoId: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "TokenDto" });
export type RevShareDetailsDto = {
  readonly minRevShare: number;
  readonly maxRevShare: number;
};
export const RevShareDetailsDto = Schema.Struct({
  minRevShare: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  maxRevShare: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
}).annotate({ identifier: "RevShareDetailsDto" });
export type ValidatorSubnetDto = {
  readonly id: number;
  readonly name?: string;
  readonly tokenSymbol?: string;
  readonly tvl?: string;
  readonly pricePerShare?: string;
};
export const ValidatorSubnetDto = Schema.Struct({
  id: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  name: Schema.optionalKey(Schema.String),
  tokenSymbol: Schema.optionalKey(Schema.String),
  tvl: Schema.optionalKey(Schema.String),
  pricePerShare: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "ValidatorSubnetDto" });
export type YieldErrorDto = {
  readonly yieldId: string;
  readonly error: string;
};
export const YieldErrorDto = Schema.Struct({
  yieldId: Schema.String,
  error: Schema.String,
}).annotate({ identifier: "YieldErrorDto" });
export type YieldStatisticsDto = {
  readonly tvlUsd?: string | null;
  readonly tvl?: string | null;
  readonly tvlRaw?: string | null;
  readonly uniqueUsers?: number | null;
  readonly averagePositionSizeUsd?: string | null;
  readonly averagePositionSize?: string | null;
};
export const YieldStatisticsDto = Schema.Struct({
  tvlUsd: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  tvl: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  tvlRaw: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  uniqueUsers: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.Null])),
  averagePositionSizeUsd: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null])
  ),
  averagePositionSize: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null])
  ),
}).annotate({ identifier: "YieldStatisticsDto" });
export type YieldRiskEntryDto = {
  readonly rating: string;
  readonly source: "credora" | "stakingRewards";
  readonly score: number | null;
};
export const YieldRiskEntryDto = Schema.Struct({
  rating: Schema.String,
  source: Schema.Literals(["credora", "stakingRewards"]),
  score: Schema.Union([Schema.Finite, Schema.Null]),
}).annotate({ identifier: "YieldRiskEntryDto" });
export type YieldStatusDto = {
  readonly enter: boolean;
  readonly exit: boolean;
};
export const YieldStatusDto = Schema.Struct({
  enter: Schema.Boolean,
  exit: Schema.Boolean,
}).annotate({ identifier: "YieldStatusDto" });
export type ERCStandards =
  | "ERC20"
  | "ERC4626"
  | "ERC721"
  | "ERC1155"
  | "ERC7984";
export const ERCStandards = Schema.Literals([
  "ERC20",
  "ERC4626",
  "ERC721",
  "ERC1155",
  "ERC7984",
]).annotate({ identifier: "ERCStandards" });
export type YieldType =
  | "staking"
  | "restaking"
  | "lending"
  | "vault"
  | "fixed_yield"
  | "real_world_asset"
  | "concentrated_liquidity_pool"
  | "liquidity_pool"
  | "liquid_staking";
export const YieldType = Schema.Literals([
  "staking",
  "restaking",
  "lending",
  "vault",
  "fixed_yield",
  "real_world_asset",
  "concentrated_liquidity_pool",
  "liquidity_pool",
  "liquid_staking",
]).annotate({ identifier: "YieldType" });
export type RewardSchedule =
  | "block"
  | "hour"
  | "day"
  | "week"
  | "month"
  | "era"
  | "epoch"
  | "campaign";
export const RewardSchedule = Schema.Literals([
  "block",
  "hour",
  "day",
  "week",
  "month",
  "era",
  "epoch",
  "campaign",
]).annotate({ identifier: "RewardSchedule" });
export type RewardClaiming = "auto" | "manual";
export const RewardClaiming = Schema.Literals(["auto", "manual"]).annotate({
  identifier: "RewardClaiming",
});
export type TimePeriodDto = { readonly seconds: number };
export const TimePeriodDto = Schema.Struct({
  seconds: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
}).annotate({ identifier: "TimePeriodDto" });
export type YieldFeeDto = {
  readonly deposit?: string;
  readonly withdrawal?: string;
  readonly management?: string;
  readonly performance?: string;
};
export const YieldFeeDto = Schema.Struct({
  deposit: Schema.optionalKey(Schema.String),
  withdrawal: Schema.optionalKey(Schema.String),
  management: Schema.optionalKey(Schema.String),
  performance: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "YieldFeeDto" });
export type YieldEntryLimitsDto = {
  readonly minimum: string | null;
  readonly maximum: string | null;
  readonly subsequentMinimum: string | null;
};
export const YieldEntryLimitsDto = Schema.Struct({
  minimum: Schema.Union([Schema.String, Schema.Null]),
  maximum: Schema.Union([Schema.String, Schema.Null]),
  subsequentMinimum: Schema.Union([Schema.String, Schema.Null]),
}).annotate({ identifier: "YieldEntryLimitsDto" });
export type InvestorEligibilityEntryDto = {
  readonly jurisdiction: string;
  readonly tier:
    | "us_retail"
    | "us_accredited"
    | "us_qualified_purchaser"
    | "eu_retail"
    | "eu_professional"
    | "eu_professional_optup"
    | "eu_eligible_counterparty"
    | "uk_retail"
    | "uk_professional"
    | "ch_qualified"
    | "sg_ai"
    | "sg_ii"
    | "hk_pi"
    | "my_sophisticated"
    | "br_qi"
    | "br_pi"
    | "ae_professional";
  readonly verificationLevel:
    | "self_attested"
    | "verified_documentation"
    | "letter"
    | "third_party_attestation";
  readonly expiresAfterDays?: number;
};
export const InvestorEligibilityEntryDto = Schema.Struct({
  jurisdiction: Schema.String,
  tier: Schema.Literals([
    "us_retail",
    "us_accredited",
    "us_qualified_purchaser",
    "eu_retail",
    "eu_professional",
    "eu_professional_optup",
    "eu_eligible_counterparty",
    "uk_retail",
    "uk_professional",
    "ch_qualified",
    "sg_ai",
    "sg_ii",
    "hk_pi",
    "my_sophisticated",
    "br_qi",
    "br_pi",
    "ae_professional",
  ]),
  verificationLevel: Schema.Literals([
    "self_attested",
    "verified_documentation",
    "letter",
    "third_party_attestation",
  ]),
  expiresAfterDays: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
}).annotate({ identifier: "InvestorEligibilityEntryDto" });
export type YieldRoute = "primary" | "secondary";
export const YieldRoute = Schema.Literals(["primary", "secondary"]).annotate({
  identifier: "YieldRoute",
});
export type SelfAttestationDocumentDto = {
  readonly name: string;
  readonly url: string;
};
export const SelfAttestationDocumentDto = Schema.Struct({
  name: Schema.String,
  url: Schema.String,
}).annotate({ identifier: "SelfAttestationDocumentDto" });
export type PossibleFeeTakingMechanismsDto = {
  readonly depositFee: boolean;
  readonly managementFee: boolean;
  readonly performanceFee: boolean;
  readonly validatorRebates: boolean;
};
export const PossibleFeeTakingMechanismsDto = Schema.Struct({
  depositFee: Schema.Boolean,
  managementFee: Schema.Boolean,
  performanceFee: Schema.Boolean,
  validatorRebates: Schema.Boolean,
}).annotate({ identifier: "PossibleFeeTakingMechanismsDto" });
export type CuratorDto = {
  readonly name?: string | null;
  readonly description?: string | null;
  readonly logoURI?: string | null;
};
export const CuratorDto = Schema.Struct({
  name: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  description: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  logoURI: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
}).annotate({ identifier: "CuratorDto" });
export type CapacityDto = {
  readonly current: string;
  readonly max?: string | null;
  readonly remaining?: string | null;
};
export const CapacityDto = Schema.Struct({
  current: Schema.String,
  max: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  remaining: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
}).annotate({ identifier: "CapacityDto" });
export type LiquidityStateDto = {
  readonly liquidity?: string | null;
  readonly utilization?: string | null;
};
export const LiquidityStateDto = Schema.Struct({
  liquidity: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  utilization: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
}).annotate({ identifier: "LiquidityStateDto" });
export type AllocationDto = {
  readonly address: string;
  readonly network:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly name: string;
  readonly yieldId?: string;
  readonly providerId?: string;
  readonly allocation: string;
  readonly allocationUsd: string | null;
  readonly weight: number;
  readonly targetWeight: number;
  readonly rewardRate: { readonly total: number; readonly rateType: string };
  readonly tvl: string | null;
  readonly tvlUsd: string | null;
  readonly maxCapacity: string | null;
  readonly remainingCapacity: string | null;
};
export const AllocationDto = Schema.Struct({
  address: Schema.String,
  network: Schema.Literals([
    "ethereum",
    "ethereum-goerli",
    "ethereum-holesky",
    "ethereum-sepolia",
    "ethereum-hoodi",
    "arbitrum",
    "base",
    "base-sepolia",
    "gnosis",
    "optimism",
    "polygon",
    "polygon-amoy",
    "starknet",
    "zksync",
    "linea",
    "unichain",
    "plume",
    "monad-testnet",
    "monad",
    "robinhood",
    "robinhood-testnet",
    "arc-testnet",
    "arc",
    "avalanche-c",
    "avalanche-c-atomic",
    "avalanche-p",
    "binance",
    "celo",
    "fantom",
    "harmony",
    "moonriver",
    "okc",
    "viction",
    "core",
    "sonic",
    "plasma",
    "katana",
    "hyperevm",
    "tempo",
    "pharos",
    "xlayer",
    "agoric",
    "akash",
    "axelar",
    "band-protocol",
    "bitsong",
    "canto",
    "chihuahua",
    "comdex",
    "coreum",
    "cosmos",
    "crescent",
    "cronos",
    "cudos",
    "desmos",
    "dydx",
    "evmos",
    "fetch-ai",
    "gravity-bridge",
    "injective",
    "irisnet",
    "juno",
    "kava",
    "ki-network",
    "mars-protocol",
    "nym",
    "okex-chain",
    "onomy",
    "osmosis",
    "persistence",
    "quicksilver",
    "regen",
    "secret",
    "sentinel",
    "sommelier",
    "stafi",
    "stargaze",
    "stride",
    "teritori",
    "tgrade",
    "umee",
    "sei",
    "mantra",
    "celestia",
    "saga",
    "zetachain",
    "dymension",
    "humansai",
    "neutron",
    "polkadot",
    "kusama",
    "westend",
    "bittensor",
    "aptos",
    "binancebeacon",
    "cardano",
    "near",
    "solana",
    "solana-devnet",
    "stellar",
    "stellar-testnet",
    "sui",
    "tezos",
    "tron",
    "ton",
    "ton-testnet",
    "hyperliquid",
  ]),
  name: Schema.String,
  yieldId: Schema.optionalKey(Schema.String),
  providerId: Schema.optionalKey(Schema.String),
  allocation: Schema.String,
  allocationUsd: Schema.Union([Schema.String, Schema.Null]),
  weight: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  targetWeight: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  rewardRate: Schema.Struct({
    total: Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    ),
    rateType: Schema.String,
  }),
  tvl: Schema.Union([Schema.String, Schema.Null]),
  tvlUsd: Schema.Union([Schema.String, Schema.Null]),
  maxCapacity: Schema.Union([Schema.String, Schema.Null]),
  remainingCapacity: Schema.Union([Schema.String, Schema.Null]),
}).annotate({ identifier: "AllocationDto" });
export type PathLimitsDto = {
  readonly individualPer24h?: string;
  readonly globalPer24h?: string;
  readonly globalRemainingPer24h?: string;
  readonly maxFractionOfNav?: number;
  readonly liquidityBounded?: boolean;
  readonly availableLiquidity?: string;
  readonly minimumAmount?: string;
};
export const PathLimitsDto = Schema.Struct({
  individualPer24h: Schema.optionalKey(Schema.String),
  globalPer24h: Schema.optionalKey(Schema.String),
  globalRemainingPer24h: Schema.optionalKey(Schema.String),
  maxFractionOfNav: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  liquidityBounded: Schema.optionalKey(Schema.Boolean),
  availableLiquidity: Schema.optionalKey(Schema.String),
  minimumAmount: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "PathLimitsDto" });
export type PathFeeDto = { readonly rate: number };
export const PathFeeDto = Schema.Struct({
  rate: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
}).annotate({ identifier: "PathFeeDto" });
export type ExecutionContractsDto = {
  readonly enter?: ReadonlyArray<string>;
  readonly exit?: ReadonlyArray<string>;
};
export const ExecutionContractsDto = Schema.Struct({
  enter: Schema.optionalKey(Schema.Array(Schema.String)),
  exit: Schema.optionalKey(Schema.Array(Schema.String)),
}).annotate({ identifier: "ExecutionContractsDto" });
export type YieldRewardTokenDto = {
  readonly symbol: string;
  readonly decimals: number;
  readonly network:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly address?: string;
};
export const YieldRewardTokenDto = Schema.Struct({
  symbol: Schema.String,
  decimals: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  network: Schema.Literals([
    "ethereum",
    "ethereum-goerli",
    "ethereum-holesky",
    "ethereum-sepolia",
    "ethereum-hoodi",
    "arbitrum",
    "base",
    "base-sepolia",
    "gnosis",
    "optimism",
    "polygon",
    "polygon-amoy",
    "starknet",
    "zksync",
    "linea",
    "unichain",
    "plume",
    "monad-testnet",
    "monad",
    "robinhood",
    "robinhood-testnet",
    "arc-testnet",
    "arc",
    "avalanche-c",
    "avalanche-c-atomic",
    "avalanche-p",
    "binance",
    "celo",
    "fantom",
    "harmony",
    "moonriver",
    "okc",
    "viction",
    "core",
    "sonic",
    "plasma",
    "katana",
    "hyperevm",
    "tempo",
    "pharos",
    "xlayer",
    "agoric",
    "akash",
    "axelar",
    "band-protocol",
    "bitsong",
    "canto",
    "chihuahua",
    "comdex",
    "coreum",
    "cosmos",
    "crescent",
    "cronos",
    "cudos",
    "desmos",
    "dydx",
    "evmos",
    "fetch-ai",
    "gravity-bridge",
    "injective",
    "irisnet",
    "juno",
    "kava",
    "ki-network",
    "mars-protocol",
    "nym",
    "okex-chain",
    "onomy",
    "osmosis",
    "persistence",
    "quicksilver",
    "regen",
    "secret",
    "sentinel",
    "sommelier",
    "stafi",
    "stargaze",
    "stride",
    "teritori",
    "tgrade",
    "umee",
    "sei",
    "mantra",
    "celestia",
    "saga",
    "zetachain",
    "dymension",
    "humansai",
    "neutron",
    "polkadot",
    "kusama",
    "westend",
    "bittensor",
    "aptos",
    "binancebeacon",
    "cardano",
    "near",
    "solana",
    "solana-devnet",
    "stellar",
    "stellar-testnet",
    "sui",
    "tezos",
    "tron",
    "ton",
    "ton-testnet",
    "hyperliquid",
  ]),
  address: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "YieldRewardTokenDto" });
export type YieldRewardAmountDto = {
  readonly amount: string;
  readonly amountRaw: string;
};
export const YieldRewardAmountDto = Schema.Struct({
  amount: Schema.String,
  amountRaw: Schema.String,
}).annotate({ identifier: "YieldRewardAmountDto" });
export type RewardRateSnapshotDto = {
  readonly timestamp: string;
  readonly rewardRate: string;
};
export const RewardRateSnapshotDto = Schema.Struct({
  timestamp: Schema.String,
  rewardRate: Schema.String,
}).annotate({ identifier: "RewardRateSnapshotDto" });
export type TvlHistoryResponseDto = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly yieldId: string;
  readonly interval: "day" | "week" | "month";
  readonly from: string;
  readonly to: string;
};
export const TvlHistoryResponseDto = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  yieldId: Schema.String,
  interval: Schema.Literals(["day", "week", "month"]),
  from: Schema.String,
  to: Schema.String,
}).annotate({ identifier: "TvlHistoryResponseDto" });
export type CampaignStatus = "draft" | "active" | "paused" | "ended";
export const CampaignStatus = Schema.Literals([
  "draft",
  "active",
  "paused",
  "ended",
]).annotate({ identifier: "CampaignStatus" });
export type CampaignRewardMode = "normal" | "compound";
export const CampaignRewardMode = Schema.Literals([
  "normal",
  "compound",
]).annotate({ identifier: "CampaignRewardMode" });
export type CampaignRewardTotalsDto = {
  readonly earned: string;
  readonly paid: string;
  readonly unpaid: string;
};
export const CampaignRewardTotalsDto = Schema.Struct({
  earned: Schema.String,
  paid: Schema.String,
  unpaid: Schema.String,
}).annotate({ identifier: "CampaignRewardTotalsDto" });
export type CampaignQualificationStatus =
  | "qualified"
  | "below_threshold"
  | "not_eligible";
export const CampaignQualificationStatus = Schema.Literals([
  "qualified",
  "below_threshold",
  "not_eligible",
]).annotate({ identifier: "CampaignQualificationStatus" });
export type ExternalTransactionStatus =
  | "PENDING"
  | "BROADCASTED"
  | "CANCELLED"
  | "REJECTED"
  | "FAILED"
  | "EXPIRED";
export const ExternalTransactionStatus = Schema.Literals([
  "PENDING",
  "BROADCASTED",
  "CANCELLED",
  "REJECTED",
  "FAILED",
  "EXPIRED",
]).annotate({ identifier: "ExternalTransactionStatus" });
export type ReportExternalTransactionDto = {
  readonly externalId: string;
  readonly status: "PENDING" | "CANCELLED" | "REJECTED" | "FAILED" | "EXPIRED";
};
export const ReportExternalTransactionDto = Schema.Struct({
  externalId: Schema.String.check(
    Schema.isMaxCodePoints(255).annotate({
      expected: "a string with at most 255 code points",
    })
  ),
  status: Schema.Literals([
    "PENDING",
    "CANCELLED",
    "REJECTED",
    "FAILED",
    "EXPIRED",
  ]),
}).annotate({ identifier: "ReportExternalTransactionDto" });
export type TransactionDto = {
  readonly id: string;
  readonly title: string;
  readonly network:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly status:
    | "NOT_FOUND"
    | "CREATED"
    | "BLOCKED"
    | "WAITING_FOR_SIGNATURE"
    | "SIGNED"
    | "BROADCASTED"
    | "PENDING"
    | "CONFIRMED"
    | "FAILED"
    | "SKIPPED";
  readonly type:
    | "SWAP"
    | "DEPOSIT"
    | "APPROVAL"
    | "STAKE"
    | "SET_OPERATOR"
    | "CLAIM_UNSTAKED"
    | "REFUND_REQUEST"
    | "CLAIM_REWARDS"
    | "RESTAKE_REWARDS"
    | "UNSTAKE"
    | "SPLIT"
    | "MERGE"
    | "LOCK"
    | "UNLOCK"
    | "SUPPLY"
    | "ADD_LIQUIDITY"
    | "REMOVE_LIQUIDITY"
    | "BRIDGE"
    | "VOTE"
    | "REVOKE"
    | "RESTAKE"
    | "REBOND"
    | "WITHDRAW"
    | "WITHDRAW_ALL"
    | "CREATE_ACCOUNT"
    | "REVEAL"
    | "MIGRATE"
    | "DELEGATE"
    | "UNDELEGATE"
    | "UTXO_P_TO_C_IMPORT"
    | "UTXO_C_TO_P_IMPORT"
    | "WRAP"
    | "UNWRAP"
    | "UNFREEZE_LEGACY"
    | "UNFREEZE_LEGACY_BANDWIDTH"
    | "UNFREEZE_LEGACY_ENERGY"
    | "UNFREEZE_BANDWIDTH"
    | "UNFREEZE_ENERGY"
    | "FREEZE_BANDWIDTH"
    | "FREEZE_ENERGY"
    | "UNDELEGATE_BANDWIDTH"
    | "UNDELEGATE_ENERGY"
    | "P2P_NODE_REQUEST"
    | "CREATE_EIGENPOD"
    | "VERIFY_WITHDRAW_CREDENTIALS"
    | "START_CHECKPOINT"
    | "VERIFY_CHECKPOINT_PROOFS"
    | "QUEUE_WITHDRAWALS"
    | "COMPLETE_QUEUED_WITHDRAWALS"
    | "LZ_DEPOSIT"
    | "LZ_WITHDRAW"
    | "LUGANODES_PROVISION"
    | "LUGANODES_EXIT_REQUEST"
    | "INFSTONES_PROVISION"
    | "INFSTONES_EXIT_REQUEST"
    | "INFSTONES_CLAIM_REQUEST"
    | "BATCH"
    | "REDEEM"
    | "CANCEL_PENDING";
  readonly hash: string | null;
  readonly createdAt: string;
  readonly broadcastedAt: string | null;
  readonly signedTransaction: string | null;
  readonly unsignedTransaction:
    | string
    | { readonly [x: string]: Schema.Json }
    | null;
  readonly annotatedTransaction?: { readonly [x: string]: Schema.Json } | null;
  readonly structuredTransaction?: { readonly [x: string]: Schema.Json } | null;
  readonly stepIndex?: number;
  readonly description?: string;
  readonly error?: string | null;
  readonly gasEstimate?: string;
  readonly explorerUrl?: string | null;
  readonly isMessage?: boolean;
  readonly externalId?: string;
  readonly externalStatus?: ExternalTransactionStatus;
  readonly expiresAt?: string;
};
export const TransactionDto = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  network: Schema.Literals([
    "ethereum",
    "ethereum-goerli",
    "ethereum-holesky",
    "ethereum-sepolia",
    "ethereum-hoodi",
    "arbitrum",
    "base",
    "base-sepolia",
    "gnosis",
    "optimism",
    "polygon",
    "polygon-amoy",
    "starknet",
    "zksync",
    "linea",
    "unichain",
    "plume",
    "monad-testnet",
    "monad",
    "robinhood",
    "robinhood-testnet",
    "arc-testnet",
    "arc",
    "avalanche-c",
    "avalanche-c-atomic",
    "avalanche-p",
    "binance",
    "celo",
    "fantom",
    "harmony",
    "moonriver",
    "okc",
    "viction",
    "core",
    "sonic",
    "plasma",
    "katana",
    "hyperevm",
    "tempo",
    "pharos",
    "xlayer",
    "agoric",
    "akash",
    "axelar",
    "band-protocol",
    "bitsong",
    "canto",
    "chihuahua",
    "comdex",
    "coreum",
    "cosmos",
    "crescent",
    "cronos",
    "cudos",
    "desmos",
    "dydx",
    "evmos",
    "fetch-ai",
    "gravity-bridge",
    "injective",
    "irisnet",
    "juno",
    "kava",
    "ki-network",
    "mars-protocol",
    "nym",
    "okex-chain",
    "onomy",
    "osmosis",
    "persistence",
    "quicksilver",
    "regen",
    "secret",
    "sentinel",
    "sommelier",
    "stafi",
    "stargaze",
    "stride",
    "teritori",
    "tgrade",
    "umee",
    "sei",
    "mantra",
    "celestia",
    "saga",
    "zetachain",
    "dymension",
    "humansai",
    "neutron",
    "polkadot",
    "kusama",
    "westend",
    "bittensor",
    "aptos",
    "binancebeacon",
    "cardano",
    "near",
    "solana",
    "solana-devnet",
    "stellar",
    "stellar-testnet",
    "sui",
    "tezos",
    "tron",
    "ton",
    "ton-testnet",
    "hyperliquid",
  ]),
  status: Schema.Literals([
    "NOT_FOUND",
    "CREATED",
    "BLOCKED",
    "WAITING_FOR_SIGNATURE",
    "SIGNED",
    "BROADCASTED",
    "PENDING",
    "CONFIRMED",
    "FAILED",
    "SKIPPED",
  ]),
  type: Schema.Literals([
    "SWAP",
    "DEPOSIT",
    "APPROVAL",
    "STAKE",
    "SET_OPERATOR",
    "CLAIM_UNSTAKED",
    "REFUND_REQUEST",
    "CLAIM_REWARDS",
    "RESTAKE_REWARDS",
    "UNSTAKE",
    "SPLIT",
    "MERGE",
    "LOCK",
    "UNLOCK",
    "SUPPLY",
    "ADD_LIQUIDITY",
    "REMOVE_LIQUIDITY",
    "BRIDGE",
    "VOTE",
    "REVOKE",
    "RESTAKE",
    "REBOND",
    "WITHDRAW",
    "WITHDRAW_ALL",
    "CREATE_ACCOUNT",
    "REVEAL",
    "MIGRATE",
    "DELEGATE",
    "UNDELEGATE",
    "UTXO_P_TO_C_IMPORT",
    "UTXO_C_TO_P_IMPORT",
    "WRAP",
    "UNWRAP",
    "UNFREEZE_LEGACY",
    "UNFREEZE_LEGACY_BANDWIDTH",
    "UNFREEZE_LEGACY_ENERGY",
    "UNFREEZE_BANDWIDTH",
    "UNFREEZE_ENERGY",
    "FREEZE_BANDWIDTH",
    "FREEZE_ENERGY",
    "UNDELEGATE_BANDWIDTH",
    "UNDELEGATE_ENERGY",
    "P2P_NODE_REQUEST",
    "CREATE_EIGENPOD",
    "VERIFY_WITHDRAW_CREDENTIALS",
    "START_CHECKPOINT",
    "VERIFY_CHECKPOINT_PROOFS",
    "QUEUE_WITHDRAWALS",
    "COMPLETE_QUEUED_WITHDRAWALS",
    "LZ_DEPOSIT",
    "LZ_WITHDRAW",
    "LUGANODES_PROVISION",
    "LUGANODES_EXIT_REQUEST",
    "INFSTONES_PROVISION",
    "INFSTONES_EXIT_REQUEST",
    "INFSTONES_CLAIM_REQUEST",
    "BATCH",
    "REDEEM",
    "CANCEL_PENDING",
  ]),
  hash: Schema.Union([Schema.String, Schema.Null]),
  createdAt: Schema.String.annotate({ format: "date-time" }),
  broadcastedAt: Schema.Union([Schema.String, Schema.Null]),
  signedTransaction: Schema.Union([Schema.String, Schema.Null]),
  unsignedTransaction: Schema.Union(
    [
      Schema.String,
      Schema.Record(
        Schema.String,
        Schema.Json.annotate({ expected: "JSON value" })
      ),
      Schema.Null,
    ],
    { mode: "oneOf" }
  ),
  annotatedTransaction: Schema.optionalKey(
    Schema.Union([
      Schema.Record(
        Schema.String,
        Schema.Json.annotate({ expected: "JSON value" })
      ),
      Schema.Null,
    ])
  ),
  structuredTransaction: Schema.optionalKey(
    Schema.Union([
      Schema.Record(
        Schema.String,
        Schema.Json.annotate({ expected: "JSON value" })
      ),
      Schema.Null,
    ])
  ),
  stepIndex: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  description: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  gasEstimate: Schema.optionalKey(Schema.String),
  explorerUrl: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  isMessage: Schema.optionalKey(Schema.Boolean),
  externalId: Schema.optionalKey(Schema.String),
  externalStatus: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ExternalTransactionStatus> => ExternalTransactionStatus
    )
  ),
  expiresAt: Schema.optionalKey(
    Schema.String.annotate({ format: "date-time" })
  ),
}).annotate({ identifier: "TransactionDto" });
export type ActionEventDto = {
  readonly id: string;
  readonly type:
    | "REDEMPTION_SETTLED"
    | "REDEMPTION_CANCELLED"
    | "DEPOSIT_SETTLED"
    | "DEPOSIT_CANCELLED";
  readonly transactionHash: string | null;
  readonly occurredAt: string;
};
export const ActionEventDto = Schema.Struct({
  id: Schema.String,
  type: Schema.Literals([
    "REDEMPTION_SETTLED",
    "REDEMPTION_CANCELLED",
    "DEPOSIT_SETTLED",
    "DEPOSIT_CANCELLED",
  ]),
  transactionHash: Schema.Union([Schema.String, Schema.Null]),
  occurredAt: Schema.String.annotate({ format: "date-time" }),
}).annotate({ identifier: "ActionEventDto" });
export type ShareTokenDto = {
  readonly address: string;
  readonly symbol: string;
  readonly decimals: number;
  readonly network: string;
};
export const ShareTokenDto = Schema.Struct({
  address: Schema.String,
  symbol: Schema.String,
  decimals: Schema.Int,
  network: Schema.String,
}).annotate({ identifier: "ShareTokenDto" });
export type TransactionType =
  | "SWAP"
  | "DEPOSIT"
  | "APPROVAL"
  | "STAKE"
  | "SET_OPERATOR"
  | "CLAIM_UNSTAKED"
  | "REFUND_REQUEST"
  | "CLAIM_REWARDS"
  | "RESTAKE_REWARDS"
  | "UNSTAKE"
  | "SPLIT"
  | "MERGE"
  | "LOCK"
  | "UNLOCK"
  | "SUPPLY"
  | "ADD_LIQUIDITY"
  | "REMOVE_LIQUIDITY"
  | "BRIDGE"
  | "VOTE"
  | "REVOKE"
  | "RESTAKE"
  | "REBOND"
  | "WITHDRAW"
  | "WITHDRAW_ALL"
  | "CREATE_ACCOUNT"
  | "REVEAL"
  | "MIGRATE"
  | "DELEGATE"
  | "UNDELEGATE"
  | "UTXO_P_TO_C_IMPORT"
  | "UTXO_C_TO_P_IMPORT"
  | "WRAP"
  | "UNWRAP"
  | "UNFREEZE_LEGACY"
  | "UNFREEZE_LEGACY_BANDWIDTH"
  | "UNFREEZE_LEGACY_ENERGY"
  | "UNFREEZE_BANDWIDTH"
  | "UNFREEZE_ENERGY"
  | "FREEZE_BANDWIDTH"
  | "FREEZE_ENERGY"
  | "UNDELEGATE_BANDWIDTH"
  | "UNDELEGATE_ENERGY"
  | "P2P_NODE_REQUEST"
  | "CREATE_EIGENPOD"
  | "VERIFY_WITHDRAW_CREDENTIALS"
  | "START_CHECKPOINT"
  | "VERIFY_CHECKPOINT_PROOFS"
  | "QUEUE_WITHDRAWALS"
  | "COMPLETE_QUEUED_WITHDRAWALS"
  | "LZ_DEPOSIT"
  | "LZ_WITHDRAW"
  | "LUGANODES_PROVISION"
  | "LUGANODES_EXIT_REQUEST"
  | "INFSTONES_PROVISION"
  | "INFSTONES_EXIT_REQUEST"
  | "INFSTONES_CLAIM_REQUEST"
  | "BATCH"
  | "REDEEM"
  | "CANCEL_PENDING";
export const TransactionType = Schema.Literals([
  "SWAP",
  "DEPOSIT",
  "APPROVAL",
  "STAKE",
  "SET_OPERATOR",
  "CLAIM_UNSTAKED",
  "REFUND_REQUEST",
  "CLAIM_REWARDS",
  "RESTAKE_REWARDS",
  "UNSTAKE",
  "SPLIT",
  "MERGE",
  "LOCK",
  "UNLOCK",
  "SUPPLY",
  "ADD_LIQUIDITY",
  "REMOVE_LIQUIDITY",
  "BRIDGE",
  "VOTE",
  "REVOKE",
  "RESTAKE",
  "REBOND",
  "WITHDRAW",
  "WITHDRAW_ALL",
  "CREATE_ACCOUNT",
  "REVEAL",
  "MIGRATE",
  "DELEGATE",
  "UNDELEGATE",
  "UTXO_P_TO_C_IMPORT",
  "UTXO_C_TO_P_IMPORT",
  "WRAP",
  "UNWRAP",
  "UNFREEZE_LEGACY",
  "UNFREEZE_LEGACY_BANDWIDTH",
  "UNFREEZE_LEGACY_ENERGY",
  "UNFREEZE_BANDWIDTH",
  "UNFREEZE_ENERGY",
  "FREEZE_BANDWIDTH",
  "FREEZE_ENERGY",
  "UNDELEGATE_BANDWIDTH",
  "UNDELEGATE_ENERGY",
  "P2P_NODE_REQUEST",
  "CREATE_EIGENPOD",
  "VERIFY_WITHDRAW_CREDENTIALS",
  "START_CHECKPOINT",
  "VERIFY_CHECKPOINT_PROOFS",
  "QUEUE_WITHDRAWALS",
  "COMPLETE_QUEUED_WITHDRAWALS",
  "LZ_DEPOSIT",
  "LZ_WITHDRAW",
  "LUGANODES_PROVISION",
  "LUGANODES_EXIT_REQUEST",
  "INFSTONES_PROVISION",
  "INFSTONES_EXIT_REQUEST",
  "INFSTONES_CLAIM_REQUEST",
  "BATCH",
  "REDEEM",
  "CANCEL_PENDING",
]).annotate({ identifier: "TransactionType" });
export type ShareAmountValueDto = {
  readonly amount: string | null;
  readonly amountRaw: string | null;
  readonly token: {
    readonly address: string;
    readonly symbol: string;
    readonly decimals: number;
    readonly network: string;
  };
  readonly status: "available" | "estimated" | "unavailable";
  readonly reason: string | null;
};
export const ShareAmountValueDto = Schema.Struct({
  amount: Schema.Union([Schema.String, Schema.Null]),
  amountRaw: Schema.Union([Schema.String, Schema.Null]),
  token: Schema.Struct({
    address: Schema.String,
    symbol: Schema.String,
    decimals: Schema.Int,
    network: Schema.String,
  }),
  status: Schema.Literals(["available", "estimated", "unavailable"]),
  reason: Schema.Union([Schema.String, Schema.Null]),
}).annotate({ identifier: "ShareAmountValueDto" });
export type SubmitHashDto = { readonly hash: string };
export const SubmitHashDto = Schema.Struct({
  hash: Schema.String,
}).annotate({ identifier: "SubmitHashDto" });
export type SubmitTransactionDto = { readonly signedTransaction: string };
export const SubmitTransactionDto = Schema.Struct({
  signedTransaction: Schema.String,
}).annotate({ identifier: "SubmitTransactionDto" });
export type KycStatusResponseDto = {
  readonly kycStatus:
    | "not_required"
    | "not_started"
    | "pending"
    | "approved"
    | "rejected";
  readonly authorizeUrl?: string;
};
export const KycStatusResponseDto = Schema.Struct({
  kycStatus: Schema.Literals([
    "not_required",
    "not_started",
    "pending",
    "approved",
    "rejected",
  ]),
  authorizeUrl: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "KycStatusResponseDto" });
export type NetworkDto = {
  readonly id:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly name: string;
  readonly category: "evm" | "cosmos" | "substrate" | "misc";
  readonly logoURI: string;
};
export const NetworkDto = Schema.Struct({
  id: Schema.Literals([
    "ethereum",
    "ethereum-goerli",
    "ethereum-holesky",
    "ethereum-sepolia",
    "ethereum-hoodi",
    "arbitrum",
    "base",
    "base-sepolia",
    "gnosis",
    "optimism",
    "polygon",
    "polygon-amoy",
    "starknet",
    "zksync",
    "linea",
    "unichain",
    "plume",
    "monad-testnet",
    "monad",
    "robinhood",
    "robinhood-testnet",
    "arc-testnet",
    "arc",
    "avalanche-c",
    "avalanche-c-atomic",
    "avalanche-p",
    "binance",
    "celo",
    "fantom",
    "harmony",
    "moonriver",
    "okc",
    "viction",
    "core",
    "sonic",
    "plasma",
    "katana",
    "hyperevm",
    "tempo",
    "pharos",
    "xlayer",
    "agoric",
    "akash",
    "axelar",
    "band-protocol",
    "bitsong",
    "canto",
    "chihuahua",
    "comdex",
    "coreum",
    "cosmos",
    "crescent",
    "cronos",
    "cudos",
    "desmos",
    "dydx",
    "evmos",
    "fetch-ai",
    "gravity-bridge",
    "injective",
    "irisnet",
    "juno",
    "kava",
    "ki-network",
    "mars-protocol",
    "nym",
    "okex-chain",
    "onomy",
    "osmosis",
    "persistence",
    "quicksilver",
    "regen",
    "secret",
    "sentinel",
    "sommelier",
    "stafi",
    "stargaze",
    "stride",
    "teritori",
    "tgrade",
    "umee",
    "sei",
    "mantra",
    "celestia",
    "saga",
    "zetachain",
    "dymension",
    "humansai",
    "neutron",
    "polkadot",
    "kusama",
    "westend",
    "bittensor",
    "aptos",
    "binancebeacon",
    "cardano",
    "near",
    "solana",
    "solana-devnet",
    "stellar",
    "stellar-testnet",
    "sui",
    "tezos",
    "tron",
    "ton",
    "ton-testnet",
    "hyperliquid",
  ]),
  name: Schema.String,
  category: Schema.Literals(["evm", "cosmos", "substrate", "misc"]),
  logoURI: Schema.String,
}).annotate({ identifier: "NetworkDto" });
export type HealthStatus = "OK" | "FAIL";
export const HealthStatus = Schema.Literals(["OK", "FAIL"]).annotate({
  identifier: "HealthStatus",
});
export type ProviderDto = {
  readonly name: string;
  readonly id: string;
  readonly logoURI: string;
  readonly description: string;
  readonly website: string;
  readonly tvlUsd: string | null;
  readonly type: "protocol" | "validator_provider";
  readonly references?: ReadonlyArray<string> | null;
};
export const ProviderDto = Schema.Struct({
  name: Schema.String,
  id: Schema.String,
  logoURI: Schema.String,
  description: Schema.String,
  website: Schema.String,
  tvlUsd: Schema.Union([Schema.String, Schema.Null]),
  type: Schema.Literals(["protocol", "validator_provider"]),
  references: Schema.optionalKey(
    Schema.Union([Schema.Array(Schema.String), Schema.Null])
  ),
}).annotate({ identifier: "ProviderDto" });
export type BalancesQueryDto = {
  readonly yieldId?: string;
  readonly address: string;
  readonly network: Networks;
  readonly arguments?: GetBalancesArgumentsDto;
};
export const BalancesQueryDto = Schema.Struct({
  yieldId: Schema.optionalKey(Schema.String),
  address: Schema.String,
  network: Schema.suspend((): Schema.Codec<Networks> => Networks),
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<GetBalancesArgumentsDto> => GetBalancesArgumentsDto
    )
  ),
}).annotate({ identifier: "BalancesQueryDto" });
export type YieldBalancesRequestDto = {
  readonly address: string;
  readonly arguments?: GetBalancesArgumentsDto;
};
export const YieldBalancesRequestDto = Schema.Struct({
  address: Schema.String,
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<GetBalancesArgumentsDto> => GetBalancesArgumentsDto
    )
  ),
}).annotate({ identifier: "YieldBalancesRequestDto" });
export type PendingActionDto = {
  readonly intent: "enter" | "manage" | "exit";
  readonly type:
    | "STAKE"
    | "UNSTAKE"
    | "WITHDRAW_REQUEST"
    | "INSTANT_WITHDRAW"
    | "CLAIM_REWARDS"
    | "AUTO_SWEEP_UNSTAKE_REWARDS"
    | "AUTO_SWEEP_WITHDRAW_REWARDS"
    | "RESTAKE_REWARDS"
    | "WITHDRAW"
    | "WITHDRAW_ALL"
    | "RESTAKE"
    | "CLAIM_UNSTAKED"
    | "REFUND_REQUEST"
    | "UNLOCK_LOCKED"
    | "STAKE_LOCKED"
    | "VOTE"
    | "REVOKE"
    | "VOTE_LOCKED"
    | "REVOTE"
    | "REBOND"
    | "MIGRATE"
    | "VERIFY_WITHDRAW_CREDENTIALS"
    | "DELEGATE"
    | "MERGE"
    | "CANCEL_PENDING"
    | "WRAP"
    | "UNWRAP";
  readonly passthrough: string;
  readonly arguments?: {
    readonly fields: ReadonlyArray<ArgumentFieldDto>;
    readonly notes?: string;
  };
  readonly amount?: string | null;
};
export const PendingActionDto = Schema.Struct({
  intent: Schema.Literals(["enter", "manage", "exit"]),
  type: Schema.Literals([
    "STAKE",
    "UNSTAKE",
    "WITHDRAW_REQUEST",
    "INSTANT_WITHDRAW",
    "CLAIM_REWARDS",
    "AUTO_SWEEP_UNSTAKE_REWARDS",
    "AUTO_SWEEP_WITHDRAW_REWARDS",
    "RESTAKE_REWARDS",
    "WITHDRAW",
    "WITHDRAW_ALL",
    "RESTAKE",
    "CLAIM_UNSTAKED",
    "REFUND_REQUEST",
    "UNLOCK_LOCKED",
    "STAKE_LOCKED",
    "VOTE",
    "REVOKE",
    "VOTE_LOCKED",
    "REVOTE",
    "REBOND",
    "MIGRATE",
    "VERIFY_WITHDRAW_CREDENTIALS",
    "DELEGATE",
    "MERGE",
    "CANCEL_PENDING",
    "WRAP",
    "UNWRAP",
  ]),
  passthrough: Schema.String,
  arguments: Schema.optionalKey(
    Schema.Struct({
      fields: Schema.Array(ArgumentFieldDto),
      notes: Schema.optionalKey(Schema.String),
    })
  ),
  amount: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
}).annotate({ identifier: "PendingActionDto" });
export type ArgumentSchemaDto = {
  readonly fields: ReadonlyArray<ArgumentFieldDto>;
  readonly notes?: string;
};
export const ArgumentSchemaDto = Schema.Struct({
  fields: Schema.Array(ArgumentFieldDto),
  notes: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "ArgumentSchemaDto" });
export type RewardDto = {
  readonly rate: number;
  readonly rateType: string;
  readonly token: TokenDto;
  readonly yieldSource:
    | "staking"
    | "liquid_staking"
    | "restaking"
    | "protocol_incentive"
    | "campaign_incentive"
    | "points"
    | "lending"
    | "mev"
    | "real_world_asset_yield"
    | "vault";
  readonly description?: string;
};
export const RewardDto = Schema.Struct({
  rate: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  rateType: Schema.String,
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  yieldSource: Schema.Literals([
    "staking",
    "liquid_staking",
    "restaking",
    "protocol_incentive",
    "campaign_incentive",
    "points",
    "lending",
    "mev",
    "real_world_asset_yield",
    "vault",
  ]),
  description: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "RewardDto" });
export type PricePerShareStateDto = {
  readonly price: number;
  readonly shareToken: TokenDto;
  readonly quoteToken: TokenDto;
};
export const PricePerShareStateDto = Schema.Struct({
  price: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  shareToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  quoteToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
}).annotate({ identifier: "PricePerShareStateDto" });
export type ConcentratedLiquidityPoolStateDto = {
  readonly baseApr: number;
  readonly price: number;
  readonly tickSpacing: number;
  readonly minTick: number;
  readonly maxTick: number;
  readonly volume24hUsd: number | null;
  readonly fee24hUsd: number | null;
  readonly tvlUsd: number | null;
  readonly feeTier: number;
  readonly baseToken: TokenDto;
  readonly quoteToken: TokenDto;
};
export const ConcentratedLiquidityPoolStateDto = Schema.Struct({
  baseApr: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  price: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  tickSpacing: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  minTick: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  maxTick: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  volume24hUsd: Schema.Union([Schema.Finite, Schema.Null]),
  fee24hUsd: Schema.Union([Schema.Finite, Schema.Null]),
  tvlUsd: Schema.Union([Schema.Finite, Schema.Null]),
  feeTier: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  baseToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  quoteToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
}).annotate({ identifier: "ConcentratedLiquidityPoolStateDto" });
export type ConfirmedOutcomeOutgoingDto = {
  readonly amount: string;
  readonly amountRaw: string;
  readonly token: TokenDto;
};
export const ConfirmedOutcomeOutgoingDto = Schema.Struct({
  amount: Schema.String,
  amountRaw: Schema.String,
  token: TokenDto,
}).annotate({ identifier: "ConfirmedOutcomeOutgoingDto" });
export type OutcomeOutgoingDto = {
  readonly amount: string | null;
  readonly amountRaw: string | null;
  readonly token: TokenDto;
};
export const OutcomeOutgoingDto = Schema.Struct({
  amount: Schema.Union([Schema.String, Schema.Null]),
  amountRaw: Schema.Union([Schema.String, Schema.Null]),
  token: TokenDto,
}).annotate({ identifier: "OutcomeOutgoingDto" });
export type RevShareTiersDto = {
  readonly trial?: RevShareDetailsDto;
  readonly standard?: RevShareDetailsDto;
  readonly pro?: RevShareDetailsDto;
};
export const RevShareTiersDto = Schema.Struct({
  trial: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<RevShareDetailsDto> => RevShareDetailsDto)
  ),
  standard: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<RevShareDetailsDto> => RevShareDetailsDto)
  ),
  pro: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<RevShareDetailsDto> => RevShareDetailsDto)
  ),
}).annotate({ identifier: "RevShareTiersDto" });
export type YieldRiskSummaryDto = {
  readonly ratings: ReadonlyArray<YieldRiskEntryDto>;
};
export const YieldRiskSummaryDto = Schema.Struct({
  ratings: Schema.Array(YieldRiskEntryDto),
}).annotate({ identifier: "YieldRiskSummaryDto" });
export type YieldMetadataDto = {
  readonly name: string;
  readonly logoURI: string;
  readonly description: string;
  readonly documentation: string;
  readonly underMaintenance: boolean;
  readonly deprecated: boolean;
  readonly supportedStandards: ReadonlyArray<ERCStandards>;
  readonly supportsCampaigns: boolean;
};
export const YieldMetadataDto = Schema.Struct({
  name: Schema.String,
  logoURI: Schema.String,
  description: Schema.String,
  documentation: Schema.String,
  underMaintenance: Schema.Boolean,
  deprecated: Schema.Boolean,
  supportedStandards: Schema.Array(ERCStandards),
  supportsCampaigns: Schema.Boolean,
}).annotate({ identifier: "YieldMetadataDto" });
export type SettlementSpecDto = {
  readonly type: "atomic" | "next_business_day" | "cohort" | "cooldown";
  readonly marketDays?: number;
  readonly estimatedDuration?: TimePeriodDto;
  readonly estimatedSettlementAt?: string;
  readonly claimRequired?: boolean;
  readonly instantPortion?: number;
  readonly deferredDeliveryAt?: string;
};
export const SettlementSpecDto = Schema.Struct({
  type: Schema.Literals(["atomic", "next_business_day", "cohort", "cooldown"]),
  marketDays: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  estimatedDuration: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto)
  ),
  estimatedSettlementAt: Schema.optionalKey(Schema.String),
  claimRequired: Schema.optionalKey(Schema.Boolean),
  instantPortion: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  deferredDeliveryAt: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "SettlementSpecDto" });
export type AccrualSpecDto = {
  readonly startsAt:
    | "immediate"
    | "next_business_day"
    | "on_cycle_start"
    | "on_settlement";
  readonly startsAtDate?: string;
  readonly minimumHold?: TimePeriodDto;
};
export const AccrualSpecDto = Schema.Struct({
  startsAt: Schema.Literals([
    "immediate",
    "next_business_day",
    "on_cycle_start",
    "on_settlement",
  ]),
  startsAtDate: Schema.optionalKey(Schema.String),
  minimumHold: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto)
  ),
}).annotate({ identifier: "AccrualSpecDto" });
export type KycEligibilityDto = {
  readonly defaultPolicy: "deny" | "allow";
  readonly countries: ReadonlyArray<string>;
  readonly blockedCountries: ReadonlyArray<string>;
  readonly blockedSubdivisions: ReadonlyArray<string>;
  readonly usPersonAllowed: boolean;
  readonly geoBlockingEnforced?: boolean;
  readonly investorEligibility: ReadonlyArray<InvestorEligibilityEntryDto>;
  readonly subjectTypes: ReadonlyArray<"KYC" | "KYB">;
};
export const KycEligibilityDto = Schema.Struct({
  defaultPolicy: Schema.Literals(["deny", "allow"]),
  countries: Schema.Array(Schema.String),
  blockedCountries: Schema.Array(Schema.String),
  blockedSubdivisions: Schema.Array(Schema.String),
  usPersonAllowed: Schema.Boolean,
  geoBlockingEnforced: Schema.optionalKey(Schema.Boolean),
  investorEligibility: Schema.Array(InvestorEligibilityEntryDto),
  subjectTypes: Schema.Array(Schema.Literals(["KYC", "KYB"])),
}).annotate({ identifier: "KycEligibilityDto" });
export type ActionArgumentsDto = {
  readonly amount?: string;
  readonly amountRaw?: string;
  readonly amounts?: ReadonlyArray<string>;
  readonly shareAmount?: string;
  readonly shareAmountRaw?: string;
  readonly validatorAddress?: string;
  readonly validatorAddresses?: ReadonlyArray<string>;
  readonly providerId?: string;
  readonly duration?: number;
  readonly inputToken?: string;
  readonly inputTokenNetwork?:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly outputToken?: string;
  readonly outputTokenNetwork?:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly subnetId?: number;
  readonly tronResource?: "BANDWIDTH" | "ENERGY";
  readonly feeConfigurationId?: string;
  readonly cosmosPubKey?: string;
  readonly tezosPubKey?: string;
  readonly cAddressBech?: string;
  readonly pAddressBech?: string;
  readonly executionMode?: "individual" | "batched";
  readonly route?: YieldRoute;
  readonly ledgerWalletApiCompatible?: boolean;
  readonly useMaxAmount?: boolean;
  readonly useInstantExecution?: boolean;
  readonly useAutoClaim?: boolean;
  readonly skipPrechecks?: boolean;
  readonly slippageBps?: number;
  readonly useMaxAllowance?: boolean;
  readonly feePayerAddress?: string;
  readonly encryptedAmount?: string;
  readonly encryptedAmountProof?: string;
  readonly encryptedLegAmounts?: ReadonlyArray<string>;
  readonly encryptedLegProof?: string;
  readonly decryptedAmount?: string;
  readonly decryptionProof?: string;
  readonly receiverAddress?: string;
  readonly rangeMin?: string;
  readonly rangeMax?: string;
  readonly percentage?: number;
  readonly tokenId?: string;
};
export const ActionArgumentsDto = Schema.Struct({
  amount: Schema.optionalKey(Schema.String),
  amountRaw: Schema.optionalKey(Schema.String),
  amounts: Schema.optionalKey(Schema.Array(Schema.String)),
  shareAmount: Schema.optionalKey(Schema.String),
  shareAmountRaw: Schema.optionalKey(Schema.String),
  validatorAddress: Schema.optionalKey(Schema.String),
  validatorAddresses: Schema.optionalKey(Schema.Array(Schema.String)),
  providerId: Schema.optionalKey(Schema.String),
  duration: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  inputToken: Schema.optionalKey(Schema.String),
  inputTokenNetwork: Schema.optionalKey(
    Schema.Literals([
      "ethereum",
      "ethereum-goerli",
      "ethereum-holesky",
      "ethereum-sepolia",
      "ethereum-hoodi",
      "arbitrum",
      "base",
      "base-sepolia",
      "gnosis",
      "optimism",
      "polygon",
      "polygon-amoy",
      "starknet",
      "zksync",
      "linea",
      "unichain",
      "plume",
      "monad-testnet",
      "monad",
      "robinhood",
      "robinhood-testnet",
      "arc-testnet",
      "arc",
      "avalanche-c",
      "avalanche-c-atomic",
      "avalanche-p",
      "binance",
      "celo",
      "fantom",
      "harmony",
      "moonriver",
      "okc",
      "viction",
      "core",
      "sonic",
      "plasma",
      "katana",
      "hyperevm",
      "tempo",
      "pharos",
      "xlayer",
      "agoric",
      "akash",
      "axelar",
      "band-protocol",
      "bitsong",
      "canto",
      "chihuahua",
      "comdex",
      "coreum",
      "cosmos",
      "crescent",
      "cronos",
      "cudos",
      "desmos",
      "dydx",
      "evmos",
      "fetch-ai",
      "gravity-bridge",
      "injective",
      "irisnet",
      "juno",
      "kava",
      "ki-network",
      "mars-protocol",
      "nym",
      "okex-chain",
      "onomy",
      "osmosis",
      "persistence",
      "quicksilver",
      "regen",
      "secret",
      "sentinel",
      "sommelier",
      "stafi",
      "stargaze",
      "stride",
      "teritori",
      "tgrade",
      "umee",
      "sei",
      "mantra",
      "celestia",
      "saga",
      "zetachain",
      "dymension",
      "humansai",
      "neutron",
      "polkadot",
      "kusama",
      "westend",
      "bittensor",
      "aptos",
      "binancebeacon",
      "cardano",
      "near",
      "solana",
      "solana-devnet",
      "stellar",
      "stellar-testnet",
      "sui",
      "tezos",
      "tron",
      "ton",
      "ton-testnet",
      "hyperliquid",
    ])
  ),
  outputToken: Schema.optionalKey(Schema.String),
  outputTokenNetwork: Schema.optionalKey(
    Schema.Literals([
      "ethereum",
      "ethereum-goerli",
      "ethereum-holesky",
      "ethereum-sepolia",
      "ethereum-hoodi",
      "arbitrum",
      "base",
      "base-sepolia",
      "gnosis",
      "optimism",
      "polygon",
      "polygon-amoy",
      "starknet",
      "zksync",
      "linea",
      "unichain",
      "plume",
      "monad-testnet",
      "monad",
      "robinhood",
      "robinhood-testnet",
      "arc-testnet",
      "arc",
      "avalanche-c",
      "avalanche-c-atomic",
      "avalanche-p",
      "binance",
      "celo",
      "fantom",
      "harmony",
      "moonriver",
      "okc",
      "viction",
      "core",
      "sonic",
      "plasma",
      "katana",
      "hyperevm",
      "tempo",
      "pharos",
      "xlayer",
      "agoric",
      "akash",
      "axelar",
      "band-protocol",
      "bitsong",
      "canto",
      "chihuahua",
      "comdex",
      "coreum",
      "cosmos",
      "crescent",
      "cronos",
      "cudos",
      "desmos",
      "dydx",
      "evmos",
      "fetch-ai",
      "gravity-bridge",
      "injective",
      "irisnet",
      "juno",
      "kava",
      "ki-network",
      "mars-protocol",
      "nym",
      "okex-chain",
      "onomy",
      "osmosis",
      "persistence",
      "quicksilver",
      "regen",
      "secret",
      "sentinel",
      "sommelier",
      "stafi",
      "stargaze",
      "stride",
      "teritori",
      "tgrade",
      "umee",
      "sei",
      "mantra",
      "celestia",
      "saga",
      "zetachain",
      "dymension",
      "humansai",
      "neutron",
      "polkadot",
      "kusama",
      "westend",
      "bittensor",
      "aptos",
      "binancebeacon",
      "cardano",
      "near",
      "solana",
      "solana-devnet",
      "stellar",
      "stellar-testnet",
      "sui",
      "tezos",
      "tron",
      "ton",
      "ton-testnet",
      "hyperliquid",
    ])
  ),
  subnetId: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  tronResource: Schema.optionalKey(Schema.Literals(["BANDWIDTH", "ENERGY"])),
  feeConfigurationId: Schema.optionalKey(Schema.String),
  cosmosPubKey: Schema.optionalKey(Schema.String),
  tezosPubKey: Schema.optionalKey(Schema.String),
  cAddressBech: Schema.optionalKey(Schema.String),
  pAddressBech: Schema.optionalKey(Schema.String),
  executionMode: Schema.optionalKey(Schema.Literals(["individual", "batched"])),
  route: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldRoute> => YieldRoute)
  ),
  ledgerWalletApiCompatible: Schema.optionalKey(Schema.Boolean),
  useMaxAmount: Schema.optionalKey(Schema.Boolean),
  useInstantExecution: Schema.optionalKey(Schema.Boolean),
  useAutoClaim: Schema.optionalKey(Schema.Boolean),
  skipPrechecks: Schema.optionalKey(Schema.Boolean),
  slippageBps: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  useMaxAllowance: Schema.optionalKey(Schema.Boolean),
  feePayerAddress: Schema.optionalKey(Schema.String),
  encryptedAmount: Schema.optionalKey(Schema.String),
  encryptedAmountProof: Schema.optionalKey(Schema.String),
  encryptedLegAmounts: Schema.optionalKey(Schema.Array(Schema.String)),
  encryptedLegProof: Schema.optionalKey(Schema.String),
  decryptedAmount: Schema.optionalKey(Schema.String),
  decryptionProof: Schema.optionalKey(Schema.String),
  receiverAddress: Schema.optionalKey(Schema.String),
  rangeMin: Schema.optionalKey(Schema.String),
  rangeMax: Schema.optionalKey(Schema.String),
  percentage: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(100).annotate({
          expected: "a value less than or equal to 100",
        })
      )
  ),
  tokenId: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "ActionArgumentsDto" });
export type SelfAttestationDto = {
  readonly documents: ReadonlyArray<SelfAttestationDocumentDto>;
  readonly notes?: string;
};
export const SelfAttestationDto = Schema.Struct({
  documents: Schema.Array(SelfAttestationDocumentDto),
  notes: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "SelfAttestationDto" });
export type YieldRewardsSummaryResponseDto = {
  readonly yieldId: string;
  readonly address: string;
  readonly token: YieldRewardTokenDto;
  readonly last24H: YieldRewardAmountDto;
  readonly last7D: YieldRewardAmountDto;
  readonly last30D: YieldRewardAmountDto;
  readonly lastYear: YieldRewardAmountDto;
  readonly total: YieldRewardAmountDto;
};
export const YieldRewardsSummaryResponseDto = Schema.Struct({
  yieldId: Schema.String,
  address: Schema.String,
  token: YieldRewardTokenDto,
  last24H: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ),
  last7D: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ),
  last30D: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ),
  lastYear: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ),
  total: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ),
}).annotate({ identifier: "YieldRewardsSummaryResponseDto" });
export type RewardRateHistoryResponseDto = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items: ReadonlyArray<RewardRateSnapshotDto>;
  readonly yieldId: string;
  readonly interval: "day" | "week" | "month";
  readonly from: string;
  readonly to: string;
};
export const RewardRateHistoryResponseDto = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  items: Schema.Array(RewardRateSnapshotDto),
  yieldId: Schema.String,
  interval: Schema.Literals(["day", "week", "month"]),
  from: Schema.String,
  to: Schema.String,
}).annotate({ identifier: "RewardRateHistoryResponseDto" });
export type CampaignRewardsDto = {
  readonly campaignId: string;
  readonly yieldId: string;
  readonly status: CampaignStatus;
  readonly rewardMode: CampaignRewardMode;
  readonly rewardToken: TokenDto;
  readonly totals: CampaignRewardTotalsDto;
  readonly inputTokenTotals: {
    readonly earned: string;
    readonly paid: string;
    readonly unpaid: string;
  };
  readonly accruedThrough: string | null;
  readonly nextPayoutDueAt: string | null;
  readonly qualification: {
    readonly status: CampaignQualificationStatus;
    readonly qualifyingBalance: string;
    readonly incentivizedBalance: string;
  };
};
export const CampaignRewardsDto = Schema.Struct({
  campaignId: Schema.String.annotate({ format: "uuid" }),
  yieldId: Schema.String,
  status: CampaignStatus,
  rewardMode: CampaignRewardMode,
  rewardToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  totals: Schema.suspend(
    (): Schema.Codec<CampaignRewardTotalsDto> => CampaignRewardTotalsDto
  ),
  inputTokenTotals: Schema.Struct({
    earned: Schema.String,
    paid: Schema.String,
    unpaid: Schema.String,
  }),
  accruedThrough: Schema.Union([Schema.String, Schema.Null]).annotate({
    format: "date-time",
  }),
  nextPayoutDueAt: Schema.Union([Schema.String, Schema.Null]).annotate({
    format: "date-time",
  }),
  qualification: Schema.Struct({
    status: Schema.suspend(
      (): Schema.Codec<CampaignQualificationStatus> =>
        CampaignQualificationStatus
    ),
    qualifyingBalance: Schema.String,
    incentivizedBalance: Schema.String,
  }),
}).annotate({ identifier: "CampaignRewardsDto" });
export type ConfirmedOutcomeIncomingDto = {
  readonly amount: string;
  readonly amountRaw: string;
  readonly token: ShareTokenDto;
  readonly status: "confirmed";
  readonly reason: string | null;
};
export const ConfirmedOutcomeIncomingDto = Schema.Struct({
  amount: Schema.String,
  amountRaw: Schema.String,
  token: ShareTokenDto,
  status: Schema.Literal("confirmed"),
  reason: Schema.Union([Schema.String, Schema.Null]),
}).annotate({ identifier: "ConfirmedOutcomeIncomingDto" });
export type TransactionGasEstimateDto = {
  readonly amount: string | null;
  readonly token: TokenDto;
  readonly gasLimit?: string;
  readonly stepIndex: number;
  readonly type: TransactionType | null;
};
export const TransactionGasEstimateDto = Schema.Struct({
  amount: Schema.Union([Schema.String, Schema.Null]),
  token: TokenDto,
  gasLimit: Schema.optionalKey(Schema.String),
  stepIndex: Schema.Finite,
  type: Schema.Union([TransactionType, Schema.Null]),
}).annotate({ identifier: "TransactionGasEstimateDto" });
export type HealthStatusDto = {
  readonly status: HealthStatus;
  readonly timestamp: string;
};
export const HealthStatusDto = Schema.Struct({
  status: Schema.suspend((): Schema.Codec<HealthStatus> => HealthStatus),
  timestamp: Schema.String.annotate({ format: "date-time" }),
}).annotate({ identifier: "HealthStatusDto" });
export type BalancesRequestDto = {
  readonly queries: ReadonlyArray<BalancesQueryDto>;
};
export const BalancesRequestDto = Schema.Struct({
  queries: Schema.Array(BalancesQueryDto)
    .check(
      Schema.isMinLength(1).annotate({
        expected: "a value with a length of at least 1",
      })
    )
    .check(
      Schema.isMaxLength(25).annotate({
        expected: "a value with a length of at most 25",
      })
    ),
}).annotate({ identifier: "BalancesRequestDto" });
export type YieldMechanicsArgumentsDto = {
  readonly enter?: ArgumentSchemaDto;
  readonly exit?: ArgumentSchemaDto;
  readonly manage?: { readonly [x: string]: ArgumentSchemaDto };
  readonly balance?: ArgumentSchemaDto;
};
export const YieldMechanicsArgumentsDto = Schema.Struct({
  enter: Schema.optionalKey(ArgumentSchemaDto),
  exit: Schema.optionalKey(ArgumentSchemaDto),
  manage: Schema.optionalKey(Schema.Record(Schema.String, ArgumentSchemaDto)),
  balance: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ArgumentSchemaDto> => ArgumentSchemaDto)
  ),
}).annotate({ identifier: "YieldMechanicsArgumentsDto" });
export type RewardRateDto = {
  readonly total: number;
  readonly rateType: string;
  readonly components: ReadonlyArray<RewardDto>;
};
export const RewardRateDto = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  rateType: Schema.String,
  components: Schema.Array(RewardDto),
}).annotate({ identifier: "RewardRateDto" });
export type YieldStateDto = {
  readonly pricePerShareState?: PricePerShareStateDto;
  readonly concentratedLiquidityPoolState?: ConcentratedLiquidityPoolStateDto;
  readonly capacityState?: CapacityDto;
  readonly liquidityState?: LiquidityStateDto;
  readonly allocations?: ReadonlyArray<AllocationDto>;
};
export const YieldStateDto = Schema.Struct({
  pricePerShareState: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<PricePerShareStateDto> => PricePerShareStateDto
    )
  ),
  concentratedLiquidityPoolState: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ConcentratedLiquidityPoolStateDto> =>
        ConcentratedLiquidityPoolStateDto
    )
  ),
  capacityState: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<CapacityDto> => CapacityDto)
  ),
  liquidityState: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<LiquidityStateDto> => LiquidityStateDto)
  ),
  allocations: Schema.optionalKey(Schema.Array(AllocationDto)),
}).annotate({ identifier: "YieldStateDto" });
export type OutcomeDto = {
  readonly incoming: ShareAmountValueDto;
  readonly outgoing: OutcomeOutgoingDto;
};
export const OutcomeDto = Schema.Struct({
  incoming: ShareAmountValueDto,
  outgoing: OutcomeOutgoingDto,
}).annotate({ identifier: "OutcomeDto" });
export type ValidatorProviderDto = {
  readonly name: string;
  readonly id: string;
  readonly logoURI: string;
  readonly description: string;
  readonly website: string;
  readonly tvlUsd: string | null;
  readonly type: "protocol" | "validator_provider";
  readonly references?: ReadonlyArray<string> | null;
  readonly rank: number;
  readonly preferred: boolean;
  readonly revshare?: RevShareTiersDto | null;
  readonly uniqueId?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
};
export const ValidatorProviderDto = Schema.Struct({
  name: Schema.String,
  id: Schema.String,
  logoURI: Schema.String,
  description: Schema.String,
  website: Schema.String,
  tvlUsd: Schema.Union([Schema.String, Schema.Null]),
  type: Schema.Literals(["protocol", "validator_provider"]),
  references: Schema.optionalKey(
    Schema.Union([Schema.Array(Schema.String), Schema.Null])
  ),
  rank: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  preferred: Schema.Boolean,
  revshare: Schema.optionalKey(
    Schema.Union([RevShareTiersDto, Schema.Null], { mode: "oneOf" })
  ),
  uniqueId: Schema.optionalKey(Schema.String),
  createdAt: Schema.optionalKey(
    Schema.String.annotate({ format: "date-time" })
  ),
  updatedAt: Schema.optionalKey(
    Schema.String.annotate({ format: "date-time" })
  ),
}).annotate({ identifier: "ValidatorProviderDto" });
export type SchedulePathDto = {
  readonly kind: "instant" | "standard";
  readonly cadence: "continuous" | "daily_cutoff" | "periodic" | "scheduled";
  readonly status: "open" | "closed" | "settling";
  readonly businessDaysOnly?: boolean;
  readonly cutoffTime?: string;
  readonly currentWindow?: {
    readonly opensAt: string;
    readonly closesAt: string;
    readonly source?: "onchain" | "api" | "config";
  };
  readonly nextWindow?: {
    readonly opensAt: string;
    readonly closesAt: string;
    readonly source?: "onchain" | "api" | "config";
  };
  readonly settlement: SettlementSpecDto;
  readonly accrual: AccrualSpecDto;
  readonly limits?: PathLimitsDto;
  readonly fee?: PathFeeDto;
};
export const SchedulePathDto = Schema.Struct({
  kind: Schema.Literals(["instant", "standard"]),
  cadence: Schema.Literals([
    "continuous",
    "daily_cutoff",
    "periodic",
    "scheduled",
  ]),
  status: Schema.Literals(["open", "closed", "settling"]),
  businessDaysOnly: Schema.optionalKey(Schema.Boolean),
  cutoffTime: Schema.optionalKey(Schema.String),
  currentWindow: Schema.optionalKey(
    Schema.Struct({
      opensAt: Schema.String,
      closesAt: Schema.String,
      source: Schema.optionalKey(Schema.Literals(["onchain", "api", "config"])),
    })
  ),
  nextWindow: Schema.optionalKey(
    Schema.Struct({
      opensAt: Schema.String,
      closesAt: Schema.String,
      source: Schema.optionalKey(Schema.Literals(["onchain", "api", "config"])),
    })
  ),
  settlement: Schema.suspend(
    (): Schema.Codec<SettlementSpecDto> => SettlementSpecDto
  ),
  accrual: Schema.suspend((): Schema.Codec<AccrualSpecDto> => AccrualSpecDto),
  limits: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<PathLimitsDto> => PathLimitsDto)
  ),
  fee: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<PathFeeDto> => PathFeeDto)
  ),
}).annotate({ identifier: "SchedulePathDto" });
export type CreateActionDto = {
  readonly yieldId: string;
  readonly address: string;
  readonly arguments?: ActionArgumentsDto;
};
export const CreateActionDto = Schema.Struct({
  yieldId: Schema.String,
  address: Schema.String,
  arguments: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ActionArgumentsDto> => ActionArgumentsDto)
  ),
}).annotate({ identifier: "CreateActionDto" });
export type CreateManageActionDto = {
  readonly yieldId: string;
  readonly address: string;
  readonly arguments?: ActionArgumentsDto;
  readonly action:
    | "STAKE"
    | "UNSTAKE"
    | "WITHDRAW_REQUEST"
    | "INSTANT_WITHDRAW"
    | "CLAIM_REWARDS"
    | "AUTO_SWEEP_UNSTAKE_REWARDS"
    | "AUTO_SWEEP_WITHDRAW_REWARDS"
    | "RESTAKE_REWARDS"
    | "WITHDRAW"
    | "WITHDRAW_ALL"
    | "RESTAKE"
    | "CLAIM_UNSTAKED"
    | "REFUND_REQUEST"
    | "UNLOCK_LOCKED"
    | "STAKE_LOCKED"
    | "VOTE"
    | "REVOKE"
    | "VOTE_LOCKED"
    | "REVOTE"
    | "REBOND"
    | "MIGRATE"
    | "VERIFY_WITHDRAW_CREDENTIALS"
    | "DELEGATE"
    | "MERGE"
    | "CANCEL_PENDING"
    | "WRAP"
    | "UNWRAP";
  readonly passthrough: string;
};
export const CreateManageActionDto = Schema.Struct({
  yieldId: Schema.String,
  address: Schema.String,
  arguments: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ActionArgumentsDto> => ActionArgumentsDto)
  ),
  action: Schema.Literals([
    "STAKE",
    "UNSTAKE",
    "WITHDRAW_REQUEST",
    "INSTANT_WITHDRAW",
    "CLAIM_REWARDS",
    "AUTO_SWEEP_UNSTAKE_REWARDS",
    "AUTO_SWEEP_WITHDRAW_REWARDS",
    "RESTAKE_REWARDS",
    "WITHDRAW",
    "WITHDRAW_ALL",
    "RESTAKE",
    "CLAIM_UNSTAKED",
    "REFUND_REQUEST",
    "UNLOCK_LOCKED",
    "STAKE_LOCKED",
    "VOTE",
    "REVOKE",
    "VOTE_LOCKED",
    "REVOTE",
    "REBOND",
    "MIGRATE",
    "VERIFY_WITHDRAW_CREDENTIALS",
    "DELEGATE",
    "MERGE",
    "CANCEL_PENDING",
    "WRAP",
    "UNWRAP",
  ]),
  passthrough: Schema.String,
}).annotate({ identifier: "CreateManageActionDto" });
export type KycMetadataDto = {
  readonly kycMode:
    | "none"
    | "oauth_redirect"
    | "external_redirect"
    | "iframe"
    | "deeplink"
    | "native_sdk";
  readonly iframeAllowed: boolean;
  readonly authorizeUrl?: string;
  readonly notes?: string;
  readonly eligibility: KycEligibilityDto;
  readonly requiredForRoutes?: ReadonlyArray<YieldRoute>;
  readonly selfAttestation?: SelfAttestationDto;
  readonly mandatoryDisclosureUrl?: string;
};
export const KycMetadataDto = Schema.Struct({
  kycMode: Schema.Literals([
    "none",
    "oauth_redirect",
    "external_redirect",
    "iframe",
    "deeplink",
    "native_sdk",
  ]),
  iframeAllowed: Schema.Boolean,
  authorizeUrl: Schema.optionalKey(Schema.String),
  notes: Schema.optionalKey(Schema.String),
  eligibility: KycEligibilityDto,
  requiredForRoutes: Schema.optionalKey(Schema.Array(YieldRoute)),
  selfAttestation: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<SelfAttestationDto> => SelfAttestationDto)
  ),
  mandatoryDisclosureUrl: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "KycMetadataDto" });
export type CampaignRewardsResponseDto = {
  readonly items: ReadonlyArray<CampaignRewardsDto>;
};
export const CampaignRewardsResponseDto = Schema.Struct({
  items: Schema.Array(CampaignRewardsDto),
}).annotate({ identifier: "CampaignRewardsResponseDto" });
export type ConfirmedOutcomeDto = {
  readonly incoming: ConfirmedOutcomeIncomingDto;
  readonly outgoing: ConfirmedOutcomeOutgoingDto;
};
export const ConfirmedOutcomeDto = Schema.Struct({
  incoming: ConfirmedOutcomeIncomingDto,
  outgoing: ConfirmedOutcomeOutgoingDto,
}).annotate({ identifier: "ConfirmedOutcomeDto" });
export type SimulationGasDto = {
  readonly amount: string | null;
  readonly token: TokenDto;
  readonly gasLimit?: string;
  readonly transactions: ReadonlyArray<TransactionGasEstimateDto>;
};
export const SimulationGasDto = Schema.Struct({
  amount: Schema.Union([Schema.String, Schema.Null]),
  token: TokenDto,
  gasLimit: Schema.optionalKey(Schema.String),
  transactions: Schema.Array(TransactionGasEstimateDto),
}).annotate({ identifier: "SimulationGasDto" });
export type YieldFeeConfigurationDto = {
  readonly id: string;
  readonly default: boolean;
  readonly managementFeeBps?: number | null;
  readonly performanceFeeBps?: number | null;
  readonly depositFeeBps?: number | null;
  readonly allocatorVaultContractAddress?: string | null;
  readonly merklRewardsClaiming: boolean;
  readonly rewardRate: RewardRateDto;
  readonly statistics?: YieldStatisticsDto;
};
export const YieldFeeConfigurationDto = Schema.Struct({
  id: Schema.String,
  default: Schema.Boolean,
  managementFeeBps: Schema.optionalKey(
    Schema.Union([Schema.Finite, Schema.Null])
  ),
  performanceFeeBps: Schema.optionalKey(
    Schema.Union([Schema.Finite, Schema.Null])
  ),
  depositFeeBps: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.Null])),
  allocatorVaultContractAddress: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null])
  ),
  merklRewardsClaiming: Schema.Boolean,
  rewardRate: Schema.suspend((): Schema.Codec<RewardRateDto> => RewardRateDto),
  statistics: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldStatisticsDto> => YieldStatisticsDto)
  ),
}).annotate({ identifier: "YieldFeeConfigurationDto" });
export type ValidatorDto = {
  readonly address: string;
  readonly name?: string;
  readonly logoURI?: string;
  readonly website?: string;
  readonly rewardRate?: RewardRateDto;
  readonly provider?: ValidatorProviderDto;
  readonly commission?: number;
  readonly tvlUsd?: string;
  readonly tvl?: string;
  readonly tvlRaw?: string;
  readonly votingPower?: number;
  readonly preferred?: boolean;
  readonly minimumStake?: string;
  readonly remainingPossibleStake?: string;
  readonly remainingSlots?: number;
  readonly nominatorCount?: number;
  readonly status?: string;
  readonly providerId?: string;
  readonly subnet?: ValidatorSubnetDto;
};
export const ValidatorDto = Schema.Struct({
  address: Schema.String,
  name: Schema.optionalKey(Schema.String),
  logoURI: Schema.optionalKey(Schema.String),
  website: Schema.optionalKey(Schema.String),
  rewardRate: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<RewardRateDto> => RewardRateDto)
  ),
  provider: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ValidatorProviderDto> => ValidatorProviderDto
    )
  ),
  commission: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  tvlUsd: Schema.optionalKey(Schema.String),
  tvl: Schema.optionalKey(Schema.String),
  tvlRaw: Schema.optionalKey(Schema.String),
  votingPower: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  preferred: Schema.optionalKey(Schema.Boolean),
  minimumStake: Schema.optionalKey(Schema.String),
  remainingPossibleStake: Schema.optionalKey(Schema.String),
  remainingSlots: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  nominatorCount: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  status: Schema.optionalKey(Schema.String),
  providerId: Schema.optionalKey(Schema.String),
  subnet: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ValidatorSubnetDto> => ValidatorSubnetDto)
  ),
}).annotate({ identifier: "ValidatorDto" });
export type SideScheduleDto = {
  readonly paths: ReadonlyArray<SchedulePathDto>;
};
export const SideScheduleDto = Schema.Struct({
  paths: Schema.Array(SchedulePathDto),
}).annotate({ identifier: "SideScheduleDto" });
export type YieldRequirementsDto = {
  readonly kycRequired: boolean;
  readonly kyc?: KycMetadataDto;
};
export const YieldRequirementsDto = Schema.Struct({
  kycRequired: Schema.Boolean,
  kyc: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<KycMetadataDto> => KycMetadataDto)
  ),
}).annotate({ identifier: "YieldRequirementsDto" });
export type ActionDto = {
  readonly id: string;
  readonly intent: "enter" | "manage" | "exit";
  readonly type:
    | "STAKE"
    | "UNSTAKE"
    | "WITHDRAW_REQUEST"
    | "INSTANT_WITHDRAW"
    | "CLAIM_REWARDS"
    | "AUTO_SWEEP_UNSTAKE_REWARDS"
    | "AUTO_SWEEP_WITHDRAW_REWARDS"
    | "RESTAKE_REWARDS"
    | "WITHDRAW"
    | "WITHDRAW_ALL"
    | "RESTAKE"
    | "CLAIM_UNSTAKED"
    | "REFUND_REQUEST"
    | "UNLOCK_LOCKED"
    | "STAKE_LOCKED"
    | "VOTE"
    | "REVOKE"
    | "VOTE_LOCKED"
    | "REVOTE"
    | "REBOND"
    | "MIGRATE"
    | "VERIFY_WITHDRAW_CREDENTIALS"
    | "DELEGATE"
    | "MERGE"
    | "CANCEL_PENDING"
    | "WRAP"
    | "UNWRAP";
  readonly yieldId: string;
  readonly address: string;
  readonly amount: string | null;
  readonly amountRaw: string | null;
  readonly amountUsd: string | null;
  readonly isEncrypted?: boolean;
  readonly encryptedAmount?: string;
  readonly entryReserveEstimate?: string;
  readonly transactions: ReadonlyArray<TransactionDto>;
  readonly events?: ReadonlyArray<ActionEventDto>;
  readonly outcome?: ConfirmedOutcomeDto;
  readonly executionPattern: "synchronous" | "asynchronous" | "batch";
  readonly rawArguments: {
    readonly amount?: string;
    readonly amountRaw?: string;
    readonly amounts?: ReadonlyArray<string>;
    readonly shareAmount?: string;
    readonly shareAmountRaw?: string;
    readonly validatorAddress?: string;
    readonly validatorAddresses?: ReadonlyArray<string>;
    readonly providerId?: string;
    readonly duration?: number;
    readonly inputToken?: string;
    readonly inputTokenNetwork?:
      | "ethereum"
      | "ethereum-goerli"
      | "ethereum-holesky"
      | "ethereum-sepolia"
      | "ethereum-hoodi"
      | "arbitrum"
      | "base"
      | "base-sepolia"
      | "gnosis"
      | "optimism"
      | "polygon"
      | "polygon-amoy"
      | "starknet"
      | "zksync"
      | "linea"
      | "unichain"
      | "plume"
      | "monad-testnet"
      | "monad"
      | "robinhood"
      | "robinhood-testnet"
      | "arc-testnet"
      | "arc"
      | "avalanche-c"
      | "avalanche-c-atomic"
      | "avalanche-p"
      | "binance"
      | "celo"
      | "fantom"
      | "harmony"
      | "moonriver"
      | "okc"
      | "viction"
      | "core"
      | "sonic"
      | "plasma"
      | "katana"
      | "hyperevm"
      | "tempo"
      | "pharos"
      | "xlayer"
      | "agoric"
      | "akash"
      | "axelar"
      | "band-protocol"
      | "bitsong"
      | "canto"
      | "chihuahua"
      | "comdex"
      | "coreum"
      | "cosmos"
      | "crescent"
      | "cronos"
      | "cudos"
      | "desmos"
      | "dydx"
      | "evmos"
      | "fetch-ai"
      | "gravity-bridge"
      | "injective"
      | "irisnet"
      | "juno"
      | "kava"
      | "ki-network"
      | "mars-protocol"
      | "nym"
      | "okex-chain"
      | "onomy"
      | "osmosis"
      | "persistence"
      | "quicksilver"
      | "regen"
      | "secret"
      | "sentinel"
      | "sommelier"
      | "stafi"
      | "stargaze"
      | "stride"
      | "teritori"
      | "tgrade"
      | "umee"
      | "sei"
      | "mantra"
      | "celestia"
      | "saga"
      | "zetachain"
      | "dymension"
      | "humansai"
      | "neutron"
      | "polkadot"
      | "kusama"
      | "westend"
      | "bittensor"
      | "aptos"
      | "binancebeacon"
      | "cardano"
      | "near"
      | "solana"
      | "solana-devnet"
      | "stellar"
      | "stellar-testnet"
      | "sui"
      | "tezos"
      | "tron"
      | "ton"
      | "ton-testnet"
      | "hyperliquid";
    readonly outputToken?: string;
    readonly outputTokenNetwork?:
      | "ethereum"
      | "ethereum-goerli"
      | "ethereum-holesky"
      | "ethereum-sepolia"
      | "ethereum-hoodi"
      | "arbitrum"
      | "base"
      | "base-sepolia"
      | "gnosis"
      | "optimism"
      | "polygon"
      | "polygon-amoy"
      | "starknet"
      | "zksync"
      | "linea"
      | "unichain"
      | "plume"
      | "monad-testnet"
      | "monad"
      | "robinhood"
      | "robinhood-testnet"
      | "arc-testnet"
      | "arc"
      | "avalanche-c"
      | "avalanche-c-atomic"
      | "avalanche-p"
      | "binance"
      | "celo"
      | "fantom"
      | "harmony"
      | "moonriver"
      | "okc"
      | "viction"
      | "core"
      | "sonic"
      | "plasma"
      | "katana"
      | "hyperevm"
      | "tempo"
      | "pharos"
      | "xlayer"
      | "agoric"
      | "akash"
      | "axelar"
      | "band-protocol"
      | "bitsong"
      | "canto"
      | "chihuahua"
      | "comdex"
      | "coreum"
      | "cosmos"
      | "crescent"
      | "cronos"
      | "cudos"
      | "desmos"
      | "dydx"
      | "evmos"
      | "fetch-ai"
      | "gravity-bridge"
      | "injective"
      | "irisnet"
      | "juno"
      | "kava"
      | "ki-network"
      | "mars-protocol"
      | "nym"
      | "okex-chain"
      | "onomy"
      | "osmosis"
      | "persistence"
      | "quicksilver"
      | "regen"
      | "secret"
      | "sentinel"
      | "sommelier"
      | "stafi"
      | "stargaze"
      | "stride"
      | "teritori"
      | "tgrade"
      | "umee"
      | "sei"
      | "mantra"
      | "celestia"
      | "saga"
      | "zetachain"
      | "dymension"
      | "humansai"
      | "neutron"
      | "polkadot"
      | "kusama"
      | "westend"
      | "bittensor"
      | "aptos"
      | "binancebeacon"
      | "cardano"
      | "near"
      | "solana"
      | "solana-devnet"
      | "stellar"
      | "stellar-testnet"
      | "sui"
      | "tezos"
      | "tron"
      | "ton"
      | "ton-testnet"
      | "hyperliquid";
    readonly subnetId?: number;
    readonly tronResource?: "BANDWIDTH" | "ENERGY";
    readonly feeConfigurationId?: string;
    readonly cosmosPubKey?: string;
    readonly tezosPubKey?: string;
    readonly cAddressBech?: string;
    readonly pAddressBech?: string;
    readonly executionMode?: "individual" | "batched";
    readonly route?: YieldRoute;
    readonly ledgerWalletApiCompatible?: boolean;
    readonly useMaxAmount?: boolean;
    readonly useInstantExecution?: boolean;
    readonly useAutoClaim?: boolean;
    readonly skipPrechecks?: boolean;
    readonly slippageBps?: number;
    readonly useMaxAllowance?: boolean;
    readonly feePayerAddress?: string;
    readonly encryptedAmount?: string;
    readonly encryptedAmountProof?: string;
    readonly encryptedLegAmounts?: ReadonlyArray<string>;
    readonly encryptedLegProof?: string;
    readonly decryptedAmount?: string;
    readonly decryptionProof?: string;
    readonly receiverAddress?: string;
    readonly rangeMin?: string;
    readonly rangeMax?: string;
    readonly percentage?: number;
    readonly tokenId?: string;
  };
  readonly createdAt: string;
  readonly completedAt: string | null;
  readonly status:
    | "CANCELED"
    | "CREATED"
    | "WAITING_FOR_NEXT"
    | "PROCESSING"
    | "FAILED"
    | "SUCCESS"
    | "STALE";
};
export const ActionDto = Schema.Struct({
  id: Schema.String,
  intent: Schema.Literals(["enter", "manage", "exit"]),
  type: Schema.Literals([
    "STAKE",
    "UNSTAKE",
    "WITHDRAW_REQUEST",
    "INSTANT_WITHDRAW",
    "CLAIM_REWARDS",
    "AUTO_SWEEP_UNSTAKE_REWARDS",
    "AUTO_SWEEP_WITHDRAW_REWARDS",
    "RESTAKE_REWARDS",
    "WITHDRAW",
    "WITHDRAW_ALL",
    "RESTAKE",
    "CLAIM_UNSTAKED",
    "REFUND_REQUEST",
    "UNLOCK_LOCKED",
    "STAKE_LOCKED",
    "VOTE",
    "REVOKE",
    "VOTE_LOCKED",
    "REVOTE",
    "REBOND",
    "MIGRATE",
    "VERIFY_WITHDRAW_CREDENTIALS",
    "DELEGATE",
    "MERGE",
    "CANCEL_PENDING",
    "WRAP",
    "UNWRAP",
  ]),
  yieldId: Schema.String,
  address: Schema.String,
  amount: Schema.Union([Schema.String, Schema.Null]),
  amountRaw: Schema.Union([Schema.String, Schema.Null]),
  amountUsd: Schema.Union([Schema.String, Schema.Null]),
  isEncrypted: Schema.optionalKey(Schema.Boolean),
  encryptedAmount: Schema.optionalKey(Schema.String),
  entryReserveEstimate: Schema.optionalKey(Schema.String),
  transactions: Schema.Array(TransactionDto),
  events: Schema.optionalKey(Schema.Array(ActionEventDto)),
  outcome: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ConfirmedOutcomeDto> => ConfirmedOutcomeDto)
  ),
  executionPattern: Schema.Literals(["synchronous", "asynchronous", "batch"]),
  rawArguments: Schema.Struct({
    amount: Schema.optionalKey(Schema.String),
    amountRaw: Schema.optionalKey(Schema.String),
    amounts: Schema.optionalKey(Schema.Array(Schema.String)),
    shareAmount: Schema.optionalKey(Schema.String),
    shareAmountRaw: Schema.optionalKey(Schema.String),
    validatorAddress: Schema.optionalKey(Schema.String),
    validatorAddresses: Schema.optionalKey(Schema.Array(Schema.String)),
    providerId: Schema.optionalKey(Schema.String),
    duration: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
    inputToken: Schema.optionalKey(Schema.String),
    inputTokenNetwork: Schema.optionalKey(
      Schema.Literals([
        "ethereum",
        "ethereum-goerli",
        "ethereum-holesky",
        "ethereum-sepolia",
        "ethereum-hoodi",
        "arbitrum",
        "base",
        "base-sepolia",
        "gnosis",
        "optimism",
        "polygon",
        "polygon-amoy",
        "starknet",
        "zksync",
        "linea",
        "unichain",
        "plume",
        "monad-testnet",
        "monad",
        "robinhood",
        "robinhood-testnet",
        "arc-testnet",
        "arc",
        "avalanche-c",
        "avalanche-c-atomic",
        "avalanche-p",
        "binance",
        "celo",
        "fantom",
        "harmony",
        "moonriver",
        "okc",
        "viction",
        "core",
        "sonic",
        "plasma",
        "katana",
        "hyperevm",
        "tempo",
        "pharos",
        "xlayer",
        "agoric",
        "akash",
        "axelar",
        "band-protocol",
        "bitsong",
        "canto",
        "chihuahua",
        "comdex",
        "coreum",
        "cosmos",
        "crescent",
        "cronos",
        "cudos",
        "desmos",
        "dydx",
        "evmos",
        "fetch-ai",
        "gravity-bridge",
        "injective",
        "irisnet",
        "juno",
        "kava",
        "ki-network",
        "mars-protocol",
        "nym",
        "okex-chain",
        "onomy",
        "osmosis",
        "persistence",
        "quicksilver",
        "regen",
        "secret",
        "sentinel",
        "sommelier",
        "stafi",
        "stargaze",
        "stride",
        "teritori",
        "tgrade",
        "umee",
        "sei",
        "mantra",
        "celestia",
        "saga",
        "zetachain",
        "dymension",
        "humansai",
        "neutron",
        "polkadot",
        "kusama",
        "westend",
        "bittensor",
        "aptos",
        "binancebeacon",
        "cardano",
        "near",
        "solana",
        "solana-devnet",
        "stellar",
        "stellar-testnet",
        "sui",
        "tezos",
        "tron",
        "ton",
        "ton-testnet",
        "hyperliquid",
      ])
    ),
    outputToken: Schema.optionalKey(Schema.String),
    outputTokenNetwork: Schema.optionalKey(
      Schema.Literals([
        "ethereum",
        "ethereum-goerli",
        "ethereum-holesky",
        "ethereum-sepolia",
        "ethereum-hoodi",
        "arbitrum",
        "base",
        "base-sepolia",
        "gnosis",
        "optimism",
        "polygon",
        "polygon-amoy",
        "starknet",
        "zksync",
        "linea",
        "unichain",
        "plume",
        "monad-testnet",
        "monad",
        "robinhood",
        "robinhood-testnet",
        "arc-testnet",
        "arc",
        "avalanche-c",
        "avalanche-c-atomic",
        "avalanche-p",
        "binance",
        "celo",
        "fantom",
        "harmony",
        "moonriver",
        "okc",
        "viction",
        "core",
        "sonic",
        "plasma",
        "katana",
        "hyperevm",
        "tempo",
        "pharos",
        "xlayer",
        "agoric",
        "akash",
        "axelar",
        "band-protocol",
        "bitsong",
        "canto",
        "chihuahua",
        "comdex",
        "coreum",
        "cosmos",
        "crescent",
        "cronos",
        "cudos",
        "desmos",
        "dydx",
        "evmos",
        "fetch-ai",
        "gravity-bridge",
        "injective",
        "irisnet",
        "juno",
        "kava",
        "ki-network",
        "mars-protocol",
        "nym",
        "okex-chain",
        "onomy",
        "osmosis",
        "persistence",
        "quicksilver",
        "regen",
        "secret",
        "sentinel",
        "sommelier",
        "stafi",
        "stargaze",
        "stride",
        "teritori",
        "tgrade",
        "umee",
        "sei",
        "mantra",
        "celestia",
        "saga",
        "zetachain",
        "dymension",
        "humansai",
        "neutron",
        "polkadot",
        "kusama",
        "westend",
        "bittensor",
        "aptos",
        "binancebeacon",
        "cardano",
        "near",
        "solana",
        "solana-devnet",
        "stellar",
        "stellar-testnet",
        "sui",
        "tezos",
        "tron",
        "ton",
        "ton-testnet",
        "hyperliquid",
      ])
    ),
    subnetId: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
    tronResource: Schema.optionalKey(Schema.Literals(["BANDWIDTH", "ENERGY"])),
    feeConfigurationId: Schema.optionalKey(Schema.String),
    cosmosPubKey: Schema.optionalKey(Schema.String),
    tezosPubKey: Schema.optionalKey(Schema.String),
    cAddressBech: Schema.optionalKey(Schema.String),
    pAddressBech: Schema.optionalKey(Schema.String),
    executionMode: Schema.optionalKey(
      Schema.Literals(["individual", "batched"])
    ),
    route: Schema.optionalKey(
      Schema.suspend((): Schema.Codec<YieldRoute> => YieldRoute)
    ),
    ledgerWalletApiCompatible: Schema.optionalKey(Schema.Boolean),
    useMaxAmount: Schema.optionalKey(Schema.Boolean),
    useInstantExecution: Schema.optionalKey(Schema.Boolean),
    useAutoClaim: Schema.optionalKey(Schema.Boolean),
    skipPrechecks: Schema.optionalKey(Schema.Boolean),
    slippageBps: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
    useMaxAllowance: Schema.optionalKey(Schema.Boolean),
    feePayerAddress: Schema.optionalKey(Schema.String),
    encryptedAmount: Schema.optionalKey(Schema.String),
    encryptedAmountProof: Schema.optionalKey(Schema.String),
    encryptedLegAmounts: Schema.optionalKey(Schema.Array(Schema.String)),
    encryptedLegProof: Schema.optionalKey(Schema.String),
    decryptedAmount: Schema.optionalKey(Schema.String),
    decryptionProof: Schema.optionalKey(Schema.String),
    receiverAddress: Schema.optionalKey(Schema.String),
    rangeMin: Schema.optionalKey(Schema.String),
    rangeMax: Schema.optionalKey(Schema.String),
    percentage: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
        .check(
          Schema.isGreaterThanOrEqualTo(0).annotate({
            expected: "a value greater than or equal to 0",
          })
        )
        .check(
          Schema.isLessThanOrEqualTo(100).annotate({
            expected: "a value less than or equal to 100",
          })
        )
    ),
    tokenId: Schema.optionalKey(Schema.String),
  }),
  createdAt: Schema.String.annotate({ format: "date-time" }),
  completedAt: Schema.Union([Schema.String, Schema.Null]),
  status: Schema.Literals([
    "CANCELED",
    "CREATED",
    "WAITING_FOR_NEXT",
    "PROCESSING",
    "FAILED",
    "SUCCESS",
    "STALE",
  ]),
}).annotate({ identifier: "ActionDto" });
export type ActionSimulationDto = {
  readonly gas: SimulationGasDto;
  readonly entryReserveEstimate?: string;
  readonly outcome?: OutcomeDto;
};
export const ActionSimulationDto = Schema.Struct({
  gas: Schema.suspend((): Schema.Codec<SimulationGasDto> => SimulationGasDto),
  entryReserveEstimate: Schema.optionalKey(Schema.String),
  outcome: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<OutcomeDto> => OutcomeDto)
  ),
}).annotate({ identifier: "ActionSimulationDto" });
export type BalanceDto = {
  readonly address: string;
  readonly type: BalanceType;
  readonly amount: string;
  readonly amountRaw: string;
  readonly date?: string | null;
  readonly feeConfigurationId?: string;
  readonly pendingActions: ReadonlyArray<PendingActionDto>;
  readonly token: TokenDto;
  readonly validator?: {
    readonly address: string;
    readonly name?: string;
    readonly logoURI?: string;
    readonly website?: string;
    readonly rewardRate?: RewardRateDto;
    readonly provider?: ValidatorProviderDto;
    readonly commission?: number;
    readonly tvlUsd?: string;
    readonly tvl?: string;
    readonly tvlRaw?: string;
    readonly votingPower?: number;
    readonly preferred?: boolean;
    readonly minimumStake?: string;
    readonly remainingPossibleStake?: string;
    readonly remainingSlots?: number;
    readonly nominatorCount?: number;
    readonly status?: string;
    readonly providerId?: string;
    readonly subnet?: ValidatorSubnetDto;
  };
  readonly validators?: ReadonlyArray<ValidatorDto> | null;
  readonly amountUsd?: string | null;
  readonly isEarning: boolean;
  readonly priceRange?: { readonly min: string; readonly max: string } & {
    readonly [x: string]: Schema.Json;
  };
  readonly tokenId?: string;
  readonly shareAmount?: string;
  readonly shareAmountRaw?: string;
  readonly shareToken?: TokenDto;
  readonly isEncrypted?: boolean;
  readonly campaignId?: string;
};
export const BalanceDto = Schema.Struct({
  address: Schema.String,
  type: Schema.suspend((): Schema.Codec<BalanceType> => BalanceType),
  amount: Schema.String,
  amountRaw: Schema.String,
  date: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({ format: "date-time" })
  ),
  feeConfigurationId: Schema.optionalKey(Schema.String),
  pendingActions: Schema.Array(PendingActionDto),
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  validator: Schema.optionalKey(
    Schema.Struct({
      address: Schema.String,
      name: Schema.optionalKey(Schema.String),
      logoURI: Schema.optionalKey(Schema.String),
      website: Schema.optionalKey(Schema.String),
      rewardRate: Schema.optionalKey(
        Schema.suspend((): Schema.Codec<RewardRateDto> => RewardRateDto)
      ),
      provider: Schema.optionalKey(
        Schema.suspend(
          (): Schema.Codec<ValidatorProviderDto> => ValidatorProviderDto
        )
      ),
      commission: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      tvlUsd: Schema.optionalKey(Schema.String),
      tvl: Schema.optionalKey(Schema.String),
      tvlRaw: Schema.optionalKey(Schema.String),
      votingPower: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      preferred: Schema.optionalKey(Schema.Boolean),
      minimumStake: Schema.optionalKey(Schema.String),
      remainingPossibleStake: Schema.optionalKey(Schema.String),
      remainingSlots: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      nominatorCount: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      status: Schema.optionalKey(Schema.String),
      providerId: Schema.optionalKey(Schema.String),
      subnet: Schema.optionalKey(
        Schema.suspend(
          (): Schema.Codec<ValidatorSubnetDto> => ValidatorSubnetDto
        )
      ),
    })
  ),
  validators: Schema.optionalKey(
    Schema.Union([Schema.Array(ValidatorDto), Schema.Null])
  ),
  amountUsd: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
  isEarning: Schema.Boolean,
  priceRange: Schema.optionalKey(
    Schema.StructWithRest(
      Schema.Struct({ min: Schema.String, max: Schema.String }),
      [
        Schema.Record(
          Schema.String,
          Schema.Json.annotate({ expected: "JSON value" })
        ),
      ]
    )
  ),
  tokenId: Schema.optionalKey(Schema.String),
  shareAmount: Schema.optionalKey(Schema.String),
  shareAmountRaw: Schema.optionalKey(Schema.String),
  shareToken: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TokenDto> => TokenDto)
  ),
  isEncrypted: Schema.optionalKey(Schema.Boolean),
  campaignId: Schema.optionalKey(Schema.String.annotate({ format: "uuid" })),
}).annotate({ identifier: "BalanceDto" });
export type InvestmentScheduleDto = {
  readonly timezone: string;
  readonly subscription: SideScheduleDto;
  readonly redemption: SideScheduleDto;
  readonly notes?: string;
};
export const InvestmentScheduleDto = Schema.Struct({
  timezone: Schema.String,
  subscription: Schema.suspend(
    (): Schema.Codec<SideScheduleDto> => SideScheduleDto
  ),
  redemption: Schema.suspend(
    (): Schema.Codec<SideScheduleDto> => SideScheduleDto
  ),
  notes: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "InvestmentScheduleDto" });
export type YieldMechanicsDto = {
  readonly type: YieldType;
  readonly requiresValidatorSelection?: boolean;
  readonly rewardSchedule: RewardSchedule;
  readonly rewardClaiming: RewardClaiming;
  readonly gasFeeToken: TokenDto;
  readonly lockupPeriod?: TimePeriodDto;
  readonly cooldownPeriod?: TimePeriodDto;
  readonly warmupPeriod?: TimePeriodDto;
  readonly fee?: YieldFeeDto;
  readonly entryLimits?: YieldEntryLimitsDto;
  readonly requirements?: YieldRequirementsDto;
  readonly supportsLedgerWalletApi?: boolean;
  readonly extraTransactionFormatsSupported?: ReadonlyArray<"raw" | "default">;
  readonly arguments?: YieldMechanicsArgumentsDto;
  readonly possibleFeeTakingMechanisms?: PossibleFeeTakingMechanismsDto;
};
export const YieldMechanicsDto = Schema.Struct({
  type: Schema.suspend((): Schema.Codec<YieldType> => YieldType),
  requiresValidatorSelection: Schema.optionalKey(Schema.Boolean),
  rewardSchedule: Schema.suspend(
    (): Schema.Codec<RewardSchedule> => RewardSchedule
  ),
  rewardClaiming: Schema.suspend(
    (): Schema.Codec<RewardClaiming> => RewardClaiming
  ),
  gasFeeToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  lockupPeriod: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto)
  ),
  cooldownPeriod: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto)
  ),
  warmupPeriod: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto)
  ),
  fee: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldFeeDto> => YieldFeeDto)
  ),
  entryLimits: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldEntryLimitsDto> => YieldEntryLimitsDto)
  ),
  requirements: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldRequirementsDto> => YieldRequirementsDto
    )
  ),
  supportsLedgerWalletApi: Schema.optionalKey(Schema.Boolean),
  extraTransactionFormatsSupported: Schema.optionalKey(
    Schema.Array(Schema.Literals(["raw", "default"]))
  ),
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldMechanicsArgumentsDto> => YieldMechanicsArgumentsDto
    )
  ),
  possibleFeeTakingMechanisms: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<PossibleFeeTakingMechanismsDto> =>
        PossibleFeeTakingMechanismsDto
    )
  ),
}).annotate({ identifier: "YieldMechanicsDto" });
export type YieldBalancesDto = {
  readonly yieldId: string;
  readonly balances: ReadonlyArray<BalanceDto>;
  readonly outputTokenBalance?: {
    readonly address: string;
    readonly type: BalanceType;
    readonly amount: string;
    readonly amountRaw: string;
    readonly date?: string | null;
    readonly feeConfigurationId?: string;
    readonly pendingActions: ReadonlyArray<PendingActionDto>;
    readonly token: TokenDto;
    readonly validator?: {
      readonly address: string;
      readonly name?: string;
      readonly logoURI?: string;
      readonly website?: string;
      readonly rewardRate?: RewardRateDto;
      readonly provider?: ValidatorProviderDto;
      readonly commission?: number;
      readonly tvlUsd?: string;
      readonly tvl?: string;
      readonly tvlRaw?: string;
      readonly votingPower?: number;
      readonly preferred?: boolean;
      readonly minimumStake?: string;
      readonly remainingPossibleStake?: string;
      readonly remainingSlots?: number;
      readonly nominatorCount?: number;
      readonly status?: string;
      readonly providerId?: string;
      readonly subnet?: ValidatorSubnetDto;
    };
    readonly validators?: ReadonlyArray<ValidatorDto> | null;
    readonly amountUsd?: string | null;
    readonly isEarning: boolean;
    readonly priceRange?: { readonly min: string; readonly max: string } & {
      readonly [x: string]: Schema.Json;
    };
    readonly tokenId?: string;
    readonly shareAmount?: string;
    readonly shareAmountRaw?: string;
    readonly shareToken?: TokenDto;
    readonly isEncrypted?: boolean;
    readonly campaignId?: string;
  };
  readonly rewardRate?: {
    readonly total: number;
    readonly rateType: string;
    readonly components: ReadonlyArray<RewardDto>;
  };
};
export const YieldBalancesDto = Schema.Struct({
  yieldId: Schema.String,
  balances: Schema.Array(BalanceDto),
  outputTokenBalance: Schema.optionalKey(
    Schema.Struct({
      address: Schema.String,
      type: Schema.suspend((): Schema.Codec<BalanceType> => BalanceType),
      amount: Schema.String,
      amountRaw: Schema.String,
      date: Schema.optionalKey(
        Schema.Union([Schema.String, Schema.Null]).annotate({
          format: "date-time",
        })
      ),
      feeConfigurationId: Schema.optionalKey(Schema.String),
      pendingActions: Schema.Array(PendingActionDto),
      token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
      validator: Schema.optionalKey(
        Schema.Struct({
          address: Schema.String,
          name: Schema.optionalKey(Schema.String),
          logoURI: Schema.optionalKey(Schema.String),
          website: Schema.optionalKey(Schema.String),
          rewardRate: Schema.optionalKey(
            Schema.suspend((): Schema.Codec<RewardRateDto> => RewardRateDto)
          ),
          provider: Schema.optionalKey(
            Schema.suspend(
              (): Schema.Codec<ValidatorProviderDto> => ValidatorProviderDto
            )
          ),
          commission: Schema.optionalKey(
            Schema.Number.check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          tvlUsd: Schema.optionalKey(Schema.String),
          tvl: Schema.optionalKey(Schema.String),
          tvlRaw: Schema.optionalKey(Schema.String),
          votingPower: Schema.optionalKey(
            Schema.Number.check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          preferred: Schema.optionalKey(Schema.Boolean),
          minimumStake: Schema.optionalKey(Schema.String),
          remainingPossibleStake: Schema.optionalKey(Schema.String),
          remainingSlots: Schema.optionalKey(
            Schema.Number.check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          nominatorCount: Schema.optionalKey(
            Schema.Number.check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          status: Schema.optionalKey(Schema.String),
          providerId: Schema.optionalKey(Schema.String),
          subnet: Schema.optionalKey(
            Schema.suspend(
              (): Schema.Codec<ValidatorSubnetDto> => ValidatorSubnetDto
            )
          ),
        })
      ),
      validators: Schema.optionalKey(
        Schema.Union([Schema.Array(ValidatorDto), Schema.Null])
      ),
      amountUsd: Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])),
      isEarning: Schema.Boolean,
      priceRange: Schema.optionalKey(
        Schema.StructWithRest(
          Schema.Struct({ min: Schema.String, max: Schema.String }),
          [
            Schema.Record(
              Schema.String,
              Schema.Json.annotate({ expected: "JSON value" })
            ),
          ]
        )
      ),
      tokenId: Schema.optionalKey(Schema.String),
      shareAmount: Schema.optionalKey(Schema.String),
      shareAmountRaw: Schema.optionalKey(Schema.String),
      shareToken: Schema.optionalKey(
        Schema.suspend((): Schema.Codec<TokenDto> => TokenDto)
      ),
      isEncrypted: Schema.optionalKey(Schema.Boolean),
      campaignId: Schema.optionalKey(
        Schema.String.annotate({ format: "uuid" })
      ),
    })
  ),
  rewardRate: Schema.optionalKey(
    Schema.Struct({
      total: Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      ),
      rateType: Schema.String,
      components: Schema.Array(RewardDto),
    })
  ),
}).annotate({ identifier: "YieldBalancesDto" });
export type YieldDto = {
  readonly id: string;
  readonly network:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly chainId?: string;
  readonly inputTokens: ReadonlyArray<TokenDto>;
  readonly outputToken?: TokenDto;
  readonly token: TokenDto;
  readonly tokens: ReadonlyArray<TokenDto>;
  readonly rewardRate: RewardRateDto;
  readonly feeConfigurations?: ReadonlyArray<YieldFeeConfigurationDto>;
  readonly statistics?: YieldStatisticsDto;
  readonly risk?: YieldRiskSummaryDto;
  readonly status: YieldStatusDto;
  readonly metadata: YieldMetadataDto;
  readonly mechanics: YieldMechanicsDto;
  readonly providerId: string;
  readonly prime: boolean;
  readonly curator?: CuratorDto;
  readonly tags?: ReadonlyArray<string>;
  readonly state?: YieldStateDto;
  readonly investmentSchedule?: InvestmentScheduleDto;
  readonly executionContracts?: ExecutionContractsDto;
};
export const YieldDto = Schema.Struct({
  id: Schema.String,
  network: Schema.Literals([
    "ethereum",
    "ethereum-goerli",
    "ethereum-holesky",
    "ethereum-sepolia",
    "ethereum-hoodi",
    "arbitrum",
    "base",
    "base-sepolia",
    "gnosis",
    "optimism",
    "polygon",
    "polygon-amoy",
    "starknet",
    "zksync",
    "linea",
    "unichain",
    "plume",
    "monad-testnet",
    "monad",
    "robinhood",
    "robinhood-testnet",
    "arc-testnet",
    "arc",
    "avalanche-c",
    "avalanche-c-atomic",
    "avalanche-p",
    "binance",
    "celo",
    "fantom",
    "harmony",
    "moonriver",
    "okc",
    "viction",
    "core",
    "sonic",
    "plasma",
    "katana",
    "hyperevm",
    "tempo",
    "pharos",
    "xlayer",
    "agoric",
    "akash",
    "axelar",
    "band-protocol",
    "bitsong",
    "canto",
    "chihuahua",
    "comdex",
    "coreum",
    "cosmos",
    "crescent",
    "cronos",
    "cudos",
    "desmos",
    "dydx",
    "evmos",
    "fetch-ai",
    "gravity-bridge",
    "injective",
    "irisnet",
    "juno",
    "kava",
    "ki-network",
    "mars-protocol",
    "nym",
    "okex-chain",
    "onomy",
    "osmosis",
    "persistence",
    "quicksilver",
    "regen",
    "secret",
    "sentinel",
    "sommelier",
    "stafi",
    "stargaze",
    "stride",
    "teritori",
    "tgrade",
    "umee",
    "sei",
    "mantra",
    "celestia",
    "saga",
    "zetachain",
    "dymension",
    "humansai",
    "neutron",
    "polkadot",
    "kusama",
    "westend",
    "bittensor",
    "aptos",
    "binancebeacon",
    "cardano",
    "near",
    "solana",
    "solana-devnet",
    "stellar",
    "stellar-testnet",
    "sui",
    "tezos",
    "tron",
    "ton",
    "ton-testnet",
    "hyperliquid",
  ]),
  chainId: Schema.optionalKey(Schema.String),
  inputTokens: Schema.Array(TokenDto),
  outputToken: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TokenDto> => TokenDto)
  ),
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  tokens: Schema.Array(TokenDto),
  rewardRate: Schema.suspend((): Schema.Codec<RewardRateDto> => RewardRateDto),
  feeConfigurations: Schema.optionalKey(Schema.Array(YieldFeeConfigurationDto)),
  statistics: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldStatisticsDto> => YieldStatisticsDto)
  ),
  risk: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldRiskSummaryDto> => YieldRiskSummaryDto)
  ),
  status: Schema.suspend((): Schema.Codec<YieldStatusDto> => YieldStatusDto),
  metadata: Schema.suspend(
    (): Schema.Codec<YieldMetadataDto> => YieldMetadataDto
  ),
  mechanics: Schema.suspend(
    (): Schema.Codec<YieldMechanicsDto> => YieldMechanicsDto
  ),
  providerId: Schema.String,
  prime: Schema.Boolean,
  curator: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<CuratorDto> => CuratorDto)
  ),
  tags: Schema.optionalKey(Schema.Array(Schema.String)),
  state: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldStateDto> => YieldStateDto)
  ),
  investmentSchedule: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<InvestmentScheduleDto> => InvestmentScheduleDto
    )
  ),
  executionContracts: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ExecutionContractsDto> => ExecutionContractsDto
    )
  ),
}).annotate({ identifier: "YieldDto" });
export type BalancesResponseDto = {
  readonly items: ReadonlyArray<YieldBalancesDto>;
  readonly errors: ReadonlyArray<YieldErrorDto>;
};
export const BalancesResponseDto = Schema.Struct({
  items: Schema.Array(YieldBalancesDto),
  errors: Schema.Array(YieldErrorDto),
}).annotate({ identifier: "BalancesResponseDto" });
// schemas
export type YieldsControllerGetYieldsParams = {
  readonly offset?: number;
  readonly limit?: number;
  readonly network?:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly chainId?: string;
  readonly networks?: string;
  readonly yieldId?: string;
  readonly yieldIds?: ReadonlyArray<string>;
  readonly type?:
    | "staking"
    | "restaking"
    | "lending"
    | "vault"
    | "fixed_yield"
    | "real_world_asset"
    | "concentrated_liquidity_pool"
    | "liquidity_pool"
    | "liquid_staking";
  readonly types?: ReadonlyArray<
    | "staking"
    | "restaking"
    | "lending"
    | "vault"
    | "fixed_yield"
    | "real_world_asset"
    | "concentrated_liquidity_pool"
    | "liquidity_pool"
    | "liquid_staking"
  >;
  readonly hasCooldownPeriod?: boolean;
  readonly hasWarmupPeriod?: boolean;
  readonly token?: string;
  readonly inputToken?: string;
  readonly inputTokens?: ReadonlyArray<string>;
  readonly provider?: string;
  readonly providers?: ReadonlyArray<string>;
  readonly search?: string;
  readonly prime?: boolean;
  readonly testnet?: boolean;
  readonly sort?:
    | "statusEnterAsc"
    | "statusEnterDesc"
    | "statusExitAsc"
    | "statusExitDesc"
    | "rewardRateAsc"
    | "rewardRateDesc";
};
export const YieldsControllerGetYieldsParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(100).annotate({
          expected: "a value less than or equal to 100",
        })
      )
  ),
  network: Schema.optionalKey(
    Schema.Literals([
      "ethereum",
      "ethereum-goerli",
      "ethereum-holesky",
      "ethereum-sepolia",
      "ethereum-hoodi",
      "arbitrum",
      "base",
      "base-sepolia",
      "gnosis",
      "optimism",
      "polygon",
      "polygon-amoy",
      "starknet",
      "zksync",
      "linea",
      "unichain",
      "plume",
      "monad-testnet",
      "monad",
      "robinhood",
      "robinhood-testnet",
      "arc-testnet",
      "arc",
      "avalanche-c",
      "avalanche-c-atomic",
      "avalanche-p",
      "binance",
      "celo",
      "fantom",
      "harmony",
      "moonriver",
      "okc",
      "viction",
      "core",
      "sonic",
      "plasma",
      "katana",
      "hyperevm",
      "tempo",
      "pharos",
      "xlayer",
      "agoric",
      "akash",
      "axelar",
      "band-protocol",
      "bitsong",
      "canto",
      "chihuahua",
      "comdex",
      "coreum",
      "cosmos",
      "crescent",
      "cronos",
      "cudos",
      "desmos",
      "dydx",
      "evmos",
      "fetch-ai",
      "gravity-bridge",
      "injective",
      "irisnet",
      "juno",
      "kava",
      "ki-network",
      "mars-protocol",
      "nym",
      "okex-chain",
      "onomy",
      "osmosis",
      "persistence",
      "quicksilver",
      "regen",
      "secret",
      "sentinel",
      "sommelier",
      "stafi",
      "stargaze",
      "stride",
      "teritori",
      "tgrade",
      "umee",
      "sei",
      "mantra",
      "celestia",
      "saga",
      "zetachain",
      "dymension",
      "humansai",
      "neutron",
      "polkadot",
      "kusama",
      "westend",
      "bittensor",
      "aptos",
      "binancebeacon",
      "cardano",
      "near",
      "solana",
      "solana-devnet",
      "stellar",
      "stellar-testnet",
      "sui",
      "tezos",
      "tron",
      "ton",
      "ton-testnet",
      "hyperliquid",
    ])
  ),
  chainId: Schema.optionalKey(Schema.String),
  networks: Schema.optionalKey(Schema.String),
  yieldId: Schema.optionalKey(
    Schema.String.check(
      Schema.isMaxCodePoints(200).annotate({
        expected: "a string with at most 200 code points",
      })
    )
  ),
  yieldIds: Schema.optionalKey(
    Schema.Array(Schema.String).check(
      Schema.isMaxLength(100).annotate({
        expected: "a value with a length of at most 100",
      })
    )
  ),
  type: Schema.optionalKey(
    Schema.Literals([
      "staking",
      "restaking",
      "lending",
      "vault",
      "fixed_yield",
      "real_world_asset",
      "concentrated_liquidity_pool",
      "liquidity_pool",
      "liquid_staking",
    ])
  ),
  types: Schema.optionalKey(
    Schema.Array(
      Schema.Literals([
        "staking",
        "restaking",
        "lending",
        "vault",
        "fixed_yield",
        "real_world_asset",
        "concentrated_liquidity_pool",
        "liquidity_pool",
        "liquid_staking",
      ])
    )
  ),
  hasCooldownPeriod: Schema.optionalKey(Schema.Boolean),
  hasWarmupPeriod: Schema.optionalKey(Schema.Boolean),
  token: Schema.optionalKey(Schema.String),
  inputToken: Schema.optionalKey(Schema.String),
  inputTokens: Schema.optionalKey(Schema.Array(Schema.String)),
  provider: Schema.optionalKey(Schema.String),
  providers: Schema.optionalKey(Schema.Array(Schema.String)),
  search: Schema.optionalKey(Schema.String),
  prime: Schema.optionalKey(Schema.Boolean),
  testnet: Schema.optionalKey(Schema.Boolean),
  sort: Schema.optionalKey(
    Schema.Literals([
      "statusEnterAsc",
      "statusEnterDesc",
      "statusExitAsc",
      "statusExitDesc",
      "rewardRateAsc",
      "rewardRateDesc",
    ])
  ),
});
export type YieldsControllerGetYields200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const YieldsControllerGetYields200 = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  items: Schema.optionalKey(Schema.Never),
});
export type YieldsControllerGetYields400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYields400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYields401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYields401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYields429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetYields429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYields500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYields500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetAggregateBalancesRequestJson =
  BalancesRequestDto;
export const YieldsControllerGetAggregateBalancesRequestJson =
  BalancesRequestDto;
export type YieldsControllerGetAggregateBalances200 = BalancesResponseDto;
export const YieldsControllerGetAggregateBalances200 = BalancesResponseDto;
export type YieldsControllerGetAggregateBalances400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetAggregateBalances400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetAggregateBalances401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetAggregateBalances401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetAggregateBalances429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetAggregateBalances429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetAggregateBalances500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetAggregateBalances500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYield200 = YieldDto;
export const YieldsControllerGetYield200 = YieldDto;
export type YieldsControllerGetYield400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYield400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYield401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetYield429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYield500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldBalancesRequestJson =
  YieldBalancesRequestDto;
export const YieldsControllerGetYieldBalancesRequestJson =
  YieldBalancesRequestDto;
export type YieldsControllerGetYieldBalances200 = YieldBalancesDto;
export const YieldsControllerGetYieldBalances200 = YieldBalancesDto;
export type YieldsControllerGetYieldBalances400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldBalances400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldBalances401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldBalances401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldBalances429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetYieldBalances429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldBalances500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldBalances500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardsSummaryParams = {
  readonly address: string;
  readonly feeConfigurationId?: string;
};
export const YieldsControllerGetYieldRewardsSummaryParams = Schema.Struct({
  address: Schema.String,
  feeConfigurationId: Schema.optionalKey(Schema.String),
});
export type YieldsControllerGetYieldRewardsSummary200 =
  YieldRewardsSummaryResponseDto;
export const YieldsControllerGetYieldRewardsSummary200 =
  YieldRewardsSummaryResponseDto;
export type YieldsControllerGetYieldRewardsSummary401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldRewardsSummary401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardsSummary429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetYieldRewardsSummary429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardsSummary500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldRewardsSummary500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardRateHistoryParams = {
  readonly offset?: number;
  readonly from?: string;
  readonly to?: string;
  readonly period?: "1d" | "7d" | "30d" | "90d" | "1y" | "all";
  readonly interval?: "day" | "week" | "month";
  readonly limit?: number;
};
export const YieldsControllerGetYieldRewardRateHistoryParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  from: Schema.optionalKey(Schema.String),
  to: Schema.optionalKey(Schema.String),
  period: Schema.optionalKey(
    Schema.Literals(["1d", "7d", "30d", "90d", "1y", "all"])
  ),
  interval: Schema.optionalKey(Schema.Literals(["day", "week", "month"])),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 100 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(365).annotate({
          expected: "a value less than or equal to 365",
        })
      )
  ),
});
export type YieldsControllerGetYieldRewardRateHistory200 =
  RewardRateHistoryResponseDto;
export const YieldsControllerGetYieldRewardRateHistory200 =
  RewardRateHistoryResponseDto;
export type YieldsControllerGetYieldRewardRateHistory400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldRewardRateHistory400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardRateHistory401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldRewardRateHistory401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardRateHistory429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetYieldRewardRateHistory429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardRateHistory500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldRewardRateHistory500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldTvlHistoryParams = {
  readonly offset?: number;
  readonly from?: string;
  readonly to?: string;
  readonly period?: "1d" | "7d" | "30d" | "90d" | "1y" | "all";
  readonly interval?: "day" | "week" | "month";
  readonly limit?: number;
  readonly feeConfigurationId?: string;
};
export const YieldsControllerGetYieldTvlHistoryParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  from: Schema.optionalKey(Schema.String),
  to: Schema.optionalKey(Schema.String),
  period: Schema.optionalKey(
    Schema.Literals(["1d", "7d", "30d", "90d", "1y", "all"])
  ),
  interval: Schema.optionalKey(Schema.Literals(["day", "week", "month"])),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 100 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(365).annotate({
          expected: "a value less than or equal to 365",
        })
      )
  ),
  feeConfigurationId: Schema.optionalKey(Schema.String),
});
export type YieldsControllerGetYieldTvlHistory200 = TvlHistoryResponseDto;
export const YieldsControllerGetYieldTvlHistory200 = TvlHistoryResponseDto;
export type YieldsControllerGetYieldTvlHistory400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldTvlHistory400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldTvlHistory401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldTvlHistory401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldTvlHistory429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetYieldTvlHistory429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldTvlHistory500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldTvlHistory500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldValidatorsParams = {
  readonly offset?: number;
  readonly limit?: number;
  readonly name?: string;
  readonly address?: string;
  readonly addresses?: ReadonlyArray<string>;
  readonly provider?: string;
  readonly status?: string;
  readonly preferred?: boolean;
};
export const YieldsControllerGetYieldValidatorsParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(100).annotate({
          expected: "a value less than or equal to 100",
        })
      )
  ),
  name: Schema.optionalKey(Schema.String),
  address: Schema.optionalKey(Schema.String),
  addresses: Schema.optionalKey(Schema.Array(Schema.String)),
  provider: Schema.optionalKey(Schema.String),
  status: Schema.optionalKey(Schema.String),
  preferred: Schema.optionalKey(Schema.Boolean),
});
export type YieldsControllerGetYieldValidators200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const YieldsControllerGetYieldValidators200 = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  items: Schema.optionalKey(Schema.Never),
});
export type YieldsControllerGetYieldValidators400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldValidators400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldValidators401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldValidators401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldValidators429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const YieldsControllerGetYieldValidators429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldValidators500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldValidators500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetProjectCampaignsParams = {
  readonly offset?: number;
  readonly limit?: number;
  readonly status?: "active" | "paused";
};
export const CampaignsControllerGetProjectCampaignsParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(100).annotate({
          expected: "a value less than or equal to 100",
        })
      )
  ),
  status: Schema.optionalKey(
    Schema.Literals(["active", "paused"]).annotate({ default: "active" })
  ),
});
export type CampaignsControllerGetProjectCampaigns200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const CampaignsControllerGetProjectCampaigns200 = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  items: Schema.optionalKey(Schema.Never),
});
export type CampaignsControllerGetProjectCampaigns400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetProjectCampaigns400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetProjectCampaigns401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetProjectCampaigns401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetProjectCampaigns429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const CampaignsControllerGetProjectCampaigns429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetProjectCampaigns500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetProjectCampaigns500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignRewardsParams = {
  readonly address: string;
  readonly yieldId?: string;
};
export const CampaignsControllerGetCampaignRewardsParams = Schema.Struct({
  address: Schema.String,
  yieldId: Schema.optionalKey(Schema.String),
});
export type CampaignsControllerGetCampaignRewards200 =
  CampaignRewardsResponseDto;
export const CampaignsControllerGetCampaignRewards200 =
  CampaignRewardsResponseDto;
export type CampaignsControllerGetCampaignRewards400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetCampaignRewards400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignRewards401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetCampaignRewards401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignRewards429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const CampaignsControllerGetCampaignRewards429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignRewards500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetCampaignRewards500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignPayoutsParams = {
  readonly offset?: number;
  readonly limit?: number;
  readonly address: string;
};
export const CampaignsControllerGetCampaignPayoutsParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(100).annotate({
          expected: "a value less than or equal to 100",
        })
      )
  ),
  address: Schema.String,
});
export type CampaignsControllerGetCampaignPayouts200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const CampaignsControllerGetCampaignPayouts200 = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  items: Schema.optionalKey(Schema.Never),
});
export type CampaignsControllerGetCampaignPayouts400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetCampaignPayouts400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignPayouts401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetCampaignPayouts401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignPayouts429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const CampaignsControllerGetCampaignPayouts429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignPayouts500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetCampaignPayouts500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerGetActionsParams = {
  readonly offset?: number;
  readonly limit?: number;
  readonly address: string;
  readonly status?:
    | "CANCELED"
    | "CREATED"
    | "WAITING_FOR_NEXT"
    | "PROCESSING"
    | "FAILED"
    | "SUCCESS"
    | "STALE";
  readonly statuses?: ReadonlyArray<
    | "CANCELED"
    | "CREATED"
    | "WAITING_FOR_NEXT"
    | "PROCESSING"
    | "FAILED"
    | "SUCCESS"
    | "STALE"
  >;
  readonly intent?: "enter" | "exit" | "manage";
  readonly type?:
    | "STAKE"
    | "UNSTAKE"
    | "WITHDRAW_REQUEST"
    | "INSTANT_WITHDRAW"
    | "CLAIM_REWARDS"
    | "AUTO_SWEEP_UNSTAKE_REWARDS"
    | "AUTO_SWEEP_WITHDRAW_REWARDS"
    | "RESTAKE_REWARDS"
    | "WITHDRAW"
    | "WITHDRAW_ALL"
    | "RESTAKE"
    | "CLAIM_UNSTAKED"
    | "REFUND_REQUEST"
    | "UNLOCK_LOCKED"
    | "STAKE_LOCKED"
    | "VOTE"
    | "REVOKE"
    | "VOTE_LOCKED"
    | "REVOTE"
    | "REBOND"
    | "MIGRATE"
    | "VERIFY_WITHDRAW_CREDENTIALS"
    | "DELEGATE"
    | "MERGE"
    | "CANCEL_PENDING"
    | "WRAP"
    | "UNWRAP";
  readonly yieldId?: string;
  readonly yieldTypes?: ReadonlyArray<
    | "staking"
    | "restaking"
    | "lending"
    | "vault"
    | "fixed_yield"
    | "real_world_asset"
    | "concentrated_liquidity_pool"
    | "liquidity_pool"
    | "liquid_staking"
  >;
  readonly network?:
    | "ethereum"
    | "ethereum-goerli"
    | "ethereum-holesky"
    | "ethereum-sepolia"
    | "ethereum-hoodi"
    | "arbitrum"
    | "base"
    | "base-sepolia"
    | "gnosis"
    | "optimism"
    | "polygon"
    | "polygon-amoy"
    | "starknet"
    | "zksync"
    | "linea"
    | "unichain"
    | "plume"
    | "monad-testnet"
    | "monad"
    | "robinhood"
    | "robinhood-testnet"
    | "arc-testnet"
    | "arc"
    | "avalanche-c"
    | "avalanche-c-atomic"
    | "avalanche-p"
    | "binance"
    | "celo"
    | "fantom"
    | "harmony"
    | "moonriver"
    | "okc"
    | "viction"
    | "core"
    | "sonic"
    | "plasma"
    | "katana"
    | "hyperevm"
    | "tempo"
    | "pharos"
    | "xlayer"
    | "agoric"
    | "akash"
    | "axelar"
    | "band-protocol"
    | "bitsong"
    | "canto"
    | "chihuahua"
    | "comdex"
    | "coreum"
    | "cosmos"
    | "crescent"
    | "cronos"
    | "cudos"
    | "desmos"
    | "dydx"
    | "evmos"
    | "fetch-ai"
    | "gravity-bridge"
    | "injective"
    | "irisnet"
    | "juno"
    | "kava"
    | "ki-network"
    | "mars-protocol"
    | "nym"
    | "okex-chain"
    | "onomy"
    | "osmosis"
    | "persistence"
    | "quicksilver"
    | "regen"
    | "secret"
    | "sentinel"
    | "sommelier"
    | "stafi"
    | "stargaze"
    | "stride"
    | "teritori"
    | "tgrade"
    | "umee"
    | "sei"
    | "mantra"
    | "celestia"
    | "saga"
    | "zetachain"
    | "dymension"
    | "humansai"
    | "neutron"
    | "polkadot"
    | "kusama"
    | "westend"
    | "bittensor"
    | "aptos"
    | "binancebeacon"
    | "cardano"
    | "near"
    | "solana"
    | "solana-devnet"
    | "stellar"
    | "stellar-testnet"
    | "sui"
    | "tezos"
    | "tron"
    | "ton"
    | "ton-testnet"
    | "hyperliquid";
  readonly pendingExternal?: boolean;
};
export const ActionsControllerGetActionsParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(100).annotate({
          expected: "a value less than or equal to 100",
        })
      )
  ),
  address: Schema.String,
  status: Schema.optionalKey(
    Schema.Literals([
      "CANCELED",
      "CREATED",
      "WAITING_FOR_NEXT",
      "PROCESSING",
      "FAILED",
      "SUCCESS",
      "STALE",
    ])
  ),
  statuses: Schema.optionalKey(
    Schema.Array(
      Schema.Literals([
        "CANCELED",
        "CREATED",
        "WAITING_FOR_NEXT",
        "PROCESSING",
        "FAILED",
        "SUCCESS",
        "STALE",
      ])
    )
  ),
  intent: Schema.optionalKey(Schema.Literals(["enter", "exit", "manage"])),
  type: Schema.optionalKey(
    Schema.Literals([
      "STAKE",
      "UNSTAKE",
      "WITHDRAW_REQUEST",
      "INSTANT_WITHDRAW",
      "CLAIM_REWARDS",
      "AUTO_SWEEP_UNSTAKE_REWARDS",
      "AUTO_SWEEP_WITHDRAW_REWARDS",
      "RESTAKE_REWARDS",
      "WITHDRAW",
      "WITHDRAW_ALL",
      "RESTAKE",
      "CLAIM_UNSTAKED",
      "REFUND_REQUEST",
      "UNLOCK_LOCKED",
      "STAKE_LOCKED",
      "VOTE",
      "REVOKE",
      "VOTE_LOCKED",
      "REVOTE",
      "REBOND",
      "MIGRATE",
      "VERIFY_WITHDRAW_CREDENTIALS",
      "DELEGATE",
      "MERGE",
      "CANCEL_PENDING",
      "WRAP",
      "UNWRAP",
    ])
  ),
  yieldId: Schema.optionalKey(Schema.String),
  yieldTypes: Schema.optionalKey(
    Schema.Array(
      Schema.Literals([
        "staking",
        "restaking",
        "lending",
        "vault",
        "fixed_yield",
        "real_world_asset",
        "concentrated_liquidity_pool",
        "liquidity_pool",
        "liquid_staking",
      ])
    )
  ),
  network: Schema.optionalKey(
    Schema.Literals([
      "ethereum",
      "ethereum-goerli",
      "ethereum-holesky",
      "ethereum-sepolia",
      "ethereum-hoodi",
      "arbitrum",
      "base",
      "base-sepolia",
      "gnosis",
      "optimism",
      "polygon",
      "polygon-amoy",
      "starknet",
      "zksync",
      "linea",
      "unichain",
      "plume",
      "monad-testnet",
      "monad",
      "robinhood",
      "robinhood-testnet",
      "arc-testnet",
      "arc",
      "avalanche-c",
      "avalanche-c-atomic",
      "avalanche-p",
      "binance",
      "celo",
      "fantom",
      "harmony",
      "moonriver",
      "okc",
      "viction",
      "core",
      "sonic",
      "plasma",
      "katana",
      "hyperevm",
      "tempo",
      "pharos",
      "xlayer",
      "agoric",
      "akash",
      "axelar",
      "band-protocol",
      "bitsong",
      "canto",
      "chihuahua",
      "comdex",
      "coreum",
      "cosmos",
      "crescent",
      "cronos",
      "cudos",
      "desmos",
      "dydx",
      "evmos",
      "fetch-ai",
      "gravity-bridge",
      "injective",
      "irisnet",
      "juno",
      "kava",
      "ki-network",
      "mars-protocol",
      "nym",
      "okex-chain",
      "onomy",
      "osmosis",
      "persistence",
      "quicksilver",
      "regen",
      "secret",
      "sentinel",
      "sommelier",
      "stafi",
      "stargaze",
      "stride",
      "teritori",
      "tgrade",
      "umee",
      "sei",
      "mantra",
      "celestia",
      "saga",
      "zetachain",
      "dymension",
      "humansai",
      "neutron",
      "polkadot",
      "kusama",
      "westend",
      "bittensor",
      "aptos",
      "binancebeacon",
      "cardano",
      "near",
      "solana",
      "solana-devnet",
      "stellar",
      "stellar-testnet",
      "sui",
      "tezos",
      "tron",
      "ton",
      "ton-testnet",
      "hyperliquid",
    ])
  ),
  pendingExternal: Schema.optionalKey(Schema.Boolean),
});
export type ActionsControllerGetActions200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const ActionsControllerGetActions200 = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  items: Schema.optionalKey(Schema.Never),
});
export type ActionsControllerGetActions400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly details?: {
    readonly reason?: string;
    readonly arguments?: string;
    readonly retryAfter?: number;
    readonly error?: string;
  };
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ActionsControllerGetActions400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(Schema.String),
      arguments: Schema.optionalKey(Schema.String),
      retryAfter: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      error: Schema.optionalKey(Schema.String),
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ActionsControllerGetActions401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerGetActions401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerGetActions429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ActionsControllerGetActions429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerGetActions500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerGetActions500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerGetAction200 = ActionDto;
export const ActionsControllerGetAction200 = ActionDto;
export type ActionsControllerGetAction400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly details?: {
    readonly reason?: string;
    readonly arguments?: string;
    readonly retryAfter?: number;
    readonly error?: string;
  };
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ActionsControllerGetAction400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(Schema.String),
      arguments: Schema.optionalKey(Schema.String),
      retryAfter: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      error: Schema.optionalKey(Schema.String),
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ActionsControllerGetAction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerGetAction401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerGetAction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ActionsControllerGetAction429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerGetAction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerGetAction500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerEnterYieldRequestJson = CreateActionDto;
export const ActionsControllerEnterYieldRequestJson = CreateActionDto;
export type ActionsControllerEnterYield201 = ActionDto;
export const ActionsControllerEnterYield201 = ActionDto;
export type ActionsControllerEnterYield400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly details?: {
    readonly reason?: string;
    readonly arguments?: string;
    readonly retryAfter?: number;
    readonly error?: string;
  };
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ActionsControllerEnterYield400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(Schema.String),
      arguments: Schema.optionalKey(Schema.String),
      retryAfter: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      error: Schema.optionalKey(Schema.String),
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ActionsControllerEnterYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerEnterYield401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerEnterYield403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerEnterYield403 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerEnterYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ActionsControllerEnterYield429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerEnterYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerEnterYield500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerExitYieldRequestJson = CreateActionDto;
export const ActionsControllerExitYieldRequestJson = CreateActionDto;
export type ActionsControllerExitYield201 = ActionDto;
export const ActionsControllerExitYield201 = ActionDto;
export type ActionsControllerExitYield400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly details?: {
    readonly reason?: string;
    readonly arguments?: string;
    readonly retryAfter?: number;
    readonly error?: string;
  };
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ActionsControllerExitYield400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(Schema.String),
      arguments: Schema.optionalKey(Schema.String),
      retryAfter: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      error: Schema.optionalKey(Schema.String),
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ActionsControllerExitYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerExitYield401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerExitYield403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerExitYield403 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerExitYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ActionsControllerExitYield429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerExitYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerExitYield500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateEnterRequestJson = CreateActionDto;
export const ActionsControllerSimulateEnterRequestJson = CreateActionDto;
export type ActionsControllerSimulateEnter200 = ActionSimulationDto;
export const ActionsControllerSimulateEnter200 = ActionSimulationDto;
export type ActionsControllerSimulateEnter400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly details?: {
    readonly reason?: string;
    readonly arguments?: string;
    readonly retryAfter?: number;
    readonly error?: string;
  };
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ActionsControllerSimulateEnter400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(Schema.String),
      arguments: Schema.optionalKey(Schema.String),
      retryAfter: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      error: Schema.optionalKey(Schema.String),
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ActionsControllerSimulateEnter401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateEnter401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateEnter403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateEnter403 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateEnter429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ActionsControllerSimulateEnter429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateEnter500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateEnter500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateExitRequestJson = CreateActionDto;
export const ActionsControllerSimulateExitRequestJson = CreateActionDto;
export type ActionsControllerSimulateExit200 = ActionSimulationDto;
export const ActionsControllerSimulateExit200 = ActionSimulationDto;
export type ActionsControllerSimulateExit400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly details?: {
    readonly reason?: string;
    readonly arguments?: string;
    readonly retryAfter?: number;
    readonly error?: string;
  };
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ActionsControllerSimulateExit400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(Schema.String),
      arguments: Schema.optionalKey(Schema.String),
      retryAfter: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      error: Schema.optionalKey(Schema.String),
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ActionsControllerSimulateExit401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateExit401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateExit403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateExit403 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateExit429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ActionsControllerSimulateExit429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerSimulateExit500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateExit500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerManageYieldRequestJson = CreateManageActionDto;
export const ActionsControllerManageYieldRequestJson = CreateManageActionDto;
export type ActionsControllerManageYield201 = ActionDto;
export const ActionsControllerManageYield201 = ActionDto;
export type ActionsControllerManageYield400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly details?: {
    readonly reason?: string;
    readonly arguments?: string;
    readonly retryAfter?: number;
    readonly error?: string;
  };
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ActionsControllerManageYield400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(Schema.String),
      arguments: Schema.optionalKey(Schema.String),
      retryAfter: Schema.optionalKey(
        Schema.Number.check(
          Schema.isFinite().annotate({ expected: "a finite number" })
        )
      ),
      error: Schema.optionalKey(Schema.String),
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ActionsControllerManageYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerManageYield401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerManageYield403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerManageYield403 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerManageYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ActionsControllerManageYield429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ActionsControllerManageYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerManageYield500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerReportExternalTransactionRequestJson =
  ReportExternalTransactionDto;
export const TransactionsControllerReportExternalTransactionRequestJson =
  ReportExternalTransactionDto;
export type TransactionsControllerReportExternalTransaction200 = TransactionDto;
export const TransactionsControllerReportExternalTransaction200 =
  TransactionDto;
export type TransactionsControllerReportExternalTransaction400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerReportExternalTransaction400 = Schema.Struct(
  {
    message: Schema.optionalKey(Schema.String),
    error: Schema.optionalKey(Schema.String),
    statusCode: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
  }
);
export type TransactionsControllerReportExternalTransaction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerReportExternalTransaction401 = Schema.Struct(
  {
    message: Schema.optionalKey(Schema.String),
    error: Schema.optionalKey(Schema.String),
    statusCode: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
  }
);
export type TransactionsControllerReportExternalTransaction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const TransactionsControllerReportExternalTransaction429 = Schema.Struct(
  {
    message: Schema.optionalKey(Schema.String),
    error: Schema.optionalKey(Schema.String),
    statusCode: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
    retryAfter: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
  }
);
export type TransactionsControllerReportExternalTransaction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerReportExternalTransaction500 = Schema.Struct(
  {
    message: Schema.optionalKey(Schema.String),
    error: Schema.optionalKey(Schema.String),
    statusCode: Schema.optionalKey(
      Schema.Number.check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
  }
);
export type TransactionsControllerSubmitTransactionHashRequestJson =
  SubmitHashDto;
export const TransactionsControllerSubmitTransactionHashRequestJson =
  SubmitHashDto;
export type TransactionsControllerSubmitTransactionHash200 = TransactionDto;
export const TransactionsControllerSubmitTransactionHash200 = TransactionDto;
export type TransactionsControllerSubmitTransactionHash401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerSubmitTransactionHash401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerSubmitTransactionHash429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const TransactionsControllerSubmitTransactionHash429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerSubmitTransactionHash500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerSubmitTransactionHash500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerSubmitTransactionRequestJson =
  SubmitTransactionDto;
export const TransactionsControllerSubmitTransactionRequestJson =
  SubmitTransactionDto;
export type TransactionsControllerSubmitTransaction201 = TransactionDto;
export const TransactionsControllerSubmitTransaction201 = TransactionDto;
export type TransactionsControllerSubmitTransaction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerSubmitTransaction401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerSubmitTransaction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const TransactionsControllerSubmitTransaction429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerSubmitTransaction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerSubmitTransaction500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerGetTransaction200 = TransactionDto;
export const TransactionsControllerGetTransaction200 = TransactionDto;
export type TransactionsControllerGetTransaction400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerGetTransaction400 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerGetTransaction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerGetTransaction401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerGetTransaction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const TransactionsControllerGetTransaction429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type TransactionsControllerGetTransaction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const TransactionsControllerGetTransaction500 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type KycControllerGetStatusParams = { readonly address: string };
export const KycControllerGetStatusParams = Schema.Struct({
  address: Schema.String,
});
export type KycControllerGetStatus200 = KycStatusResponseDto;
export const KycControllerGetStatus200 = KycStatusResponseDto;
export type KycControllerGetStatus401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const KycControllerGetStatus401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type KycControllerGetStatus429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const KycControllerGetStatus429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type NetworksControllerGetNetworks200 = ReadonlyArray<NetworkDto>;
export const NetworksControllerGetNetworks200 = Schema.Array(NetworkDto);
export type NetworksControllerGetNetworks401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const NetworksControllerGetNetworks401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type NetworksControllerGetNetworks429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const NetworksControllerGetNetworks429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type NetworksControllerGetNetworks500 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
};
export const NetworksControllerGetNetworks500 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
});
export type ProvidersControllerGetProvidersParams = {
  readonly offset?: number;
  readonly limit?: number;
};
export const ProvidersControllerGetProvidersParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20 })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(1).annotate({
          expected: "a value greater than or equal to 1",
        })
      )
      .check(
        Schema.isLessThanOrEqualTo(100).annotate({
          expected: "a value less than or equal to 100",
        })
      )
  ),
});
export type ProvidersControllerGetProviders200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const ProvidersControllerGetProviders200 = Schema.Struct({
  total: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  offset: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  limit: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  items: Schema.optionalKey(Schema.Never),
});
export type ProvidersControllerGetProviders400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export const ProvidersControllerGetProviders400 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.Array(Schema.String)),
    })
  ),
});
export type ProvidersControllerGetProviders401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ProvidersControllerGetProviders401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ProvidersControllerGetProviders429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export const ProvidersControllerGetProviders429 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type ProvidersControllerGetProviders500 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
};
export const ProvidersControllerGetProviders500 = Schema.Struct({
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
});
export type HealthControllerHealth200 = HealthStatusDto;
export const HealthControllerHealth200 = HealthStatusDto;
