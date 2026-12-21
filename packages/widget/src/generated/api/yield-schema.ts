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
]).annotate({
  description: "Network for this address",
  identifier: "Networks",
});
export type GetBalancesArgumentsDto = {
  readonly cAddressBech?: string;
  readonly pAddressBech?: string;
  readonly autoSweepDayOfMonth?: number;
  readonly autoSweepTimezone?: string;
};
export const GetBalancesArgumentsDto = Schema.Struct({
  cAddressBech: Schema.optionalKey(
    Schema.String.annotate({
      description: "Avalanche C-chain address",
      examples: ["0x123..."],
    })
  ),
  pAddressBech: Schema.optionalKey(
    Schema.String.annotate({
      description: "Avalanche P-chain address",
      examples: ["P-avax1..."],
    })
  ),
  autoSweepDayOfMonth: Schema.optionalKey(
    Schema.Number.annotate({
      description:
        "Day of month when auto-sweep window starts (used by Solana auto-sweep balance actions)",
      examples: [20],
    })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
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
  autoSweepTimezone: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "IANA timezone used to evaluate auto-sweep window day (e.g. Europe/London)",
      examples: ["Europe/London"],
    })
  ),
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
]).annotate({ description: "Type of balance", identifier: "BalanceType" });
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
  ]).annotate({ description: "Field name", examples: ["amount"] }),
  type: Schema.Literals([
    "string",
    "number",
    "address",
    "enum",
    "boolean",
  ]).annotate({ description: "Field type", examples: ["string"] }),
  label: Schema.String.annotate({
    description: "Field label",
    examples: ["Amount to Enter"],
  }),
  description: Schema.optionalKey(
    Schema.String.annotate({ description: "Field description" })
  ),
  required: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Whether the field is required",
      examples: [true],
    })
  ),
  options: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description: "Options for enum fields",
      examples: [["individual", "batched"]],
    })
  ),
  optionsRef: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Reference to API endpoint that provides options dynamically",
      examples: ["/api/v1/validators?integrationId=eth-lido"],
    })
  ),
  default: Schema.optionalKey(
    Schema.Json.annotate({
      expected: "JSON value",
      description: "Default value for the field",
    })
  ),
  placeholder: Schema.optionalKey(
    Schema.String.annotate({ description: "Placeholder text for the field" })
  ),
  minimum: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description:
        "Minimum allowed value for number fields (null if no minimum)",
      examples: ["1.0"],
    })
  ),
  maximum: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description:
        "Maximum allowed value for number fields (null if no maximum)",
      examples: ["100.0"],
    })
  ),
  isArray: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Whether the field is an array",
      examples: [false],
    })
  ),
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
  symbol: Schema.String.annotate({
    description: "Token symbol",
    examples: ["ETH"],
  }),
  name: Schema.String.annotate({
    description: "Token name",
    examples: ["Ethereum"],
  }),
  decimals: Schema.Number.annotate({
    description: "Token decimal places",
    examples: [18],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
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
  ]).annotate({ description: "Token network" }),
  address: Schema.optionalKey(
    Schema.String.annotate({
      description: "Token address (if applicable)",
      examples: ["0x..."],
    })
  ),
  logoURI: Schema.optionalKey(
    Schema.String.annotate({
      description: "Token logo URI",
      examples: ["https://..."],
    })
  ),
  isPoints: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Token is points",
      examples: [true],
    })
  ),
  coinGeckoId: Schema.optionalKey(
    Schema.String.annotate({
      description: "Token CoinGecko ID",
      examples: ["ethereum"],
    })
  ),
}).annotate({ identifier: "TokenDto" });
export type RevShareDetailsDto = {
  readonly minRevShare: number;
  readonly maxRevShare: number;
};
export const RevShareDetailsDto = Schema.Struct({
  minRevShare: Schema.Number.annotate({
    description: "Minimum revenue share percentage (0-1)",
    examples: [0.3],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  maxRevShare: Schema.Number.annotate({
    description: "Maximum revenue share percentage (0-1)",
    examples: [0.7],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
}).annotate({ identifier: "RevShareDetailsDto" });
export type ValidatorSubnetDto = {
  readonly id: number;
  readonly name?: string;
  readonly tokenSymbol?: string;
  readonly tvl?: string;
  readonly pricePerShare?: string;
};
export const ValidatorSubnetDto = Schema.Struct({
  id: Schema.Number.annotate({ description: "Subnet ID", examples: [1] }).check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  name: Schema.optionalKey(
    Schema.String.annotate({ description: "Subnet name", examples: ["Apex"] })
  ),
  tokenSymbol: Schema.optionalKey(
    Schema.String.annotate({
      description: "Subnet token symbol",
      examples: ["α"],
    })
  ),
  tvl: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "TAO-side reserve of the subnet AMM pool (subnet-level TVL in TAO)",
      examples: ["1000000"],
    })
  ),
  pricePerShare: Schema.optionalKey(
    Schema.String.annotate({
      description: "Spot price of the subnet alpha token in TAO",
      examples: ["1.0"],
    })
  ),
}).annotate({ identifier: "ValidatorSubnetDto" });
export type YieldErrorDto = {
  readonly yieldId: string;
  readonly error: string;
};
export const YieldErrorDto = Schema.Struct({
  yieldId: Schema.String.annotate({
    description: "Unique identifier of the yield that failed",
    examples: ["ethereum-compound-usdc"],
  }),
  error: Schema.String.annotate({
    description: "Error message describing what went wrong",
    examples: ["Failed to fetch data from blockchain: RPC timeout"],
  }),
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
  tvlUsd: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Total value locked in USD for this statistics scope",
      examples: ["1,200,000"],
    })
  ),
  tvl: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description:
        "Total value locked in primary underlying token for this statistics scope",
      examples: ["500.25"],
    })
  ),
  tvlRaw: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description:
        "Raw total value locked in smallest token units for this statistics scope",
      examples: ["500250000000000000000"],
    })
  ),
  uniqueUsers: Schema.optionalKey(
    Schema.Union([Schema.Finite, Schema.Null]).annotate({
      description:
        "Number of wallets with an active position on the underlying vault share token. Null when the yield is not ERC4626, no precomputed data exists, or indexing has not run yet. Partner-specific stats are not included.",
      examples: [348],
    })
  ),
  averagePositionSizeUsd: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description:
        "Average position size in USD for the underlying vault (TVL USD divided by base-vault unique holders). Not partner-scoped.",
      examples: ["3,448.27"],
    })
  ),
  averagePositionSize: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description:
        "Average position size in primary underlying token for the underlying vault (TVL divided by base-vault unique holders). Not partner-scoped.",
      examples: ["1.44"],
    })
  ),
}).annotate({ identifier: "YieldStatisticsDto" });
export type YieldRiskEntryDto = {
  readonly rating: string;
  readonly source: "credora" | "stakingRewards";
  readonly score: number | null;
};
export const YieldRiskEntryDto = Schema.Struct({
  rating: Schema.String.annotate({
    description: "Provider top-level rating value",
    examples: ["AA"],
  }),
  source: Schema.Literals(["credora", "stakingRewards"]).annotate({
    description: "Provider source label",
    examples: ["credora"],
  }),
  score: Schema.Union([Schema.Finite, Schema.Null]).annotate({
    description:
      "Risk score on a 1-5 scale, where 1 is the lowest risk; comparable across sources. Null when the provider's rating has no known score.",
    examples: [1],
  }),
}).annotate({ identifier: "YieldRiskEntryDto" });
export type YieldStatusDto = {
  readonly enter: boolean;
  readonly exit: boolean;
};
export const YieldStatusDto = Schema.Struct({
  enter: Schema.Boolean.annotate({
    description: "Whether the user can currently enter this yield",
    examples: [true],
  }),
  exit: Schema.Boolean.annotate({
    description: "Whether the user can currently exit this yield",
    examples: [true],
  }),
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
]).annotate({
  description: "Supported standards for this yield",
  identifier: "ERCStandards",
});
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
]).annotate({
  description: "Type of yield mechanism (staking, restaking, LP, vault, etc.)",
  identifier: "YieldType",
});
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
]).annotate({
  description:
    "How often rewards are distributed (e.g. continuously, epoch-based)",
  identifier: "RewardSchedule",
});
export type RewardClaiming = "auto" | "manual";
export const RewardClaiming = Schema.Literals(["auto", "manual"]).annotate({
  description: "How rewards are claimed: auto, manual, or mixed",
  identifier: "RewardClaiming",
});
export type TimePeriodDto = { readonly seconds: number };
export const TimePeriodDto = Schema.Struct({
  seconds: Schema.Number.annotate({
    description: "Duration in seconds",
    examples: [86400],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
}).annotate({ identifier: "TimePeriodDto" });
export type YieldFeeDto = {
  readonly deposit?: string;
  readonly withdrawal?: string;
  readonly management?: string;
  readonly performance?: string;
};
export const YieldFeeDto = Schema.Struct({
  deposit: Schema.optionalKey(
    Schema.String.annotate({
      description: "Deposit fee percentage",
      examples: ["0.00"],
    })
  ),
  withdrawal: Schema.optionalKey(
    Schema.String.annotate({
      description: "Withdrawal fee percentage",
      examples: ["0.00"],
    })
  ),
  management: Schema.optionalKey(
    Schema.String.annotate({
      description: "Management fee percentage (annual)",
      examples: ["2.00"],
    })
  ),
  performance: Schema.optionalKey(
    Schema.String.annotate({
      description: "Performance fee percentage",
      examples: ["20.00"],
    })
  ),
}).annotate({ identifier: "YieldFeeDto" });
export type YieldEntryLimitsDto = {
  readonly minimum: string | null;
  readonly maximum: string | null;
  readonly subsequentMinimum: string | null;
};
export const YieldEntryLimitsDto = Schema.Struct({
  minimum: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Minimum amount required to enter this yield in token units (null if no minimum)",
    examples: ["0.01"],
  }),
  maximum: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Maximum amount allowed to enter this yield in token units (null if no limit)",
    examples: ["1000.0"],
  }),
  subsequentMinimum: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Minimum amount for deposits after the user already holds the asset, in token units (null falls back to minimum)",
    examples: ["10000"],
  }),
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
  jurisdiction: Schema.String.annotate({
    description:
      'ISO-3166-1 alpha-2 country code, "EEA", "GCC", or "*" for any jurisdiction',
    examples: ["US"],
  }),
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
  ]).annotate({
    description: "Investor tier required to participate in this jurisdiction",
    examples: ["us_qualified_purchaser"],
  }),
  verificationLevel: Schema.Literals([
    "self_attested",
    "verified_documentation",
    "letter",
    "third_party_attestation",
  ]).annotate({
    description: "How the user's tier must be verified",
    examples: ["third_party_attestation"],
  }),
  expiresAfterDays: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Re-verification interval in days, if required",
      examples: [90],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
}).annotate({ identifier: "InvestorEligibilityEntryDto" });
export type YieldRoute = "primary" | "secondary";
export const YieldRoute = Schema.Literals(["primary", "secondary"]).annotate({
  description:
    "Routes that require issuer identity verification (KYC/KYB). Absent means every route. Covers identity verification only: eligibility (geo, US person, investor tier) applies to every route",
  identifier: "YieldRoute",
});
export type SelfAttestationDocumentDto = {
  readonly name: string;
  readonly url: string;
};
export const SelfAttestationDocumentDto = Schema.Struct({
  name: Schema.String.annotate({
    description: "Human-readable document name",
    examples: ["Risk Disclosures"],
  }),
  url: Schema.String.annotate({
    description: "URL of the document the user must accept (HTTPS)",
  }),
}).annotate({ identifier: "SelfAttestationDocumentDto" });
export type PossibleFeeTakingMechanismsDto = {
  readonly depositFee: boolean;
  readonly managementFee: boolean;
  readonly performanceFee: boolean;
  readonly validatorRebates: boolean;
};
export const PossibleFeeTakingMechanismsDto = Schema.Struct({
  depositFee: Schema.Boolean.annotate({
    description: "User can take (earn) a deposit fee",
    examples: [false],
  }),
  managementFee: Schema.Boolean.annotate({
    description: "User can take (earn) a management fee",
    examples: [false],
  }),
  performanceFee: Schema.Boolean.annotate({
    description: "User can take (earn) a performance fee",
    examples: [false],
  }),
  validatorRebates: Schema.Boolean.annotate({
    description: "User can take (earn) validator rebates",
    examples: [false],
  }),
}).annotate({ identifier: "PossibleFeeTakingMechanismsDto" });
export type CuratorDto = {
  readonly name?: string | null;
  readonly description?: string | null;
  readonly logoURI?: string | null;
};
export const CuratorDto = Schema.Struct({
  name: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Curator name",
      examples: ["Steakhouse Financial"],
    })
  ),
  description: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Curator description",
      examples: ["Vault curator"],
    })
  ),
  logoURI: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Curator logo URI",
      examples: ["https://example.com/curator.svg"],
    })
  ),
}).annotate({ identifier: "CuratorDto" });
export type CapacityDto = {
  readonly current: string;
  readonly max?: string | null;
  readonly remaining?: string | null;
};
export const CapacityDto = Schema.Struct({
  current: Schema.String.annotate({
    description: "Current total assets in the yield",
  }),
  max: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Maximum capacity of the yield",
    })
  ),
  remaining: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Remaining capacity available for deposits",
    })
  ),
}).annotate({ identifier: "CapacityDto" });
export type LiquidityStateDto = {
  readonly liquidity?: string | null;
  readonly utilization?: string | null;
};
export const LiquidityStateDto = Schema.Struct({
  liquidity: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Available liquidity in underlying token units",
      examples: ["250000.00"],
    })
  ),
  utilization: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Utilization rate as a decimal (e.g., 0.8 = 80%)",
      examples: ["0.80"],
    })
  ),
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
  address: Schema.String.annotate({
    description: "Contract address of the underlying strategy",
    examples: ["0x1234567890abcdef1234567890abcdef12345678"],
  }),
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
  ]).annotate({
    description: "Network the underlying strategy is on",
    examples: ["base"],
  }),
  name: Schema.String.annotate({
    description: "Display name of the underlying strategy",
    examples: ["Morpho Moonwell USDC"],
  }),
  yieldId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Yield ID if this strategy is supported as a separate yield opportunity",
      examples: ["base-usdc-morpho-moonwell-usdc"],
    })
  ),
  providerId: Schema.optionalKey(
    Schema.String.annotate({
      description: "Provider ID for this strategy (e.g., morpho, aave, lido)",
      examples: ["morpho"],
    })
  ),
  allocation: Schema.String.annotate({
    description: "Amount allocated to this strategy in input token units",
    examples: ["50000.00"],
  }),
  allocationUsd: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "USD value of the allocation",
    examples: ["50000.00"],
  }),
  weight: Schema.Number.annotate({
    description: "Current weight of this strategy as a percentage (0-100)",
    examples: [50.5],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  targetWeight: Schema.Number.annotate({
    description: "Target weight of this strategy as a percentage (0-100)",
    examples: [50],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  rewardRate: Schema.Struct({
    total: Schema.Number.annotate({
      description: "Total reward rate",
      examples: [5.25],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
    rateType: Schema.String.annotate({
      description: "Whether this rate is APR or APY",
      examples: ["APY"],
    }),
  }).annotate({ description: "Reward rate of the underlying strategy" }),
  tvl: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Total value locked in the underlying strategy in input token units",
    examples: ["500.25"],
  }),
  tvlUsd: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Total value locked in USD for the underlying strategy",
    examples: ["10000000.00"],
  }),
  maxCapacity: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Maximum capacity of the underlying strategy",
    examples: ["1000000.00"],
  }),
  remainingCapacity: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Remaining capacity in the underlying strategy",
    examples: ["500000.00"],
  }),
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
  individualPer24h: Schema.optionalKey(
    Schema.String.annotate({ description: "Per-investor cap per rolling 24h" })
  ),
  globalPer24h: Schema.optionalKey(
    Schema.String.annotate({ description: "Protocol-wide cap per rolling 24h" })
  ),
  globalRemainingPer24h: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Live remaining protocol-wide capacity in the current rolling 24h window (globalPer24h minus used); computed at request time",
    })
  ),
  maxFractionOfNav: Schema.optionalKey(
    Schema.Number.annotate({
      description: "On-demand pool cap as a fraction of NAV (0-1)",
      examples: [0.05],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  liquidityBounded: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "Path depends on an on-chain liquidity buffer; live depth lives in state.liquidityState",
    })
  ),
  availableLiquidity: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Live liquidity available to this path right now, in the payout token; computed at request time",
      examples: ["323155"],
    })
  ),
  minimumAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Per-path minimum when it differs from mechanics.entryLimits",
    })
  ),
}).annotate({ identifier: "PathLimitsDto" });
export type PathFeeDto = { readonly rate: number };
export const PathFeeDto = Schema.Struct({
  rate: Schema.Number.annotate({
    description:
      "Fee charged on this path as a decimal fraction of the amount (0.0007 = 0.07%)",
    examples: [0.0007],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
}).annotate({ identifier: "PathFeeDto" });
export type ExecutionContractsDto = {
  readonly enter?: ReadonlyArray<string>;
  readonly exit?: ReadonlyArray<string>;
};
export const ExecutionContractsDto = Schema.Struct({
  enter: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        "Contract addresses that may appear as tx.to for enter transactions",
      examples: [["0x16D5A408e807db8eF7c578279BEeEe6b228f1c1C"]],
    })
  ),
  exit: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        "Contract addresses that may appear as tx.to for exit transactions",
      examples: [
        [
          "0xae78736Cd615f374D3085123A210448E74Fc6393",
          "0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE",
        ],
      ],
    })
  ),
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
  symbol: Schema.String.annotate({
    description: "Token symbol",
    examples: ["USDC"],
  }),
  decimals: Schema.Number.annotate({
    description: "Token decimal places",
    examples: [6],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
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
  ]).annotate({ description: "Token network", examples: ["ethereum"] }),
  address: Schema.optionalKey(
    Schema.String.annotate({
      description: "Token address",
      examples: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"],
    })
  ),
}).annotate({ identifier: "YieldRewardTokenDto" });
export type YieldRewardAmountDto = {
  readonly amount: string;
  readonly amountRaw: string;
};
export const YieldRewardAmountDto = Schema.Struct({
  amount: Schema.String.annotate({
    description: "Signed earnings in this window, as a decimal string",
    examples: ["0.21"],
  }),
  amountRaw: Schema.String.annotate({
    description: "Signed earnings in this window, in base units",
    examples: ["210000"],
  }),
}).annotate({ identifier: "YieldRewardAmountDto" });
export type RewardRateSnapshotDto = {
  readonly timestamp: string;
  readonly rewardRate: string;
};
export const RewardRateSnapshotDto = Schema.Struct({
  timestamp: Schema.String.annotate({
    description: "Timestamp of this snapshot (ISO 8601)",
    examples: ["2025-07-10T00:00:00.000Z"],
  }),
  rewardRate: Schema.String.annotate({
    description: "Reward rate as a decimal string",
    examples: ["0.0312"],
  }),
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
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  yieldId: Schema.String.annotate({
    description: "Unique identifier of the yield",
    examples: ["ethereum-usdc-aave-v3"],
  }),
  interval: Schema.Literals(["day", "week", "month"]).annotate({
    description: "Sampling interval used for this response",
    examples: ["day"],
  }),
  from: Schema.String.annotate({
    description: "Start of the returned date range (ISO 8601)",
    examples: ["2025-06-12T00:00:00.000Z"],
  }),
  to: Schema.String.annotate({
    description: "End of the returned date range (ISO 8601)",
    examples: ["2025-07-12T00:00:00.000Z"],
  }),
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
  earned: Schema.String.annotate({
    description:
      "Total earned over the campaign: paid plus unpaid. Unpaid is an estimate.",
    examples: ["125.5"],
  }),
  paid: Schema.String.annotate({
    description: "Paid out on-chain.",
    examples: ["100"],
  }),
  unpaid: Schema.String.annotate({
    description:
      "Earned but not yet paid out on-chain, including payouts awaiting approval or execution. Estimated from the released budget.",
    examples: ["25.5"],
  }),
}).annotate({ identifier: "CampaignRewardTotalsDto" });
export type CampaignQualificationStatus =
  | "qualified"
  | "below_threshold"
  | "not_eligible";
export const CampaignQualificationStatus = Schema.Literals([
  "qualified",
  "below_threshold",
  "not_eligible",
]).annotate({
  description:
    "qualified: the counted balance meets the minimum. below_threshold: it does not. not_eligible: the wallet is excluded from payouts.",
  identifier: "CampaignQualificationStatus",
});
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
]).annotate({
  description:
    "Outcome of the External Transaction Request, tracked separately from the chain status. PENDING until the host broadcasts (BROADCASTED) or definitively rejects, cancels, expires or fails the request. Present only with externalId.",
  identifier: "ExternalTransactionStatus",
});
export type ReportExternalTransactionDto = {
  readonly externalId: string;
  readonly status: "PENDING" | "CANCELLED" | "REJECTED" | "FAILED" | "EXPIRED";
};
export const ReportExternalTransactionDto = Schema.Struct({
  externalId: Schema.String.annotate({
    description:
      "The host wallet's permanent identifier for the request that executes this transaction. Unique within the project.",
    examples: ["b6c1f0de-5f7a-4f43-9a0e-3c8e2f1d9a42"],
  }).check(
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
  ]).annotate({
    description:
      "PENDING registers a request the host accepted. CANCELLED, REJECTED and EXPIRED end the action as CANCELED; FAILED ends it as FAILED. BROADCASTED is not accepted: submit the hash with submit-hash instead.",
    examples: ["PENDING"],
  }),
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
  id: Schema.String.annotate({
    description: "Unique transaction identifier",
    examples: ["tx_123abc"],
  }),
  title: Schema.String.annotate({
    description: "Display title for the transaction",
    examples: ["Approve USDC"],
  }),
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
  ]).annotate({
    description: "Network this transaction is for",
    examples: ["ethereum"],
  }),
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
  ]).annotate({
    description: "Current status of the transaction",
    examples: ["PENDING"],
  }),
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
  ]).annotate({
    description: "Type of transaction operation",
    examples: ["STAKE"],
  }),
  hash: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Transaction hash (available after broadcast)",
    examples: ["0x1234567890abcdef..."],
  }),
  createdAt: Schema.String.annotate({
    description: "When the transaction was created",
    format: "date-time",
  }),
  broadcastedAt: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "When the transaction was broadcasted to the network",
  }),
  signedTransaction: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Signed transaction data (ready for broadcast)",
  }),
  unsignedTransaction: Schema.Union(
    [
      Schema.String.annotate({ description: "Serialized transaction data" }),
      Schema.Record(
        Schema.String,
        Schema.Json.annotate({ expected: "JSON value" })
      ).annotate({ description: "Transaction object (for non-EVM chains)" }),
      Schema.Null,
    ],
    { mode: "oneOf" }
  ).annotate({
    description: "The unsigned transaction data to be signed by the wallet",
    examples: [
      "0x02f87082012a022f2f83018000947a250d5630b4cf539739df2c5dacb4c659f2488d880de0b6b3a764000080c080a0ef0de6c7b46fc75dd6cb86dccc3cfd731c2bdf6f3d736557240c3646c6fe01a6a07cd60b58dfe01847249dfdd7950ba0d045dded5bbe410b07a015a0ed34e5e00d",
    ],
  }),
  annotatedTransaction: Schema.optionalKey(
    Schema.Union([
      Schema.Record(
        Schema.String,
        Schema.Json.annotate({ expected: "JSON value" })
      ),
      Schema.Null,
    ]).annotate({
      description:
        "Human-readable breakdown of the transaction for display purposes",
      examples: [
        { method: "stake", inputs: { amount: "1000000000000000000" } },
      ],
    })
  ),
  structuredTransaction: Schema.optionalKey(
    Schema.Union([
      Schema.Record(
        Schema.String,
        Schema.Json.annotate({ expected: "JSON value" })
      ),
      Schema.Null,
    ]).annotate({
      description:
        "Detailed transaction data for client-side validation or simulation",
    })
  ),
  stepIndex: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Zero-based index of the step in the action flow",
      examples: [0],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  description: Schema.optionalKey(
    Schema.String.annotate({
      description: "User-friendly description of what this transaction does",
      examples: ["Approve USDC for staking"],
    })
  ),
  error: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Error message if the transaction failed",
    })
  ),
  gasEstimate: Schema.optionalKey(
    Schema.String.annotate({
      description: "Estimated gas cost for the transaction",
      examples: ["21000"],
    })
  ),
  explorerUrl: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Link to the blockchain explorer for this transaction",
      examples: ["https://etherscan.io/tx/0x1234..."],
    })
  ),
  isMessage: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "Whether this transaction is a message rather than a value transfer",
      examples: [false],
    })
  ),
  externalId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "ID of the External Transaction Request the host wallet created for this transaction. Opaque and unique within the project. Present only once registered with PUT /v1/transactions/{transactionId}/external.",
      examples: ["host-request-42"],
    })
  ),
  externalStatus: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ExternalTransactionStatus> => ExternalTransactionStatus
    ).annotate({
      description:
        "Outcome of the External Transaction Request, tracked separately from the chain status. PENDING until the host broadcasts (BROADCASTED) or definitively rejects, cancels, expires or fails the request. Present only with externalId.",
      examples: ["PENDING"],
    })
  ),
  expiresAt: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "When unsignedTransaction stops being executable: the deadline its contract call carries. After it, sign nothing; create a new action instead. Present only when the payload states a deadline Yield knows, or when Yield found the payload expired: unsignedTransaction is then null and this is the time of that check.",
      examples: ["2026-01-01T12:20:00.000Z"],
      format: "date-time",
    })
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
  id: Schema.String.annotate({
    description: "Unique event identifier",
    examples: ["event_123abc"],
  }),
  type: Schema.Literals([
    "REDEMPTION_SETTLED",
    "REDEMPTION_CANCELLED",
    "DEPOSIT_SETTLED",
    "DEPOSIT_CANCELLED",
  ]).annotate({
    description: "Type of protocol-side event associated with the action",
    examples: ["REDEMPTION_SETTLED"],
  }),
  transactionHash: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Hash of the protocol transaction that produced the event (e.g. the redemption settlement transaction)",
  }),
  occurredAt: Schema.String.annotate({
    description:
      "When the event occurred on-chain, falling back to when it was detected if the block is unavailable",
    format: "date-time",
  }),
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
  hash: Schema.String.annotate({
    description: "Transaction hash from the blockchain",
    examples: [
      "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
    ],
  }),
}).annotate({ identifier: "SubmitHashDto" });
export type SubmitTransactionDto = { readonly signedTransaction: string };
export const SubmitTransactionDto = Schema.Struct({
  signedTransaction: Schema.String.annotate({
    description: "Encoded signed transaction to submit to the blockchain",
    examples: [
      "0aba010aa0010a232f636f736d6f732e7374616b696e672e763162657461312e4d736744656c656761746512790a2a696e6a316a61366664646e6e33727272677137646d6a757a6b71363279376d68346675346b6e656d37791231696e6a76616c6f7065723167346436646d766e706737773779756779366b706c6e6470376a70666d66336b7274736368701a180a03696e6a121131303030303030303030303030303030301215766961205374616b654b6974204349442d31303039129e010a7e0a740a2d2f696e6a6563746976652e63727970746f2e763162657461312e657468736563703235366b312e5075624b657912430a41042aec99dce37ea3d8f11b44da62bce0e885f0ba5b309382954babec76eb138cb0bb84f4f24b9f63143f2ce66923b2dd3ee55475e680a7b992b9cbc17941f6486312040a0208011802121c0a160a03696e6a120f31383732303030303030303030303010d0b4471a0b696e6a6563746976652d312092c35b",
    ],
  }),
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
  ]).annotate({
    description: "Normalized KYC status for the address on this yield",
    examples: ["not_required"],
  }),
  authorizeUrl: Schema.optionalKey(
    Schema.String.annotate({
      description: "Issuer's KYC portal URL, when applicable",
    })
  ),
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
  ]).annotate({
    description: "The network identifier",
    examples: ["ethereum"],
  }),
  name: Schema.String.annotate({
    description: "Human-readable display name of the network",
    examples: ["Ethereum"],
  }),
  category: Schema.Literals(["evm", "cosmos", "substrate", "misc"]).annotate({
    description: "The category of the network",
    examples: ["evm"],
  }),
  logoURI: Schema.String.annotate({
    description: "Logo URI for the network",
    examples: ["https://assets.stakek.it/networks/ethereum.svg"],
  }),
}).annotate({ identifier: "NetworkDto" });
export type HealthStatus = "OK" | "FAIL";
export const HealthStatus = Schema.Literals(["OK", "FAIL"]).annotate({
  description: "The health status of the service",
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
  name: Schema.String.annotate({
    description: "Provider name",
    examples: ["Morpho"],
  }),
  id: Schema.String.annotate({
    description: "Provider ID",
    examples: ["morpho"],
  }),
  logoURI: Schema.String.annotate({
    description: "Provider logo URI",
    examples: ["https://morpho.xyz/logo.png"],
  }),
  description: Schema.String.annotate({
    description: "Short description of the provider",
    examples: ["A peer-to-peer DeFi lending protocol"],
  }),
  website: Schema.String.annotate({
    description: "Provider website",
    examples: ["https://morpho.xyz"],
  }),
  tvlUsd: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Total TVL across the entire provider in USD",
    examples: ["10,200,000"],
  }),
  type: Schema.Literals(["protocol", "validator_provider"]).annotate({
    description: "Type of provider (protocol or validator provider)",
    examples: ["protocol"],
  }),
  references: Schema.optionalKey(
    Schema.Union([Schema.Array(Schema.String), Schema.Null]).annotate({
      description: "Optional social/media references or audit links",
    })
  ),
}).annotate({ identifier: "ProviderDto" });
export type BalancesQueryDto = {
  readonly yieldId?: string;
  readonly address: string;
  readonly network: Networks;
  readonly arguments?: GetBalancesArgumentsDto;
};
export const BalancesQueryDto = Schema.Struct({
  yieldId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "The unique identifier of the yield. Omit it to query the enabled yields this address has used through yield.xyz on this network",
      examples: ["ethereum-eth-lido-staking"],
    })
  ),
  address: Schema.String.annotate({
    description: "User wallet address to check balances for",
    examples: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
  }),
  network: Schema.suspend((): Schema.Codec<Networks> => Networks).annotate({
    description: "Network for this address",
    examples: ["ethereum"],
  }),
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<GetBalancesArgumentsDto> => GetBalancesArgumentsDto
    ).annotate({ description: "Arguments for balance queries" })
  ),
}).annotate({ identifier: "BalancesQueryDto" });
export type YieldBalancesRequestDto = {
  readonly address: string;
  readonly arguments?: GetBalancesArgumentsDto;
};
export const YieldBalancesRequestDto = Schema.Struct({
  address: Schema.String.annotate({
    description: "User wallet address to check balances for",
    examples: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
  }),
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<GetBalancesArgumentsDto> => GetBalancesArgumentsDto
    ).annotate({
      description:
        "Optional arguments for advanced or protocol-specific balance queries",
    })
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
    | "CANCEL_PENDING";
  readonly passthrough: string;
  readonly arguments?: {
    readonly fields: ReadonlyArray<ArgumentFieldDto>;
    readonly notes?: string;
  };
  readonly amount?: string | null;
};
export const PendingActionDto = Schema.Struct({
  intent: Schema.Literals(["enter", "manage", "exit"]).annotate({
    description: "High-level action intent",
    examples: ["manage"],
  }),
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
  ]).annotate({
    description: "Specific action type",
    examples: ["CLAIM_REWARDS"],
  }),
  passthrough: Schema.String.annotate({
    description:
      "Server-generated passthrough that must be included when executing the action",
    examples: ["eyJhZGRyZXNzZXMiOnsiYWRkcmVzcyI6ImNvc21vczF5ZXk..."],
  }),
  arguments: Schema.optionalKey(
    Schema.Struct({
      fields: Schema.Array(ArgumentFieldDto).annotate({
        description: "List of argument fields",
      }),
      notes: Schema.optionalKey(
        Schema.String.annotate({
          description: "Notes or instructions for these arguments",
        })
      ),
    }).annotate({
      description: "Argument schema required to execute this action",
    })
  ),
  amount: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description:
        "Amount involved in the action, in human-readable token units (not the smallest denomination).",
      examples: ["0.1"],
    })
  ),
}).annotate({ identifier: "PendingActionDto" });
export type ArgumentSchemaDto = {
  readonly fields: ReadonlyArray<ArgumentFieldDto>;
  readonly notes?: string;
};
export const ArgumentSchemaDto = Schema.Struct({
  fields: Schema.Array(ArgumentFieldDto).annotate({
    description: "List of argument fields",
  }),
  notes: Schema.optionalKey(
    Schema.String.annotate({
      description: "Notes or instructions for these arguments",
    })
  ),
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
  rate: Schema.Number.annotate({
    description: "Reward rate as a decimal (e.g. 0.04 = 4%)",
    examples: [0.04],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  rateType: Schema.String.annotate({
    description: "Whether this rate is APR or APY",
    examples: ["APR"],
  }),
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Token received as reward",
  }),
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
  ]).annotate({
    description:
      "Structured source of yield (e.g. staking, protocol incentive)",
    examples: ["protocol_incentive"],
  }),
  description: Schema.optionalKey(
    Schema.String.annotate({
      description: "Optional human-readable description of this reward",
      examples: [
        "LDO distributed to incentivize stETH adoption via Lido Boost",
      ],
    })
  ),
}).annotate({ identifier: "RewardDto" });
export type PricePerShareStateDto = {
  readonly price: number;
  readonly shareToken: TokenDto;
  readonly quoteToken: TokenDto;
};
export const PricePerShareStateDto = Schema.Struct({
  price: Schema.Number.annotate({
    description:
      "Price per share for the yield (e.g., LP token price, vault share price)",
    examples: [1.05],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  shareToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Share token (the token you own shares of)",
  }),
  quoteToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Quote token (the token the price is denominated in)",
  }),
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
  baseApr: Schema.Number.annotate({
    description: "Full-range trading APR (24h or rolling)",
    examples: [0.12],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  price: Schema.Number.annotate({
    description: "Current mid-price from the AMM (token1 per token0)",
    examples: [3950.42],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  tickSpacing: Schema.Number.annotate({
    description: "Tick spacing required so UI can snap ranges",
    examples: [50],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  minTick: Schema.Number.annotate({
    description: "Minimum tick bound for the pool",
    examples: [-887272],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  maxTick: Schema.Number.annotate({
    description: "Maximum tick bound for the pool",
    examples: [887272],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  volume24hUsd: Schema.Union([Schema.Finite, Schema.Null]).annotate({
    description: "24-hour trading volume in USD",
    examples: [149550871.99],
  }),
  fee24hUsd: Schema.Union([Schema.Finite, Schema.Null]).annotate({
    description: "24-hour fees earned by LPs in USD",
    examples: [14955.09],
  }),
  tvlUsd: Schema.Union([Schema.Finite, Schema.Null]).annotate({
    description: "Total value locked in USD",
    examples: [9213550.2],
  }),
  feeTier: Schema.Number.annotate({
    description: "Pool fee tier as a decimal (e.g., 0.0005 for 0.05%)",
    examples: [0.0005],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  baseToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Base token (token0)",
  }),
  quoteToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Quote token (token1)",
  }),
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
    Schema.suspend(
      (): Schema.Codec<RevShareDetailsDto> => RevShareDetailsDto
    ).annotate({ description: "Trial tier revenue share details" })
  ),
  standard: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<RevShareDetailsDto> => RevShareDetailsDto
    ).annotate({ description: "Standard tier revenue share details" })
  ),
  pro: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<RevShareDetailsDto> => RevShareDetailsDto
    ).annotate({ description: "Pro tier revenue share details" })
  ),
}).annotate({ identifier: "RevShareTiersDto" });
export type YieldRiskSummaryDto = {
  readonly ratings: ReadonlyArray<YieldRiskEntryDto>;
};
export const YieldRiskSummaryDto = Schema.Struct({
  ratings: Schema.Array(YieldRiskEntryDto).annotate({
    description: "Top-level rating entries by provider",
  }),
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
  name: Schema.String.annotate({
    description: "Display name of the yield opportunity",
    examples: ["Lido Staking"],
  }),
  logoURI: Schema.String.annotate({
    description: "Yield opportunity logo URI",
    examples: ["https://lido.fi/logo.png"],
  }),
  description: Schema.String.annotate({
    description:
      "Markdown-supported short description of this yield opportunity, including where rewards come from.",
    examples: [
      "Stake ETH with Lido to earn auto-compounding validator rewards via stETH.",
    ],
  }),
  documentation: Schema.String.annotate({
    description: "Link to documentation or integration guide",
    examples: ["https://docs.lido.fi"],
  }),
  underMaintenance: Schema.Boolean.annotate({
    description: "Whether this yield is currently under maintenance",
    examples: [false],
  }),
  deprecated: Schema.Boolean.annotate({
    description: "Whether this yield is deprecated and will be discontinued",
    examples: [false],
  }),
  supportedStandards: Schema.Array(ERCStandards).annotate({
    description: "Supported standards for this yield",
  }),
  supportsCampaigns: Schema.Boolean.annotate({
    description: "Whether this yield supports campaign creation",
    examples: [true],
  }),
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
  type: Schema.Literals([
    "atomic",
    "next_business_day",
    "cohort",
    "cooldown",
  ]).annotate({
    description:
      "How the order settles: atomic (same tx), next_business_day, cohort (batched off-chain), or cooldown (fixed delay)",
  }),
  marketDays: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Settlement horizon in market days (T+N) when applicable",
      examples: [1],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  estimatedDuration: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto).annotate({
      description: "Best estimate of full settlement when not atomic",
    })
  ),
  estimatedSettlementAt: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Concrete settlement date when known (ISO 8601, cohort/scheduled)",
    })
  ),
  claimRequired: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "User must submit a separate on-chain claim to receive settled funds (ERC-7540)",
    })
  ),
  instantPortion: Schema.optionalKey(
    Schema.Number.annotate({
      description:
        "Split delivery: fraction (0-1) delivered instantly; the rest is deferred",
      examples: [0.93],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  deferredDeliveryAt: Schema.optionalKey(
    Schema.String.annotate({
      description: "Concrete date the deferred portion is delivered (ISO 8601)",
    })
  ),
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
  ]).annotate({
    description:
      "When earning starts (subscription) / earn-through boundary (redemption): immediate, next_business_day, on_cycle_start, or on_settlement",
  }),
  startsAtDate: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Concrete accrual start date when known (ISO 8601, cron-filled)",
    })
  ),
  minimumHold: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto).annotate({
      description: "Minimum hold before redemption is allowed",
    })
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
  defaultPolicy: Schema.Literals(["deny", "allow"]).annotate({
    description:
      "Policy applied when the user jurisdiction is not explicitly listed",
    examples: ["deny"],
  }),
  countries: Schema.Array(Schema.String).annotate({
    description:
      'Jurisdictions where this opportunity is offered (ISO-3166-1 alpha-2, or "EEA"/"GCC"). May be empty.',
    examples: [["US"]],
  }),
  blockedCountries: Schema.Array(Schema.String).annotate({
    description: "Blocked jurisdictions (ISO-3166-1 alpha-2)",
    examples: [["US", "CA", "CN"]],
  }),
  blockedSubdivisions: Schema.Array(Schema.String).annotate({
    description: 'Blocked subdivisions (ISO-3166-2, e.g. "UA-43")',
    examples: [["UA-43", "UA-14"]],
  }),
  usPersonAllowed: Schema.Boolean.annotate({
    description: "Whether US persons are eligible",
  }),
  geoBlockingEnforced: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        'Whether eligibility is IP-enforced at action creation: the blocked lists always, plus the countries allow-list when defaultPolicy is "deny". Absent or false means informational only',
    })
  ),
  investorEligibility: Schema.Array(InvestorEligibilityEntryDto).annotate({
    description:
      "Investor-tier requirements per jurisdiction. Empty means no tier requirement.",
  }),
  subjectTypes: Schema.Array(Schema.Literals(["KYC", "KYB"])).annotate({
    description:
      "Acceptable subject types (individual KYC and/or business KYB)",
    examples: [["KYC", "KYB"]],
  }),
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
  amount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Amount in human-readable token units, not the smallest denomination. For example, "1.500000" for 1.5 USDC (6 decimals) or "0.01" for 0.01 ETH (18 decimals). Precision up to the token\'s decimal places is supported. Mutually exclusive with amountRaw.',
      examples: ["1.500000"],
    })
  ),
  amountRaw: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Amount in the smallest denomination (wei for ETH, satoshi for BTC, etc.). For example, "1500000" for 1.5 USDC (6 decimals) or "10000000000000000" for 0.01 ETH (18 decimals). Mutually exclusive with amount.',
      examples: ["1000000000000000000"],
    })
  ),
  amounts: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        "Amounts in human-readable token units, not the smallest denomination. Precision up to the token's decimal places is supported.",
      examples: [["1.500000", "2.000000"]],
    })
  ),
  shareAmount: Schema.optionalKey(
    Schema.String.annotate({
      description: "Share amount to withdraw",
      examples: ["1.500000"],
    })
  ),
  shareAmountRaw: Schema.optionalKey(
    Schema.String.annotate({
      description: "Share amount to withdraw in raw decimals",
      examples: ["1500000"],
    })
  ),
  validatorAddress: Schema.optionalKey(
    Schema.String.annotate({
      description: "Validator address for single validator selection",
      examples: ["cosmosvaloper1..."],
    })
  ),
  validatorAddresses: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description: "Multiple validator addresses",
      examples: [["cosmosvaloper1...", "cosmosvaloper2..."]],
    })
  ),
  providerId: Schema.optionalKey(
    Schema.String.annotate({
      description: "Provider ID for Ethereum native staking",
      examples: ["kiln"],
    })
  ),
  duration: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Duration for Avalanche native staking (in seconds)",
      examples: [1209600],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  inputToken: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Token for deposits. Use "0x" for native token or provide the token address. For cross-chain deposits, also provide inputTokenNetwork.',
      examples: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
    })
  ),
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
    ]).annotate({
      description:
        "Network for the input token. Required for cross-chain deposits when the token is on a different network than the vault.",
    })
  ),
  outputToken: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Token for withdrawals. Use "0x" for native token or provide the token address. For cross-chain withdrawals, also provide outputTokenNetwork.',
      examples: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
    })
  ),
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
    ]).annotate({
      description:
        "Network for the output token. Required for cross-chain withdrawals when the destination is on a different network than the vault.",
    })
  ),
  subnetId: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Subnet ID for Bittensor staking",
      examples: [1],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  tronResource: Schema.optionalKey(
    Schema.Literals(["BANDWIDTH", "ENERGY"]).annotate({
      description: "Tron resource type for Tron staking",
    })
  ),
  feeConfigurationId: Schema.optionalKey(
    Schema.String.annotate({
      description: "Fee configuration ID for custom fee settings",
      examples: ["custom-fee-config-1"],
    })
  ),
  cosmosPubKey: Schema.optionalKey(
    Schema.String.annotate({
      description: "Cosmos public key for Cosmos staking",
      examples: ["cosmospub1..."],
    })
  ),
  tezosPubKey: Schema.optionalKey(
    Schema.String.annotate({
      description: "Tezos public key for Tezos staking",
      examples: ["edpk..."],
    })
  ),
  cAddressBech: Schema.optionalKey(
    Schema.String.annotate({
      description: "Avalanche C-chain address",
      examples: ["0x123..."],
    })
  ),
  pAddressBech: Schema.optionalKey(
    Schema.String.annotate({
      description: "Avalanche P-chain address",
      examples: ["P-avax1..."],
    })
  ),
  executionMode: Schema.optionalKey(
    Schema.Literals(["individual", "batched"]).annotate({
      description: "Transaction execution mode",
      examples: ["individual"],
    })
  ),
  route: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldRoute> => YieldRoute).annotate({
      description:
        "Execution route: primary (issuer mint/redeem) or secondary (market swap). Only for yields that list it in their arguments schema. Defaults to primary",
      examples: ["primary"],
    })
  ),
  ledgerWalletApiCompatible: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "Transactions should have Ledger wallet API compatibility for hardware wallet users",
      examples: [true],
    })
  ),
  useMaxAmount: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Use max amount for ERC4626 withdraw",
      examples: [true],
    })
  ),
  useInstantExecution: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Use instant execution for exit (faster but may have fees)",
      examples: [true],
    })
  ),
  useAutoClaim: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "Authorize the redeem operator to auto-claim settled async redemptions (one-time per wallet)",
      examples: [true],
    })
  ),
  skipPrechecks: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Skip pre-flight balance and rent checks",
      examples: [false],
    })
  ),
  slippageBps: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Slippage tolerance in basis points (e.g. 50 = 0.50%)",
      examples: [50],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  useMaxAllowance: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "When true, ERC20 approval transactions use the maximum allowance (uint256.max) instead of the exact deposit amount. Useful to avoid repeated approval transactions on subsequent deposits.",
      examples: [true],
    })
  ),
  feePayerAddress: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Fee payer address for gas-sponsored wallets (Solana). When provided, this address is used as the payer for account creation instructions and as the transaction-level fee payer.",
      examples: ["7Qo3awoTH4y5Vui1FQwsncq2arYDzUuivdeWhwgnAvVo"],
    })
  ),
  encryptedAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "ERC-7984 input handle (bytes32) for the transfer amount, encrypted with the Zama SDK for the signing wallet and the token contract. Used by confidential vaults instead of amount.",
      examples: [
        "0x5f3a0000000000000000000000000000000000000000000000000000000000c401",
      ],
    })
  ),
  encryptedAmountProof: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Input proof returned by the Zama SDK alongside encryptedAmount.",
      examples: ["0x01"],
    })
  ),
  encryptedLegAmounts: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        "One ERC-7984 input handle per router leg, in the order the argument schema lists, encrypted in one bundle for the signing wallet and the router. Unused legs carry an encrypted zero.",
      examples: [
        [
          "0x5f3a0000000000000000000000000000000000000000000000000000000000c401",
        ],
      ],
    })
  ),
  encryptedLegProof: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Input proof returned by the Zama SDK for the encryptedLegAmounts bundle.",
      examples: ["0x01"],
    })
  ),
  decryptedAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Cleartext of a publicly decrypted ERC-7984 handle, in base units. Public on-chain once the handle is marked publicly decryptable.",
      examples: ["5000000"],
    })
  ),
  decryptionProof: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "KMS decryption proof returned by the Zama SDK alongside decryptedAmount.",
      examples: ["0x01"],
    })
  ),
  receiverAddress: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Receiver wallet address: ERC4626 vault flows, or on Solana the address for tokens after an optional post-exit swap",
    })
  ),
  rangeMin: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Minimum price bound for concentrated liquidity pools (as decimal string). Must be non-negative (can be 0) and less than rangeMax.",
      examples: ["0.0"],
    })
  ),
  rangeMax: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Maximum price bound for concentrated liquidity pools (as decimal string). Must be positive and greater than rangeMin.",
      examples: ["1.0"],
    })
  ),
  percentage: Schema.optionalKey(
    Schema.Number.annotate({
      description:
        "Percentage of liquidity to exit (0-100). Required for partial exits from liquidity positions.",
      examples: [50],
    })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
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
  tokenId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "NFT token ID for concentrated liquidity positions. Required for exiting specific positions.",
      examples: ["12345"],
    })
  ),
}).annotate({ identifier: "ActionArgumentsDto" });
export type SelfAttestationDto = {
  readonly documents: ReadonlyArray<SelfAttestationDocumentDto>;
  readonly notes?: string;
};
export const SelfAttestationDto = Schema.Struct({
  documents: Schema.Array(SelfAttestationDocumentDto).annotate({
    description: "Documents the user must accept before entering",
  }),
  notes: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Human-readable notes about the self-attestation requirement",
    })
  ),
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
  yieldId: Schema.String.annotate({ examples: ["ethereum-usdc-morpho-vault"] }),
  address: Schema.String.annotate({
    examples: ["0x742d35cc6634c0532925a3b844bc454e4438f44e"],
  }),
  token: YieldRewardTokenDto,
  last24H: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ).annotate({
    description:
      "24 hourly earnings rows ending at the hour that contains the request, clipped to the last aggregated hour. The hour that started exactly 24 hours earlier is excluded. Zero when the last aggregated hour is older than that window.",
  }),
  last7D: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ).annotate({
    description:
      "Earnings from midnight UTC 7 days before the request through the last aggregated hour. That is seven full UTC days plus the partial day up to the last aggregated hour, not a rolling 168 hours. Zero when the last aggregated hour is older than the window start.",
  }),
  last30D: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ).annotate({
    description:
      "Earnings from midnight UTC 30 days before the request through the last aggregated hour. Same calendar rule as last7D, not a rolling 720 hours.",
  }),
  lastYear: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ).annotate({
    description:
      "Earnings from midnight UTC 365 days before the request through the last aggregated hour. This is a fixed 365 days, not a calendar year, so a leap day is not added.",
  }),
  total: Schema.suspend(
    (): Schema.Codec<YieldRewardAmountDto> => YieldRewardAmountDto
  ).annotate({ description: "All earnings through the last aggregated hour." }),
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
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  items: Schema.Array(RewardRateSnapshotDto).annotate({
    description: "Reward rate snapshots for the current page",
  }),
  yieldId: Schema.String.annotate({
    description: "Unique identifier of the yield",
    examples: ["ethereum-eth-lido-staking"],
  }),
  interval: Schema.Literals(["day", "week", "month"]).annotate({
    description: "Sampling interval used for this response",
    examples: ["day"],
  }),
  from: Schema.String.annotate({
    description: "Start of the returned date range (ISO 8601)",
    examples: ["2025-06-01T00:00:00.000Z"],
  }),
  to: Schema.String.annotate({
    description: "End of the returned date range (ISO 8601)",
    examples: ["2025-07-10T00:00:00.000Z"],
  }),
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
  rewardToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Reward token metadata.",
  }),
  totals: Schema.suspend(
    (): Schema.Codec<CampaignRewardTotalsDto> => CampaignRewardTotalsDto
  ).annotate({ description: "Totals in reward-token units." }),
  inputTokenTotals: Schema.Struct({
    earned: Schema.String.annotate({
      description:
        "Total earned over the campaign: paid plus unpaid. Unpaid is an estimate.",
      examples: ["125.5"],
    }),
    paid: Schema.String.annotate({
      description: "Paid out on-chain.",
      examples: ["100"],
    }),
    unpaid: Schema.String.annotate({
      description:
        "Earned but not yet paid out on-chain, including payouts awaiting approval or execution. Estimated from the released budget.",
      examples: ["25.5"],
    }),
  }).annotate({
    description:
      "Compound mode only: totals valued in the yield's input token at the latest price per share. Null otherwise, or when the price is unavailable.",
  }),
  accruedThrough: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Rewards are accrued up to this time.",
    format: "date-time",
  }),
  nextPayoutDueAt: Schema.Union([Schema.String, Schema.Null]).annotate({
    format: "date-time",
  }),
  qualification: Schema.Struct({
    status: Schema.suspend(
      (): Schema.Codec<CampaignQualificationStatus> =>
        CampaignQualificationStatus
    ).annotate({
      description:
        "qualified: the counted balance meets the minimum. below_threshold: it does not. not_eligible: the wallet is excluded from payouts.",
    }),
    qualifyingBalance: Schema.String.annotate({
      description:
        "Balance the campaign counts for this wallet, in the yield's input token, as of accruedThrough.",
      examples: ["105.000000"],
    }),
    incentivizedBalance: Schema.String.annotate({
      description:
        "Part of qualifyingBalance that earns campaign rewards after the per-wallet cap. Zero unless status is qualified; lower than qualifyingBalance when the wallet is over the cap.",
      examples: ["100.000000"],
    }),
  }).annotate({
    description:
      "The wallet's qualification state. Null when the counted balance can't be determined yet.",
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
  status: Schema.suspend(
    (): Schema.Codec<HealthStatus> => HealthStatus
  ).annotate({
    description: "The health status of the service",
    examples: ["OK"],
  }),
  timestamp: Schema.String.annotate({
    description: "Timestamp when the health check was performed",
    examples: ["2024-01-15T10:30:00.000Z"],
    format: "date-time",
  }),
}).annotate({ identifier: "HealthStatusDto" });
export type BalancesRequestDto = {
  readonly queries: ReadonlyArray<BalancesQueryDto>;
};
export const BalancesRequestDto = Schema.Struct({
  queries: Schema.Array(BalancesQueryDto)
    .annotate({
      description: "Array of balance queries (maximum 25 queries per request)",
      examples: [
        [
          {
            yieldId: "ethereum-eth-lido-staking",
            address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
            network: "ethereum",
          },
        ],
      ],
    })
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
  manage: Schema.optionalKey(
    Schema.Record(Schema.String, ArgumentSchemaDto).annotate({
      description:
        "Manage action schemas. Each yield supports different ActionTypes (CLAIM_UNSTAKED, CLAIM_REWARDS, etc.). Keys are ActionTypes enum values.",
    })
  ),
  balance: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ArgumentSchemaDto> => ArgumentSchemaDto
    ).annotate({
      description:
        "Arguments for the balances endpoint (e.g., alternative addresses, chain-specific fields)",
    })
  ),
}).annotate({ identifier: "YieldMechanicsArgumentsDto" });
export type RewardRateDto = {
  readonly total: number;
  readonly rateType: string;
  readonly components: ReadonlyArray<RewardDto>;
};
export const RewardRateDto = Schema.Struct({
  total: Schema.Number.annotate({
    description:
      "Estimated underlying integration reward rate across all sources. May include an additional campaign component when an active campaign applies to this project.",
    examples: [6.5],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  rateType: Schema.String.annotate({
    description: "Whether this reward rate is APR or APY",
    examples: ["APR"],
  }),
  components: Schema.Array(RewardDto).annotate({
    description: "Breakdown of reward rates by source",
  }),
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
    ).annotate({ description: "Price per share state metadata" })
  ),
  concentratedLiquidityPoolState: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ConcentratedLiquidityPoolStateDto> =>
        ConcentratedLiquidityPoolStateDto
    ).annotate({ description: "Concentrated liquidity pool state metadata" })
  ),
  capacityState: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<CapacityDto> => CapacityDto).annotate({
      description: "Capacity state metadata",
    })
  ),
  liquidityState: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<LiquidityStateDto> => LiquidityStateDto
    ).annotate({
      description: "Liquidity state (available liquidity, utilization rate)",
    })
  ),
  allocations: Schema.optionalKey(
    Schema.Array(AllocationDto).annotate({
      description:
        "Allocations to underlying strategies for vault yields (e.g., OAV, Morpho). Includes allocation, APY, TVL, and capacity per strategy.",
    })
  ),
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
  name: Schema.String.annotate({
    description: "Provider name",
    examples: ["Morpho"],
  }),
  id: Schema.String.annotate({
    description: "Provider ID",
    examples: ["morpho"],
  }),
  logoURI: Schema.String.annotate({
    description: "Provider logo URI",
    examples: ["https://morpho.xyz/logo.png"],
  }),
  description: Schema.String.annotate({
    description: "Short description of the provider",
    examples: ["A peer-to-peer DeFi lending protocol"],
  }),
  website: Schema.String.annotate({
    description: "Provider website",
    examples: ["https://morpho.xyz"],
  }),
  tvlUsd: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Total TVL across the entire provider in USD",
    examples: ["10,200,000"],
  }),
  type: Schema.Literals(["protocol", "validator_provider"]).annotate({
    description: "Type of provider (protocol or validator provider)",
    examples: ["protocol"],
  }),
  references: Schema.optionalKey(
    Schema.Union([Schema.Array(Schema.String), Schema.Null]).annotate({
      description: "Optional social/media references or audit links",
    })
  ),
  rank: Schema.Number.annotate({
    description: "Provider ranking (lower numbers indicate higher preference)",
    examples: [1],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  preferred: Schema.Boolean.annotate({
    description: "Whether this provider is marked as preferred",
    examples: [true],
  }),
  revshare: Schema.optionalKey(
    Schema.Union([RevShareTiersDto, Schema.Null], { mode: "oneOf" }).annotate({
      description: "Revenue sharing details by tier",
    })
  ),
  uniqueId: Schema.optionalKey(
    Schema.String.annotate({
      description: "Provider ID (deprecated, use `id` instead)",
      examples: ["luganodes"],
    })
  ),
  createdAt: Schema.optionalKey(
    Schema.String.annotate({
      description: "Creation timestamp (deprecated)",
      format: "date-time",
    })
  ),
  updatedAt: Schema.optionalKey(
    Schema.String.annotate({
      description: "Last update timestamp (deprecated)",
      format: "date-time",
    })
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
  kind: Schema.Literals(["instant", "standard"]).annotate({
    description:
      "instant = atomic same-tx, liquidity/limit-bounded; standard = windowed / off-chain settled",
  }),
  cadence: Schema.Literals([
    "continuous",
    "daily_cutoff",
    "periodic",
    "scheduled",
  ]).annotate({ description: "How the path recurs" }),
  status: Schema.Literals(["open", "closed", "settling"]).annotate({
    description: "Live status, refreshed by cron / on-chain read",
  }),
  businessDaysOnly: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "false/omitted = 24/7/365 (instant DeFi paths); true = market days only",
    })
  ),
  cutoffTime: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'For daily_cutoff: local cutoff time orders must be in by, e.g. "16:00"',
      examples: ["16:00"],
    })
  ),
  currentWindow: Schema.optionalKey(
    Schema.Struct({
      opensAt: Schema.String.annotate({
        description: "Window open time (ISO 8601)",
        examples: ["2026-07-21T08:00:00Z"],
      }),
      closesAt: Schema.String.annotate({
        description:
          "Window close / cutoff time (ISO 8601); orders after this roll to nextWindow",
        examples: ["2026-07-27T20:00:00Z"],
      }),
      source: Schema.optionalKey(
        Schema.Literals(["onchain", "api", "config"]).annotate({
          description:
            "Provenance of this window (on-chain read, issuer API, or hardcoded config)",
        })
      ),
    }).annotate({
      description:
        "The window the user is acting into right now (null when continuous)",
    })
  ),
  nextWindow: Schema.optionalKey(
    Schema.Struct({
      opensAt: Schema.String.annotate({
        description: "Window open time (ISO 8601)",
        examples: ["2026-07-21T08:00:00Z"],
      }),
      closesAt: Schema.String.annotate({
        description:
          "Window close / cutoff time (ISO 8601); orders after this roll to nextWindow",
        examples: ["2026-07-27T20:00:00Z"],
      }),
      source: Schema.optionalKey(
        Schema.Literals(["onchain", "api", "config"]).annotate({
          description:
            "Provenance of this window (on-chain read, issuer API, or hardcoded config)",
        })
      ),
    }).annotate({
      description:
        "The next window after the current one closes; what a UI counts down to",
    })
  ),
  settlement: Schema.suspend(
    (): Schema.Codec<SettlementSpecDto> => SettlementSpecDto
  ).annotate({ description: "When the order is actually processed" }),
  accrual: Schema.suspend(
    (): Schema.Codec<AccrualSpecDto> => AccrualSpecDto
  ).annotate({
    description: "When earning starts/stops relative to the order",
  }),
  limits: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<PathLimitsDto> => PathLimitsDto).annotate({
      description:
        "Caps that gate an instant path or an on-demand liquidity pool",
    })
  ),
  fee: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<PathFeeDto> => PathFeeDto).annotate({
      description:
        "Fee this path charges on the amount (e.g. instant redemption fee)",
    })
  ),
}).annotate({ identifier: "SchedulePathDto" });
export type CreateActionDto = {
  readonly yieldId: string;
  readonly address: string;
  readonly arguments?: ActionArgumentsDto;
};
export const CreateActionDto = Schema.Struct({
  yieldId: Schema.String.annotate({
    description: "Yield ID to perform the action on",
    examples: ["ethereum-eth-lido-staking"],
  }),
  address: Schema.String.annotate({
    description: "User wallet address",
    examples: ["0x1234..."],
  }),
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ActionArgumentsDto> => ActionArgumentsDto
    ).annotate({ description: "Arguments for the action" })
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
    | "CANCEL_PENDING";
  readonly passthrough: string;
};
export const CreateManageActionDto = Schema.Struct({
  yieldId: Schema.String.annotate({
    description: "Yield ID to perform the action on",
    examples: ["ethereum-eth-lido-staking"],
  }),
  address: Schema.String.annotate({
    description: "User wallet address",
    examples: ["0x1234..."],
  }),
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ActionArgumentsDto> => ActionArgumentsDto
    ).annotate({ description: "Arguments for the action" })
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
  ]).annotate({
    description: "Pending action type (required for manage actions)",
    examples: ["CLAIM_REWARDS"],
  }),
  passthrough: Schema.String.annotate({
    description:
      "Server-generated passthrough from the balances endpoint (required for manage actions)",
    examples: ["eyJhZGRyZXNzZXMiOnsiYWRkcmVzcyI6ImNvc21vczF5ZXk..."],
  }),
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
  ]).annotate({
    description: "How the issuer KYC flow is delivered",
    examples: ["oauth_redirect"],
  }),
  iframeAllowed: Schema.Boolean.annotate({
    description: "Whether the issuer KYC page may be embedded in an iframe",
  }),
  authorizeUrl: Schema.optionalKey(
    Schema.String.annotate({
      description: "URL of the issuer-hosted KYC page (HTTPS)",
    })
  ),
  notes: Schema.optionalKey(
    Schema.String.annotate({
      description: "Human-readable notes about the KYC requirement",
    })
  ),
  eligibility: KycEligibilityDto,
  requiredForRoutes: Schema.optionalKey(
    Schema.Array(YieldRoute).annotate({
      description:
        "Routes that require issuer identity verification (KYC/KYB). Absent means every route. Covers identity verification only: eligibility (geo, US person, investor tier) applies to every route",
      examples: [["primary"]],
    })
  ),
  selfAttestation: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<SelfAttestationDto> => SelfAttestationDto
    ).annotate({
      description:
        "Issuer-enforced self-attestation the user must complete before entering",
    })
  ),
  mandatoryDisclosureUrl: Schema.optionalKey(
    Schema.String.annotate({
      description: "URL of a regulator-mandated disclosure document (HTTPS)",
    })
  ),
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
  id: Schema.String.annotate({
    description: "Fee configuration identifier",
    examples: ["66f299cd-aaaa-bbbb-cccc-d1f26e3a02db"],
  }),
  default: Schema.Boolean.annotate({
    description:
      "Whether this is the default fee configuration for the integration",
    examples: [true],
  }),
  managementFeeBps: Schema.optionalKey(
    Schema.Union([Schema.Finite, Schema.Null]).annotate({
      description: "Management fee in basis points",
      examples: [100],
    })
  ),
  performanceFeeBps: Schema.optionalKey(
    Schema.Union([Schema.Finite, Schema.Null]).annotate({
      description: "Performance fee in basis points",
      examples: [1000],
    })
  ),
  depositFeeBps: Schema.optionalKey(
    Schema.Union([Schema.Finite, Schema.Null]).annotate({
      description: "Deposit fee in basis points",
      examples: [0],
    })
  ),
  allocatorVaultContractAddress: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Partner allocator vault contract address",
      examples: ["0x80ac24aa929eaf5013f6436cda2a7ba190f5cc0b"],
    })
  ),
  merklRewardsClaiming: Schema.Boolean.annotate({
    description:
      "Whether Yield collects unclaimed Merkl rewards for this allocator vault",
    examples: [true],
  }),
  rewardRate: Schema.suspend(
    (): Schema.Codec<RewardRateDto> => RewardRateDto
  ).annotate({
    description:
      "Base yield reward rate net of this configuration's performance fee. Same shape and decimal scale as the yield rewardRate, without campaign components.",
  }),
  statistics: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldStatisticsDto> => YieldStatisticsDto
    ).annotate({
      description:
        "Partner-scoped metrics for assets that entered through this fee configuration allocator vault",
    })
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
  address: Schema.String.annotate({
    description: "Validator address or ID",
    examples: ["cosmosvaloper1abc..."],
  }),
  name: Schema.optionalKey(
    Schema.String.annotate({
      description: "Validator display name",
      examples: ["Example Validator"],
    })
  ),
  logoURI: Schema.optionalKey(
    Schema.String.annotate({
      description: "Validator logo URI",
      examples: ["https://example.com/logo.png"],
    })
  ),
  website: Schema.optionalKey(
    Schema.String.annotate({
      description: "Link to validator website",
      examples: ["https://example.com"],
    })
  ),
  rewardRate: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<RewardRateDto> => RewardRateDto).annotate({
      description:
        "Detailed reward rate breakdown by source (emissions, MEV, fees, etc.)",
    })
  ),
  provider: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ValidatorProviderDto> => ValidatorProviderDto
    ).annotate({ description: "Provider information for this validator" })
  ),
  commission: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Commission rate charged by validator",
      examples: [0.05],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  tvlUsd: Schema.optionalKey(
    Schema.String.annotate({
      description: "Total value locked with this validator in USD",
      examples: ["18,340,000"],
    })
  ),
  tvl: Schema.optionalKey(
    Schema.String.annotate({
      description: "Total value locked with this validator in native token",
      examples: ["8250.45"],
    })
  ),
  tvlRaw: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Raw total value locked with this validator (full precision)",
      examples: ["8250450000000000000000"],
    })
  ),
  votingPower: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Validator's voting power share (0–1)",
      examples: [0.013],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  preferred: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Whether this validator is flagged as preferred",
      examples: [true],
    })
  ),
  minimumStake: Schema.optionalKey(
    Schema.String.annotate({
      description: "Minimum stake allowed in native token",
      examples: ["1.0"],
    })
  ),
  remainingPossibleStake: Schema.optionalKey(
    Schema.String.annotate({
      description: "Maximum available stake before hitting cap in native token",
      examples: ["285,714.28"],
    })
  ),
  remainingSlots: Schema.optionalKey(
    Schema.Number.annotate({
      description:
        "Number of remaining nominator/delegator slots (for capped chains)",
      examples: [8],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  nominatorCount: Schema.optionalKey(
    Schema.Number.annotate({
      description: "Number of current nominators",
      examples: [321],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  status: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Validator status: active, jailed, deactivating, inactive, full or not_found",
      examples: ["active"],
    })
  ),
  providerId: Schema.optionalKey(
    Schema.String.annotate({
      description: "ID of the provider backing this validator",
      examples: ["provider-1"],
    })
  ),
  subnet: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ValidatorSubnetDto> => ValidatorSubnetDto
    ).annotate({
      description:
        "Subnet metadata when the validator operates within a subnet (Bittensor)",
    })
  ),
}).annotate({ identifier: "ValidatorDto" });
export type SideScheduleDto = {
  readonly paths: ReadonlyArray<SchedulePathDto>;
};
export const SideScheduleDto = Schema.Struct({
  paths: Schema.Array(SchedulePathDto).annotate({
    description:
      "Ways to act on this side (e.g. instant + standard); paths[0] is the default",
  }),
}).annotate({ identifier: "SideScheduleDto" });
export type YieldRequirementsDto = {
  readonly kycRequired: boolean;
  readonly kyc?: KycMetadataDto;
};
export const YieldRequirementsDto = Schema.Struct({
  kycRequired: Schema.Boolean.annotate({
    description: "Whether off-chain KYC is required before transacting",
  }),
  kyc: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<KycMetadataDto> => KycMetadataDto).annotate(
      {
        description:
          "Public KYC criteria for rendering verification UI per opportunity",
      }
    )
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
    | "CANCEL_PENDING";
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
  id: Schema.String.annotate({
    description: "Unique action identifier",
    examples: ["action_123abc"],
  }),
  intent: Schema.Literals(["enter", "manage", "exit"]).annotate({
    description: "High-level action intent",
    examples: ["manage"],
  }),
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
  ]).annotate({
    description: "Specific action type",
    examples: ["CLAIM_REWARDS"],
  }),
  yieldId: Schema.String.annotate({
    description: "Yield ID this action belongs to",
    examples: ["ethereum-eth-lido-staking"],
  }),
  address: Schema.String.annotate({
    description: "User wallet address",
    examples: ["0x1234..."],
  }),
  amount: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Amount involved in the action, in human-readable token units (not the smallest denomination).",
    examples: ["1.0"],
  }),
  amountRaw: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Raw smallest-denomination amount (full precision)",
    examples: ["1000000000000000000"],
  }),
  amountUsd: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "USD value of the amount",
    examples: ["1500.50"],
  }),
  isEncrypted: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "True when the action amount is encrypted (an encrypted amount or batch position handle): amount, amountRaw and amountUsd are null and encryptedAmount holds the handle.",
    })
  ),
  encryptedAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "ERC-7984 handle of this yield's amount. Enter and batched exit: this vault's handle from encryptedLegAmounts (bound to the router), not the submitted encryptedAmount. Instant exit: the submitted encryptedAmount. Cancel: the batch position handle. Set only when isEncrypted is true.",
      examples: [
        "0x5f3a0000000000000000000000000000000000000000000000000000000000c401",
      ],
    })
  ),
  entryReserveEstimate: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Total SOL side-reserve required for enter validation: account rent plus ~0.005 SOL priority-fee buffer. For max native-SOL deposit use balance minus this value; do not also subtract amount. Only returned on the enter action creation response; omitted for exits, manage actions, and action retrieval.",
    })
  ),
  transactions: Schema.Array(TransactionDto).annotate({
    description: "Array of transactions for this action",
  }),
  events: Schema.optionalKey(
    Schema.Array(ActionEventDto).annotate({
      description:
        "Protocol-side events associated with this action, such as a redemption settlement executed by the protocol after the action completed. Omitted when there are none.",
    })
  ),
  outcome: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ConfirmedOutcomeDto> => ConfirmedOutcomeDto
    ).annotate({
      description:
        "On-chain amounts from the action's confirmed enter/exit transaction, relative to the user's wallet. Enter: outgoing is the assets amount of the vault's deposit event, in the vault's own asset token (after any fee-wrapper fee, which is taken before the deposit; a fee charged by the vault itself is included and reflected in the shares), incoming the shares minted. Exit: outgoing is the shares burned, incoming the asset the vault released. Incoming carries status confirmed. Protocol source metadata stays internal. Present only after confirmation for supported yields.",
    })
  ),
  executionPattern: Schema.Literals([
    "synchronous",
    "asynchronous",
    "batch",
  ]).annotate({
    description:
      "Transaction execution pattern - synchronous (submit one by one, wait for each), asynchronous (submit all at once), or batch (single transaction with multiple operations)",
    examples: ["synchronous"],
  }),
  rawArguments: Schema.Struct({
    amount: Schema.optionalKey(
      Schema.String.annotate({
        description:
          'Amount in human-readable token units, not the smallest denomination. For example, "1.500000" for 1.5 USDC (6 decimals) or "0.01" for 0.01 ETH (18 decimals). Precision up to the token\'s decimal places is supported. Mutually exclusive with amountRaw.',
        examples: ["1.500000"],
      })
    ),
    amountRaw: Schema.optionalKey(
      Schema.String.annotate({
        description:
          'Amount in the smallest denomination (wei for ETH, satoshi for BTC, etc.). For example, "1500000" for 1.5 USDC (6 decimals) or "10000000000000000" for 0.01 ETH (18 decimals). Mutually exclusive with amount.',
        examples: ["1000000000000000000"],
      })
    ),
    amounts: Schema.optionalKey(
      Schema.Array(Schema.String).annotate({
        description:
          "Amounts in human-readable token units, not the smallest denomination. Precision up to the token's decimal places is supported.",
        examples: [["1.500000", "2.000000"]],
      })
    ),
    shareAmount: Schema.optionalKey(
      Schema.String.annotate({
        description: "Share amount to withdraw",
        examples: ["1.500000"],
      })
    ),
    shareAmountRaw: Schema.optionalKey(
      Schema.String.annotate({
        description: "Share amount to withdraw in raw decimals",
        examples: ["1500000"],
      })
    ),
    validatorAddress: Schema.optionalKey(
      Schema.String.annotate({
        description: "Validator address for single validator selection",
        examples: ["cosmosvaloper1..."],
      })
    ),
    validatorAddresses: Schema.optionalKey(
      Schema.Array(Schema.String).annotate({
        description: "Multiple validator addresses",
        examples: [["cosmosvaloper1...", "cosmosvaloper2..."]],
      })
    ),
    providerId: Schema.optionalKey(
      Schema.String.annotate({
        description: "Provider ID for Ethereum native staking",
        examples: ["kiln"],
      })
    ),
    duration: Schema.optionalKey(
      Schema.Number.annotate({
        description: "Duration for Avalanche native staking (in seconds)",
        examples: [1209600],
      }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
    ),
    inputToken: Schema.optionalKey(
      Schema.String.annotate({
        description:
          'Token for deposits. Use "0x" for native token or provide the token address. For cross-chain deposits, also provide inputTokenNetwork.',
        examples: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
      })
    ),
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
      ]).annotate({
        description:
          "Network for the input token. Required for cross-chain deposits when the token is on a different network than the vault.",
      })
    ),
    outputToken: Schema.optionalKey(
      Schema.String.annotate({
        description:
          'Token for withdrawals. Use "0x" for native token or provide the token address. For cross-chain withdrawals, also provide outputTokenNetwork.',
        examples: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
      })
    ),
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
      ]).annotate({
        description:
          "Network for the output token. Required for cross-chain withdrawals when the destination is on a different network than the vault.",
      })
    ),
    subnetId: Schema.optionalKey(
      Schema.Number.annotate({
        description: "Subnet ID for Bittensor staking",
        examples: [1],
      }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
    ),
    tronResource: Schema.optionalKey(
      Schema.Literals(["BANDWIDTH", "ENERGY"]).annotate({
        description: "Tron resource type for Tron staking",
      })
    ),
    feeConfigurationId: Schema.optionalKey(
      Schema.String.annotate({
        description: "Fee configuration ID for custom fee settings",
        examples: ["custom-fee-config-1"],
      })
    ),
    cosmosPubKey: Schema.optionalKey(
      Schema.String.annotate({
        description: "Cosmos public key for Cosmos staking",
        examples: ["cosmospub1..."],
      })
    ),
    tezosPubKey: Schema.optionalKey(
      Schema.String.annotate({
        description: "Tezos public key for Tezos staking",
        examples: ["edpk..."],
      })
    ),
    cAddressBech: Schema.optionalKey(
      Schema.String.annotate({
        description: "Avalanche C-chain address",
        examples: ["0x123..."],
      })
    ),
    pAddressBech: Schema.optionalKey(
      Schema.String.annotate({
        description: "Avalanche P-chain address",
        examples: ["P-avax1..."],
      })
    ),
    executionMode: Schema.optionalKey(
      Schema.Literals(["individual", "batched"]).annotate({
        description: "Transaction execution mode",
        examples: ["individual"],
      })
    ),
    route: Schema.optionalKey(
      Schema.suspend((): Schema.Codec<YieldRoute> => YieldRoute).annotate({
        description:
          "Execution route: primary (issuer mint/redeem) or secondary (market swap). Only for yields that list it in their arguments schema. Defaults to primary",
        examples: ["primary"],
      })
    ),
    ledgerWalletApiCompatible: Schema.optionalKey(
      Schema.Boolean.annotate({
        description:
          "Transactions should have Ledger wallet API compatibility for hardware wallet users",
        examples: [true],
      })
    ),
    useMaxAmount: Schema.optionalKey(
      Schema.Boolean.annotate({
        description: "Use max amount for ERC4626 withdraw",
        examples: [true],
      })
    ),
    useInstantExecution: Schema.optionalKey(
      Schema.Boolean.annotate({
        description:
          "Use instant execution for exit (faster but may have fees)",
        examples: [true],
      })
    ),
    useAutoClaim: Schema.optionalKey(
      Schema.Boolean.annotate({
        description:
          "Authorize the redeem operator to auto-claim settled async redemptions (one-time per wallet)",
        examples: [true],
      })
    ),
    skipPrechecks: Schema.optionalKey(
      Schema.Boolean.annotate({
        description: "Skip pre-flight balance and rent checks",
        examples: [false],
      })
    ),
    slippageBps: Schema.optionalKey(
      Schema.Number.annotate({
        description: "Slippage tolerance in basis points (e.g. 50 = 0.50%)",
        examples: [50],
      }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
    ),
    useMaxAllowance: Schema.optionalKey(
      Schema.Boolean.annotate({
        description:
          "When true, ERC20 approval transactions use the maximum allowance (uint256.max) instead of the exact deposit amount. Useful to avoid repeated approval transactions on subsequent deposits.",
        examples: [true],
      })
    ),
    feePayerAddress: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "Fee payer address for gas-sponsored wallets (Solana). When provided, this address is used as the payer for account creation instructions and as the transaction-level fee payer.",
        examples: ["7Qo3awoTH4y5Vui1FQwsncq2arYDzUuivdeWhwgnAvVo"],
      })
    ),
    encryptedAmount: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "ERC-7984 input handle (bytes32) for the transfer amount, encrypted with the Zama SDK for the signing wallet and the token contract. Used by confidential vaults instead of amount.",
        examples: [
          "0x5f3a0000000000000000000000000000000000000000000000000000000000c401",
        ],
      })
    ),
    encryptedAmountProof: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "Input proof returned by the Zama SDK alongside encryptedAmount.",
        examples: ["0x01"],
      })
    ),
    encryptedLegAmounts: Schema.optionalKey(
      Schema.Array(Schema.String).annotate({
        description:
          "One ERC-7984 input handle per router leg, in the order the argument schema lists, encrypted in one bundle for the signing wallet and the router. Unused legs carry an encrypted zero.",
        examples: [
          [
            "0x5f3a0000000000000000000000000000000000000000000000000000000000c401",
          ],
        ],
      })
    ),
    encryptedLegProof: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "Input proof returned by the Zama SDK for the encryptedLegAmounts bundle.",
        examples: ["0x01"],
      })
    ),
    decryptedAmount: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "Cleartext of a publicly decrypted ERC-7984 handle, in base units. Public on-chain once the handle is marked publicly decryptable.",
        examples: ["5000000"],
      })
    ),
    decryptionProof: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "KMS decryption proof returned by the Zama SDK alongside decryptedAmount.",
        examples: ["0x01"],
      })
    ),
    receiverAddress: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "Receiver wallet address: ERC4626 vault flows, or on Solana the address for tokens after an optional post-exit swap",
      })
    ),
    rangeMin: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "Minimum price bound for concentrated liquidity pools (as decimal string). Must be non-negative (can be 0) and less than rangeMax.",
        examples: ["0.0"],
      })
    ),
    rangeMax: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "Maximum price bound for concentrated liquidity pools (as decimal string). Must be positive and greater than rangeMin.",
        examples: ["1.0"],
      })
    ),
    percentage: Schema.optionalKey(
      Schema.Number.annotate({
        description:
          "Percentage of liquidity to exit (0-100). Required for partial exits from liquidity positions.",
        examples: [50],
      })
        .check(Schema.isFinite().annotate({ expected: "a finite number" }))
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
    tokenId: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "NFT token ID for concentrated liquidity positions. Required for exiting specific positions.",
        examples: ["12345"],
      })
    ),
  }).annotate({
    description:
      "Validated and normalized arguments used to construct this action",
  }),
  createdAt: Schema.String.annotate({
    description: "When the action was created",
    format: "date-time",
  }),
  completedAt: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "When the action was completed",
  }),
  status: Schema.Literals([
    "CANCELED",
    "CREATED",
    "WAITING_FOR_NEXT",
    "PROCESSING",
    "FAILED",
    "SUCCESS",
    "STALE",
  ]).annotate({ description: "Current status of the action" }),
}).annotate({ identifier: "ActionDto" });
export type ActionSimulationDto = {
  readonly gas: SimulationGasDto;
  readonly entryReserveEstimate?: string;
  readonly outcome?: OutcomeDto;
};
export const ActionSimulationDto = Schema.Struct({
  gas: Schema.suspend(
    (): Schema.Codec<SimulationGasDto> => SimulationGasDto
  ).annotate({
    description:
      "Estimated gas cost of the action, aggregated and per transaction.",
  }),
  entryReserveEstimate: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Total SOL side-reserve required for enter validation: account rent plus ~0.005 SOL priority-fee buffer. For max native-SOL deposit use balance minus this value; do not also subtract the gas amount. Only returned on enter simulations; omitted for exits and when unavailable.",
    })
  ),
  outcome: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<OutcomeDto> => OutcomeDto).annotate({
      description:
        "Proposed incoming/outgoing token outcome for enter simulations when the yield supports quoting.",
    })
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
  address: Schema.String.annotate({
    description: "User wallet address that owns this balance",
    examples: ["0x1234..."],
  }),
  type: Schema.suspend((): Schema.Codec<BalanceType> => BalanceType).annotate({
    description: "Type of balance",
  }),
  amount: Schema.String.annotate({
    description: "Balance amount in underlying token",
    examples: ["2.625"],
  }),
  amountRaw: Schema.String.annotate({
    description: "Raw balance amount (full precision)",
    examples: ["2625000000000000000"],
  }),
  date: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Date relevant to this balance state",
      examples: ["2025-04-23T08:00:00Z"],
      format: "date-time",
    })
  ),
  feeConfigurationId: Schema.optionalKey(
    Schema.String.annotate({
      description: "Fee configuration ID (if applicable)",
      examples: ["fee-config-1"],
    })
  ),
  pendingActions: Schema.Array(PendingActionDto).annotate({
    description: "Pending actions for this balance",
  }),
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Token used for balance amounts",
  }),
  validator: Schema.optionalKey(
    Schema.Struct({
      address: Schema.String.annotate({
        description: "Validator address or ID",
        examples: ["cosmosvaloper1abc..."],
      }),
      name: Schema.optionalKey(
        Schema.String.annotate({
          description: "Validator display name",
          examples: ["Example Validator"],
        })
      ),
      logoURI: Schema.optionalKey(
        Schema.String.annotate({
          description: "Validator logo URI",
          examples: ["https://example.com/logo.png"],
        })
      ),
      website: Schema.optionalKey(
        Schema.String.annotate({
          description: "Link to validator website",
          examples: ["https://example.com"],
        })
      ),
      rewardRate: Schema.optionalKey(
        Schema.suspend(
          (): Schema.Codec<RewardRateDto> => RewardRateDto
        ).annotate({
          description:
            "Detailed reward rate breakdown by source (emissions, MEV, fees, etc.)",
        })
      ),
      provider: Schema.optionalKey(
        Schema.suspend(
          (): Schema.Codec<ValidatorProviderDto> => ValidatorProviderDto
        ).annotate({ description: "Provider information for this validator" })
      ),
      commission: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Commission rate charged by validator",
          examples: [0.05],
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      tvlUsd: Schema.optionalKey(
        Schema.String.annotate({
          description: "Total value locked with this validator in USD",
          examples: ["18,340,000"],
        })
      ),
      tvl: Schema.optionalKey(
        Schema.String.annotate({
          description: "Total value locked with this validator in native token",
          examples: ["8250.45"],
        })
      ),
      tvlRaw: Schema.optionalKey(
        Schema.String.annotate({
          description:
            "Raw total value locked with this validator (full precision)",
          examples: ["8250450000000000000000"],
        })
      ),
      votingPower: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Validator's voting power share (0–1)",
          examples: [0.013],
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      preferred: Schema.optionalKey(
        Schema.Boolean.annotate({
          description: "Whether this validator is flagged as preferred",
          examples: [true],
        })
      ),
      minimumStake: Schema.optionalKey(
        Schema.String.annotate({
          description: "Minimum stake allowed in native token",
          examples: ["1.0"],
        })
      ),
      remainingPossibleStake: Schema.optionalKey(
        Schema.String.annotate({
          description:
            "Maximum available stake before hitting cap in native token",
          examples: ["285,714.28"],
        })
      ),
      remainingSlots: Schema.optionalKey(
        Schema.Number.annotate({
          description:
            "Number of remaining nominator/delegator slots (for capped chains)",
          examples: [8],
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      nominatorCount: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Number of current nominators",
          examples: [321],
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      status: Schema.optionalKey(
        Schema.String.annotate({
          description:
            "Validator status: active, jailed, deactivating, inactive, full or not_found",
          examples: ["active"],
        })
      ),
      providerId: Schema.optionalKey(
        Schema.String.annotate({
          description: "ID of the provider backing this validator",
          examples: ["provider-1"],
        })
      ),
      subnet: Schema.optionalKey(
        Schema.suspend(
          (): Schema.Codec<ValidatorSubnetDto> => ValidatorSubnetDto
        ).annotate({
          description:
            "Subnet metadata when the validator operates within a subnet (Bittensor)",
        })
      ),
    }).annotate({ description: "Validator information (if applicable)" })
  ),
  validators: Schema.optionalKey(
    Schema.Union([Schema.Array(ValidatorDto), Schema.Null]).annotate({
      description:
        "Multiple validators information (when balance is distributed across multiple validators)",
    })
  ),
  amountUsd: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Null]).annotate({
      description: "Value of the balance in USD",
      examples: ["2,500.00"],
    })
  ),
  isEarning: Schema.Boolean.annotate({
    description: "Whether this balance is currently earning rewards",
    examples: [true],
  }),
  priceRange: Schema.optionalKey(
    Schema.StructWithRest(
      Schema.Struct({ min: Schema.String, max: Schema.String }),
      [
        Schema.Record(
          Schema.String,
          Schema.Json.annotate({ expected: "JSON value" })
        ),
      ]
    ).annotate({
      description:
        "Price range for concentrated liquidity positions in tokens[1]/tokens[0] format",
    })
  ),
  tokenId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "NFT token ID for liquidity positions (e.g., PancakeSwap V3 position NFT ID)",
      examples: ["12345"],
    })
  ),
  shareAmount: Schema.optionalKey(
    Schema.String.annotate({
      description: "Share balance in human-readable format",
      examples: ["1.5"],
    })
  ),
  shareAmountRaw: Schema.optionalKey(
    Schema.String.annotate({
      description: "Share balance in full precision (smallest unit)",
      examples: ["1500000000000000000"],
    })
  ),
  shareToken: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
      description:
        "The share token that shareAmount and shareAmountRaw are denominated in",
    })
  ),
  isEncrypted: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "True when the position is confidential: amount, amountRaw and shareAmount are empty, amountUsd is null, and shareAmountRaw holds the ERC-7984 ciphertext handle. Decrypt it client-side with the Zama SDK.",
    })
  ),
  campaignId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Campaign that this locked reward balance belongs to. Use it with /v1/campaigns/{campaignId}/payouts.",
      format: "uuid",
    })
  ),
}).annotate({ identifier: "BalanceDto" });
export type InvestmentScheduleDto = {
  readonly timezone: string;
  readonly subscription: SideScheduleDto;
  readonly redemption: SideScheduleDto;
  readonly notes?: string;
};
export const InvestmentScheduleDto = Schema.Struct({
  timezone: Schema.String.annotate({
    description:
      "Issuer operating timezone (IANA); cutoff times and business days resolve against this",
    examples: ["America/New_York"],
  }),
  subscription: Schema.suspend(
    (): Schema.Codec<SideScheduleDto> => SideScheduleDto
  ).annotate({ description: "Subscription (enter) side" }),
  redemption: Schema.suspend(
    (): Schema.Codec<SideScheduleDto> => SideScheduleDto
  ).annotate({ description: "Redemption (exit) side" }),
  notes: Schema.optionalKey(
    Schema.String.annotate({
      description: "Free-form footnotes from the issuer",
    })
  ),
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
  type: Schema.suspend((): Schema.Codec<YieldType> => YieldType).annotate({
    description:
      "Type of yield mechanism (staking, restaking, LP, vault, etc.)",
  }),
  requiresValidatorSelection: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Indicates whether this yield requires validator selection",
      examples: [true],
    })
  ),
  rewardSchedule: Schema.suspend(
    (): Schema.Codec<RewardSchedule> => RewardSchedule
  ).annotate({
    description:
      "How often rewards are distributed (e.g. continuously, epoch-based)",
  }),
  rewardClaiming: Schema.suspend(
    (): Schema.Codec<RewardClaiming> => RewardClaiming
  ).annotate({
    description: "How rewards are claimed: auto, manual, or mixed",
  }),
  gasFeeToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Token used for gas fees (typically native)",
  }),
  lockupPeriod: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto).annotate({
      description: "Lockup period - minimum time before exit can be initiated",
    })
  ),
  cooldownPeriod: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto).annotate({
      description: "Cooldown period required before exit is allowed",
    })
  ),
  warmupPeriod: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TimePeriodDto> => TimePeriodDto).annotate({
      description: "Warmup period before rewards start accruing",
    })
  ),
  fee: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldFeeDto> => YieldFeeDto).annotate({
      description:
        "Fees charged to the user for this yield (e.g., deposit, management, performance).",
    })
  ),
  entryLimits: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldEntryLimitsDto> => YieldEntryLimitsDto
    ).annotate({ description: "Entry amount limits for this yield" })
  ),
  requirements: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldRequirementsDto> => YieldRequirementsDto
    ).annotate({ description: "Access requirements (e.g. KYC) for this yield" })
  ),
  supportsLedgerWalletApi: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Supports Ledger Wallet API (connect via Ledger Live)",
    })
  ),
  extraTransactionFormatsSupported: Schema.optionalKey(
    Schema.Array(Schema.Literals(["raw", "default"])).annotate({
      description:
        "Additional transaction formats supported (e.g. safe, batch)",
    })
  ),
  arguments: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldMechanicsArgumentsDto> => YieldMechanicsArgumentsDto
    ).annotate({
      description:
        "Arguments required for each action (enter, exit, manage, etc.)",
    })
  ),
  possibleFeeTakingMechanisms: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<PossibleFeeTakingMechanismsDto> =>
        PossibleFeeTakingMechanismsDto
    ).annotate({
      description:
        "Possible fee-taking mechanisms for the user or integrator (i.e., what fees the user/integrator can potentially earn from this yield).",
    })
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
  yieldId: Schema.String.annotate({
    description: "Unique identifier of the yield",
    examples: ["ethereum-eth-lido-staking"],
  }),
  balances: Schema.Array(BalanceDto).annotate({
    description: "List of balances for this yield",
  }),
  outputTokenBalance: Schema.optionalKey(
    Schema.Struct({
      address: Schema.String.annotate({
        description: "User wallet address that owns this balance",
        examples: ["0x1234..."],
      }),
      type: Schema.suspend(
        (): Schema.Codec<BalanceType> => BalanceType
      ).annotate({ description: "Type of balance" }),
      amount: Schema.String.annotate({
        description: "Balance amount in underlying token",
        examples: ["2.625"],
      }),
      amountRaw: Schema.String.annotate({
        description: "Raw balance amount (full precision)",
        examples: ["2625000000000000000"],
      }),
      date: Schema.optionalKey(
        Schema.Union([Schema.String, Schema.Null]).annotate({
          description: "Date relevant to this balance state",
          examples: ["2025-04-23T08:00:00Z"],
          format: "date-time",
        })
      ),
      feeConfigurationId: Schema.optionalKey(
        Schema.String.annotate({
          description: "Fee configuration ID (if applicable)",
          examples: ["fee-config-1"],
        })
      ),
      pendingActions: Schema.Array(PendingActionDto).annotate({
        description: "Pending actions for this balance",
      }),
      token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
        description: "Token used for balance amounts",
      }),
      validator: Schema.optionalKey(
        Schema.Struct({
          address: Schema.String.annotate({
            description: "Validator address or ID",
            examples: ["cosmosvaloper1abc..."],
          }),
          name: Schema.optionalKey(
            Schema.String.annotate({
              description: "Validator display name",
              examples: ["Example Validator"],
            })
          ),
          logoURI: Schema.optionalKey(
            Schema.String.annotate({
              description: "Validator logo URI",
              examples: ["https://example.com/logo.png"],
            })
          ),
          website: Schema.optionalKey(
            Schema.String.annotate({
              description: "Link to validator website",
              examples: ["https://example.com"],
            })
          ),
          rewardRate: Schema.optionalKey(
            Schema.suspend(
              (): Schema.Codec<RewardRateDto> => RewardRateDto
            ).annotate({
              description:
                "Detailed reward rate breakdown by source (emissions, MEV, fees, etc.)",
            })
          ),
          provider: Schema.optionalKey(
            Schema.suspend(
              (): Schema.Codec<ValidatorProviderDto> => ValidatorProviderDto
            ).annotate({
              description: "Provider information for this validator",
            })
          ),
          commission: Schema.optionalKey(
            Schema.Number.annotate({
              description: "Commission rate charged by validator",
              examples: [0.05],
            }).check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          tvlUsd: Schema.optionalKey(
            Schema.String.annotate({
              description: "Total value locked with this validator in USD",
              examples: ["18,340,000"],
            })
          ),
          tvl: Schema.optionalKey(
            Schema.String.annotate({
              description:
                "Total value locked with this validator in native token",
              examples: ["8250.45"],
            })
          ),
          tvlRaw: Schema.optionalKey(
            Schema.String.annotate({
              description:
                "Raw total value locked with this validator (full precision)",
              examples: ["8250450000000000000000"],
            })
          ),
          votingPower: Schema.optionalKey(
            Schema.Number.annotate({
              description: "Validator's voting power share (0–1)",
              examples: [0.013],
            }).check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          preferred: Schema.optionalKey(
            Schema.Boolean.annotate({
              description: "Whether this validator is flagged as preferred",
              examples: [true],
            })
          ),
          minimumStake: Schema.optionalKey(
            Schema.String.annotate({
              description: "Minimum stake allowed in native token",
              examples: ["1.0"],
            })
          ),
          remainingPossibleStake: Schema.optionalKey(
            Schema.String.annotate({
              description:
                "Maximum available stake before hitting cap in native token",
              examples: ["285,714.28"],
            })
          ),
          remainingSlots: Schema.optionalKey(
            Schema.Number.annotate({
              description:
                "Number of remaining nominator/delegator slots (for capped chains)",
              examples: [8],
            }).check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          nominatorCount: Schema.optionalKey(
            Schema.Number.annotate({
              description: "Number of current nominators",
              examples: [321],
            }).check(
              Schema.isFinite().annotate({ expected: "a finite number" })
            )
          ),
          status: Schema.optionalKey(
            Schema.String.annotate({
              description:
                "Validator status: active, jailed, deactivating, inactive, full or not_found",
              examples: ["active"],
            })
          ),
          providerId: Schema.optionalKey(
            Schema.String.annotate({
              description: "ID of the provider backing this validator",
              examples: ["provider-1"],
            })
          ),
          subnet: Schema.optionalKey(
            Schema.suspend(
              (): Schema.Codec<ValidatorSubnetDto> => ValidatorSubnetDto
            ).annotate({
              description:
                "Subnet metadata when the validator operates within a subnet (Bittensor)",
            })
          ),
        }).annotate({ description: "Validator information (if applicable)" })
      ),
      validators: Schema.optionalKey(
        Schema.Union([Schema.Array(ValidatorDto), Schema.Null]).annotate({
          description:
            "Multiple validators information (when balance is distributed across multiple validators)",
        })
      ),
      amountUsd: Schema.optionalKey(
        Schema.Union([Schema.String, Schema.Null]).annotate({
          description: "Value of the balance in USD",
          examples: ["2,500.00"],
        })
      ),
      isEarning: Schema.Boolean.annotate({
        description: "Whether this balance is currently earning rewards",
        examples: [true],
      }),
      priceRange: Schema.optionalKey(
        Schema.StructWithRest(
          Schema.Struct({ min: Schema.String, max: Schema.String }),
          [
            Schema.Record(
              Schema.String,
              Schema.Json.annotate({ expected: "JSON value" })
            ),
          ]
        ).annotate({
          description:
            "Price range for concentrated liquidity positions in tokens[1]/tokens[0] format",
        })
      ),
      tokenId: Schema.optionalKey(
        Schema.String.annotate({
          description:
            "NFT token ID for liquidity positions (e.g., PancakeSwap V3 position NFT ID)",
          examples: ["12345"],
        })
      ),
      shareAmount: Schema.optionalKey(
        Schema.String.annotate({
          description: "Share balance in human-readable format",
          examples: ["1.5"],
        })
      ),
      shareAmountRaw: Schema.optionalKey(
        Schema.String.annotate({
          description: "Share balance in full precision (smallest unit)",
          examples: ["1500000000000000000"],
        })
      ),
      shareToken: Schema.optionalKey(
        Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
          description:
            "The share token that shareAmount and shareAmountRaw are denominated in",
        })
      ),
      isEncrypted: Schema.optionalKey(
        Schema.Boolean.annotate({
          description:
            "True when the position is confidential: amount, amountRaw and shareAmount are empty, amountUsd is null, and shareAmountRaw holds the ERC-7984 ciphertext handle. Decrypt it client-side with the Zama SDK.",
        })
      ),
      campaignId: Schema.optionalKey(
        Schema.String.annotate({
          description:
            "Campaign that this locked reward balance belongs to. Use it with /v1/campaigns/{campaignId}/payouts.",
          format: "uuid",
        })
      ),
    }).annotate({ description: "Balance for the output token" })
  ),
  rewardRate: Schema.optionalKey(
    Schema.Struct({
      total: Schema.Number.annotate({
        description:
          "Estimated underlying integration reward rate across all sources. May include an additional campaign component when an active campaign applies to this project.",
        examples: [6.5],
      }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
      rateType: Schema.String.annotate({
        description: "Whether this reward rate is APR or APY",
        examples: ["APR"],
      }),
      components: Schema.Array(RewardDto).annotate({
        description: "Breakdown of reward rates by source",
      }),
    }).annotate({
      description:
        "Personalized reward rate breakdown for this balance position",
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
  id: Schema.String.annotate({
    description: "Unique identifier for this yield opportunity",
    examples: ["ethereum-eth-lido-staking"],
  }),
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
  ]).annotate({ description: "Network this yield opportunity is on" }),
  chainId: Schema.optionalKey(
    Schema.String.annotate({
      description: "EVM chain ID for this network (only for EVM networks)",
      examples: ["1"],
    })
  ),
  inputTokens: Schema.Array(TokenDto).annotate({
    description: "Accepted input tokens (auto-converted as needed)",
  }),
  outputToken: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
      description: "Token received from the protocol",
    })
  ),
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Canonical deposit token - used for balances",
  }),
  tokens: Schema.Array(TokenDto).annotate({
    description: "Canonical deposit tokens - used for balances",
  }),
  rewardRate: Schema.suspend(
    (): Schema.Codec<RewardRateDto> => RewardRateDto
  ).annotate({
    description: "Total effective yield broken down by source and token.",
  }),
  feeConfigurations: Schema.optionalKey(
    Schema.Array(YieldFeeConfigurationDto).annotate({
      description:
        "Live partner fee configurations for this yield. Allocator-vault statistics are included only when the configuration has an allocator vault. Solana performance-fee configurations are included without that address.",
    })
  ),
  statistics: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldStatisticsDto> => YieldStatisticsDto
    ).annotate({
      description:
        "Underlying yield opportunity metrics (protocol-level TVL and base-vault holder counts). For partner-scoped metrics, see feeConfigurations.",
    })
  ),
  risk: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<YieldRiskSummaryDto> => YieldRiskSummaryDto
    ).annotate({
      description: "Top-level provider risk ratings for this yield.",
    })
  ),
  status: Schema.suspend(
    (): Schema.Codec<YieldStatusDto> => YieldStatusDto
  ).annotate({
    description: "Current availability of user actions like enter, exit, claim",
  }),
  metadata: Schema.suspend(
    (): Schema.Codec<YieldMetadataDto> => YieldMetadataDto
  ).annotate({
    description:
      "Descriptive metadata including name, logo, description, and documentation",
  }),
  mechanics: Schema.suspend(
    (): Schema.Codec<YieldMechanicsDto> => YieldMechanicsDto
  ).annotate({
    description:
      "Operational mechanics including constraints, fees, and capabilities",
  }),
  providerId: Schema.String.annotate({
    description: "The provider ID this yield belongs to",
    examples: ["lido"],
  }),
  prime: Schema.Boolean.annotate({
    description:
      "Whether this yield meets the Prime quality criteria. Evaluated globally by a scheduled job, so the value is the same for every consumer. Use `?prime=true` to filter the catalog to Prime yields only. Prime is true only when a yield passes every applicable v1 gate: (1) TVL — at least $100M, reduced to $50M for staking, liquid-staking, restaking and real-world-asset yields; (2) Risk — the provider risk grade is no worse than B, enforced only for providers that report a letter grade (missing or numeric-only ratings skip this gate); (3) APY outlier (vault and lending yields only) — the spot rate is between 0% and 40% and within 3x of the yield’s own 30-day trailing average.",
    examples: [false],
  }),
  curator: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<CuratorDto> => CuratorDto).annotate({
      description: "Curator information for the yield (if applicable)",
    })
  ),
  tags: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description: "Optional tags for filtering or categorization",
      examples: [["restaking", "ETH", "LST"]],
    })
  ),
  state: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<YieldStateDto> => YieldStateDto).annotate({
      description:
        "Dynamic, real-time protocol-level state values that affect entering or exiting a yield (e.g., pool price, capacity, price per share, liquidity, queue depth)",
    })
  ),
  investmentSchedule: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<InvestmentScheduleDto> => InvestmentScheduleDto
    ).annotate({
      description:
        "Deposit/redemption schedule for fund-style RWAs: subscription and redemption sides, each a list of paths (cadence, window, settlement, accrual, limits). Additive to cooldownPeriod/status. Static rules are merged with cron-hydrated live fields (status, windows, concrete dates).",
    })
  ),
  executionContracts: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ExecutionContractsDto> => ExecutionContractsDto
    ).annotate({
      description:
        "Per-action set of on-chain contract addresses that transactions may target (tx.to). Used by policy-enforced custody providers to whitelist execution destinations.",
    })
  ),
}).annotate({ identifier: "YieldDto" });
export type BalancesResponseDto = {
  readonly items: ReadonlyArray<YieldBalancesDto>;
  readonly errors: ReadonlyArray<YieldErrorDto>;
};
export const BalancesResponseDto = Schema.Struct({
  items: Schema.Array(YieldBalancesDto).annotate({
    description: "Successful yield balance results",
  }),
  errors: Schema.Array(YieldErrorDto).annotate({
    description: "Errors encountered while fetching balances",
  }),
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20, examples: [20] })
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
  chainId: Schema.optionalKey(Schema.String.annotate({ examples: ["1"] })),
  networks: Schema.optionalKey(Schema.String),
  yieldId: Schema.optionalKey(
    Schema.String.annotate({
      examples: ["optimism-usdt-aave-v3-lending"],
    }).check(
      Schema.isMaxCodePoints(200).annotate({
        expected: "a string with at most 200 code points",
      })
    )
  ),
  yieldIds: Schema.optionalKey(
    Schema.Array(Schema.String)
      .annotate({ examples: [["optimism-usdt-aave-v3-lending"]] })
      .check(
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
  hasCooldownPeriod: Schema.optionalKey(
    Schema.Boolean.annotate({ examples: [true] })
  ),
  hasWarmupPeriod: Schema.optionalKey(
    Schema.Boolean.annotate({ examples: [true] })
  ),
  token: Schema.optionalKey(Schema.String),
  inputToken: Schema.optionalKey(Schema.String),
  inputTokens: Schema.optionalKey(Schema.Array(Schema.String)),
  provider: Schema.optionalKey(Schema.String),
  providers: Schema.optionalKey(Schema.Array(Schema.String)),
  search: Schema.optionalKey(Schema.String),
  prime: Schema.optionalKey(Schema.Boolean.annotate({ examples: [true] })),
  testnet: Schema.optionalKey(Schema.Boolean.annotate({ examples: [true] })),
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
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  items: Schema.optionalKey(Schema.Never),
});
export type YieldsControllerGetYields400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYields400 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type YieldsControllerGetYieldRewardsSummaryParams = {
  readonly address: string;
  readonly feeConfigurationId?: string;
};
export const YieldsControllerGetYieldRewardsSummaryParams = Schema.Struct({
  address: Schema.String.annotate({
    examples: ["0x742d35cc6634c0532925a3b844bc454e4438f44e"],
  }),
  feeConfigurationId: Schema.optionalKey(
    Schema.String.annotate({
      examples: ["66f299cd-aaaa-bbbb-cccc-d1f26e3a02db"],
    })
  ),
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  from: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2025-01-01T00:00:00Z"] })
  ),
  to: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2025-07-10T00:00:00Z"] })
  ),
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  from: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2025-01-01T00:00:00Z"] })
  ),
  to: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2025-07-10T00:00:00Z"] })
  ),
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
  feeConfigurationId: Schema.optionalKey(
    Schema.String.annotate({
      examples: ["66f299cd-aaaa-bbbb-cccc-d1f26e3a02db"],
    })
  ),
});
export type YieldsControllerGetYieldTvlHistory200 = TvlHistoryResponseDto;
export const YieldsControllerGetYieldTvlHistory200 = TvlHistoryResponseDto;
export type YieldsControllerGetYieldTvlHistory400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldTvlHistory400 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20, examples: [20] })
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
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  items: Schema.optionalKey(Schema.Never),
});
export type YieldsControllerGetYieldValidators400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const YieldsControllerGetYieldValidators400 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20, examples: [20] })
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
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  items: Schema.optionalKey(Schema.Never),
});
export type CampaignsControllerGetProjectCampaigns400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetProjectCampaigns400 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});
export type CampaignsControllerGetCampaignRewardsParams = {
  readonly address: string;
  readonly yieldId?: string;
};
export const CampaignsControllerGetCampaignRewardsParams = Schema.Struct({
  address: Schema.String.annotate({ examples: ["0x1234..."] }),
  yieldId: Schema.optionalKey(
    Schema.String.annotate({ examples: ["solana-kamino-usdc-a1usdzqd-vault"] })
  ),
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20, examples: [20] })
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
  address: Schema.String.annotate({ examples: ["0x1234..."] }),
});
export type CampaignsControllerGetCampaignPayouts200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const CampaignsControllerGetCampaignPayouts200 = Schema.Struct({
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  items: Schema.optionalKey(Schema.Never),
});
export type CampaignsControllerGetCampaignPayouts400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const CampaignsControllerGetCampaignPayouts400 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    | "CANCEL_PENDING";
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
  readonly includeExternalCancellations?: boolean;
};
export const ActionsControllerGetActionsParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20, examples: [20] })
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
  address: Schema.String.annotate({
    examples: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
  }),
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
    ])
  ),
  yieldId: Schema.optionalKey(
    Schema.String.annotate({ examples: ["ethereum-eth-lido-staking"] })
  ),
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
  pendingExternal: Schema.optionalKey(
    Schema.Boolean.annotate({ examples: [true] })
  ),
  includeExternalCancellations: Schema.optionalKey(Schema.Boolean),
});
export type ActionsControllerGetActions200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export const ActionsControllerGetActions200 = Schema.Struct({
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/actions/enter"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Exception message: usually the error class name for typed errors, otherwise free text; 'Bad Request Exception' on validation failures (constraints are in validation.message). Not a stable discriminator.",
      examples: ["MissingArgumentsError"],
    })
  ),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(
        Schema.String.annotate({
          description: "Display text; wording may change.",
          examples: ["Confidential vaults take encrypted amounts only."],
        })
      ),
      arguments: Schema.optionalKey(
        Schema.String.annotate({
          examples: ["encryptedAmount, encryptedAmountProof"],
        })
      ),
      retryAfter: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Seconds to wait before retrying.",
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      error: Schema.optionalKey(
        Schema.String.annotate({ examples: ["Bad Request"] })
      ),
    }).annotate({
      description:
        "Allow-listed fields from the error, on any 400 except validation failures.",
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [
            ["encryptedAmount must be a 0x-prefixed 32-byte hex handle"],
          ],
        })
      ),
    }).annotate({
      description: "Request validation failures only, instead of details.",
    })
  ),
});
export type ActionsControllerGetActions401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerGetActions401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/actions/enter"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Exception message: usually the error class name for typed errors, otherwise free text; 'Bad Request Exception' on validation failures (constraints are in validation.message). Not a stable discriminator.",
      examples: ["MissingArgumentsError"],
    })
  ),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(
        Schema.String.annotate({
          description: "Display text; wording may change.",
          examples: ["Confidential vaults take encrypted amounts only."],
        })
      ),
      arguments: Schema.optionalKey(
        Schema.String.annotate({
          examples: ["encryptedAmount, encryptedAmountProof"],
        })
      ),
      retryAfter: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Seconds to wait before retrying.",
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      error: Schema.optionalKey(
        Schema.String.annotate({ examples: ["Bad Request"] })
      ),
    }).annotate({
      description:
        "Allow-listed fields from the error, on any 400 except validation failures.",
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [
            ["encryptedAmount must be a 0x-prefixed 32-byte hex handle"],
          ],
        })
      ),
    }).annotate({
      description: "Request validation failures only, instead of details.",
    })
  ),
});
export type ActionsControllerGetAction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerGetAction401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/actions/enter"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Exception message: usually the error class name for typed errors, otherwise free text; 'Bad Request Exception' on validation failures (constraints are in validation.message). Not a stable discriminator.",
      examples: ["MissingArgumentsError"],
    })
  ),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(
        Schema.String.annotate({
          description: "Display text; wording may change.",
          examples: ["Confidential vaults take encrypted amounts only."],
        })
      ),
      arguments: Schema.optionalKey(
        Schema.String.annotate({
          examples: ["encryptedAmount, encryptedAmountProof"],
        })
      ),
      retryAfter: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Seconds to wait before retrying.",
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      error: Schema.optionalKey(
        Schema.String.annotate({ examples: ["Bad Request"] })
      ),
    }).annotate({
      description:
        "Allow-listed fields from the error, on any 400 except validation failures.",
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [
            ["encryptedAmount must be a 0x-prefixed 32-byte hex handle"],
          ],
        })
      ),
    }).annotate({
      description: "Request validation failures only, instead of details.",
    })
  ),
});
export type ActionsControllerEnterYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerEnterYield401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Access denied from US (US-CA)"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Forbidden"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [403] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/actions/enter"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Exception message: usually the error class name for typed errors, otherwise free text; 'Bad Request Exception' on validation failures (constraints are in validation.message). Not a stable discriminator.",
      examples: ["MissingArgumentsError"],
    })
  ),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(
        Schema.String.annotate({
          description: "Display text; wording may change.",
          examples: ["Confidential vaults take encrypted amounts only."],
        })
      ),
      arguments: Schema.optionalKey(
        Schema.String.annotate({
          examples: ["encryptedAmount, encryptedAmountProof"],
        })
      ),
      retryAfter: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Seconds to wait before retrying.",
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      error: Schema.optionalKey(
        Schema.String.annotate({ examples: ["Bad Request"] })
      ),
    }).annotate({
      description:
        "Allow-listed fields from the error, on any 400 except validation failures.",
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [
            ["encryptedAmount must be a 0x-prefixed 32-byte hex handle"],
          ],
        })
      ),
    }).annotate({
      description: "Request validation failures only, instead of details.",
    })
  ),
});
export type ActionsControllerExitYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerExitYield401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Access denied from US (US-CA)"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Forbidden"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [403] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/actions/enter"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Exception message: usually the error class name for typed errors, otherwise free text; 'Bad Request Exception' on validation failures (constraints are in validation.message). Not a stable discriminator.",
      examples: ["MissingArgumentsError"],
    })
  ),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(
        Schema.String.annotate({
          description: "Display text; wording may change.",
          examples: ["Confidential vaults take encrypted amounts only."],
        })
      ),
      arguments: Schema.optionalKey(
        Schema.String.annotate({
          examples: ["encryptedAmount, encryptedAmountProof"],
        })
      ),
      retryAfter: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Seconds to wait before retrying.",
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      error: Schema.optionalKey(
        Schema.String.annotate({ examples: ["Bad Request"] })
      ),
    }).annotate({
      description:
        "Allow-listed fields from the error, on any 400 except validation failures.",
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [
            ["encryptedAmount must be a 0x-prefixed 32-byte hex handle"],
          ],
        })
      ),
    }).annotate({
      description: "Request validation failures only, instead of details.",
    })
  ),
});
export type ActionsControllerSimulateEnter401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateEnter401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Access denied from US (US-CA)"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Forbidden"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [403] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/actions/enter"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Exception message: usually the error class name for typed errors, otherwise free text; 'Bad Request Exception' on validation failures (constraints are in validation.message). Not a stable discriminator.",
      examples: ["MissingArgumentsError"],
    })
  ),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(
        Schema.String.annotate({
          description: "Display text; wording may change.",
          examples: ["Confidential vaults take encrypted amounts only."],
        })
      ),
      arguments: Schema.optionalKey(
        Schema.String.annotate({
          examples: ["encryptedAmount, encryptedAmountProof"],
        })
      ),
      retryAfter: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Seconds to wait before retrying.",
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      error: Schema.optionalKey(
        Schema.String.annotate({ examples: ["Bad Request"] })
      ),
    }).annotate({
      description:
        "Allow-listed fields from the error, on any 400 except validation failures.",
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [
            ["encryptedAmount must be a 0x-prefixed 32-byte hex handle"],
          ],
        })
      ),
    }).annotate({
      description: "Request validation failures only, instead of details.",
    })
  ),
});
export type ActionsControllerSimulateExit401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerSimulateExit401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Access denied from US (US-CA)"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Forbidden"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [403] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/actions/enter"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Exception message: usually the error class name for typed errors, otherwise free text; 'Bad Request Exception' on validation failures (constraints are in validation.message). Not a stable discriminator.",
      examples: ["MissingArgumentsError"],
    })
  ),
  details: Schema.optionalKey(
    Schema.Struct({
      reason: Schema.optionalKey(
        Schema.String.annotate({
          description: "Display text; wording may change.",
          examples: ["Confidential vaults take encrypted amounts only."],
        })
      ),
      arguments: Schema.optionalKey(
        Schema.String.annotate({
          examples: ["encryptedAmount, encryptedAmountProof"],
        })
      ),
      retryAfter: Schema.optionalKey(
        Schema.Number.annotate({
          description: "Seconds to wait before retrying.",
        }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
      ),
      error: Schema.optionalKey(
        Schema.String.annotate({ examples: ["Bad Request"] })
      ),
    }).annotate({
      description:
        "Allow-listed fields from the error, on any 400 except validation failures.",
    })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [
            ["encryptedAmount must be a 0x-prefixed 32-byte hex handle"],
          ],
        })
      ),
    }).annotate({
      description: "Request validation failures only, instead of details.",
    })
  ),
});
export type ActionsControllerManageYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ActionsControllerManageYield401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Access denied from US (US-CA)"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Forbidden"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [403] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
    message: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Validation failed"] })
    ),
    error: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Bad Request"] })
    ),
    statusCode: Schema.optionalKey(
      Schema.Number.annotate({ examples: [400] }).check(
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
    message: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Invalid API key"] })
    ),
    error: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Unauthorized"] })
    ),
    statusCode: Schema.optionalKey(
      Schema.Number.annotate({ examples: [401] }).check(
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
    message: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Rate limit exceeded"] })
    ),
    error: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Too Many Requests"] })
    ),
    statusCode: Schema.optionalKey(
      Schema.Number.annotate({ examples: [429] }).check(
        Schema.isFinite().annotate({ expected: "a finite number" })
      )
    ),
    retryAfter: Schema.optionalKey(
      Schema.Number.annotate({ examples: [30] }).check(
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
    message: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Internal server error"] })
    ),
    error: Schema.optionalKey(
      Schema.String.annotate({ examples: ["Internal Server Error"] })
    ),
    statusCode: Schema.optionalKey(
      Schema.Number.annotate({ examples: [500] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Validation failed"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [400] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal Server Error"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [500] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
    Schema.Number.annotate({ examples: [500] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/networks"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
});
export type ProvidersControllerGetProvidersParams = {
  readonly offset?: number;
  readonly limit?: number;
};
export const ProvidersControllerGetProvidersParams = Schema.Struct({
  offset: Schema.optionalKey(
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 20, examples: [20] })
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
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [20],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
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
    Schema.Number.annotate({ examples: [400] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/providers?limit=500"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Bad Request Exception"] })
  ),
  validation: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(
        Schema.Array(Schema.String).annotate({
          examples: [["limit must not be greater than 100"]],
        })
      ),
    })
  ),
});
export type ProvidersControllerGetProviders401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export const ProvidersControllerGetProviders401 = Schema.Struct({
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Invalid API key"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Unauthorized"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [401] }).check(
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
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Rate limit exceeded"] })
  ),
  error: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Too Many Requests"] })
  ),
  statusCode: Schema.optionalKey(
    Schema.Number.annotate({ examples: [429] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  retryAfter: Schema.optionalKey(
    Schema.Number.annotate({ examples: [30] }).check(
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
    Schema.Number.annotate({ examples: [500] }).check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  timestamp: Schema.optionalKey(
    Schema.String.annotate({ examples: ["2026-11-02T10:00:00.000Z"] })
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({ examples: ["/v1/providers"] })
  ),
  message: Schema.optionalKey(
    Schema.String.annotate({ examples: ["Internal server error"] })
  ),
});
export type HealthControllerHealth200 = HealthStatusDto;
export const HealthControllerHealth200 = HealthStatusDto;
