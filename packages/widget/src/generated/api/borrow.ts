// @ts-nocheck
import * as Schema from "effect/Schema";

export type IntegrationMetadataDto = {
  readonly description: string;
  readonly externalLink: string;
  readonly logoURI: string;
};

export const IntegrationMetadataDto = Schema.Struct({
  description: Schema.String,
  externalLink: Schema.String,
  logoURI: Schema.String,
}).annotate({ identifier: "IntegrationMetadataDto" });

export type ArgumentSchemaDto = {
  readonly type?: string;
  readonly properties?: { readonly [x: string]: Schema.Json };
  readonly required?: globalThis.ReadonlyArray<string>;
  readonly additionalProperties?: Schema.Json;
  readonly items?: { readonly [x: string]: Schema.Json };
  readonly enum?: globalThis.ReadonlyArray<string>;
  readonly default?: Schema.Json;
  readonly notes?: string;
};

export const ArgumentSchemaDto = Schema.Struct({
  type: Schema.optionalKey(Schema.String),
  properties: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Json.annotate({ expected: "JSON value" })
    )
  ),
  required: Schema.optionalKey(Schema.Array(Schema.String)),
  additionalProperties: Schema.optionalKey(
    Schema.Json.annotate({ expected: "JSON value" })
  ),
  items: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Json.annotate({ expected: "JSON value" })
    )
  ),
  enum: Schema.optionalKey(Schema.Array(Schema.String)),
  default: Schema.optionalKey(Schema.Json.annotate({ expected: "JSON value" })),
  notes: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "ArgumentSchemaDto" });

export type ActionDefinitionDto = {
  readonly id:
    | "supply"
    | "borrow"
    | "repay"
    | "withdraw"
    | "enableCollateral"
    | "disableCollateral"
    | "supplyAndBorrow";
  readonly label: string;
  readonly schema: ArgumentSchemaDto;
};

export const ActionDefinitionDto = Schema.Struct({
  id: Schema.Literals([
    "supply",
    "borrow",
    "repay",
    "withdraw",
    "enableCollateral",
    "disableCollateral",
    "supplyAndBorrow",
  ]),
  label: Schema.String,
  schema: Schema.suspend(
    (): Schema.Codec<ArgumentSchemaDto> => ArgumentSchemaDto
  ),
}).annotate({ identifier: "ActionDefinitionDto" });

export type IntegrationDto = {
  readonly id: string;
  readonly providerId: string;
  readonly name: string;
  readonly networks: globalThis.ReadonlyArray<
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
    | "hyperliquid"
  >;
  readonly metadata: IntegrationMetadataDto;
  readonly actions: globalThis.ReadonlyArray<ActionDefinitionDto>;
};

export const IntegrationDto = Schema.Struct({
  id: Schema.String,
  providerId: Schema.String,
  name: Schema.String,
  networks: Schema.Array(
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
  metadata: Schema.suspend(
    (): Schema.Codec<IntegrationMetadataDto> => IntegrationMetadataDto
  ),
  actions: Schema.Array(ActionDefinitionDto),
}).annotate({ identifier: "IntegrationDto" });

export type PositionStateDto = {
  readonly currentLtv: string;
  readonly liquidationThreshold: string;
  readonly healthFactor: string | null;
  readonly availableToBorrowUsd: string;
};

export const PositionStateDto = Schema.Struct({
  currentLtv: Schema.String,
  liquidationThreshold: Schema.String,
  healthFactor: Schema.Union([Schema.String, Schema.Null]),
  availableToBorrowUsd: Schema.String,
}).annotate({ identifier: "PositionStateDto" });

export type ArgumentsDto = {
  readonly amount?: string;
  readonly amountRaw?: string;
  readonly repayAll?: boolean;
  readonly tokenAddress?: string;
  readonly collateralTokenAddress?: string;
  readonly feePayerAddress?: string;
  readonly positionId?: string;
  readonly collateralAmount?: string;
  readonly collateralAmountRaw?: string;
  readonly borrowAmount?: string;
  readonly targetLtv?: string;
  readonly marketId: string;
};

export const ArgumentsDto = Schema.Struct({
  amount: Schema.optionalKey(Schema.String),
  amountRaw: Schema.optionalKey(Schema.String),
  repayAll: Schema.optionalKey(Schema.Boolean),
  tokenAddress: Schema.optionalKey(Schema.String),
  collateralTokenAddress: Schema.optionalKey(Schema.String),
  feePayerAddress: Schema.optionalKey(Schema.String),
  positionId: Schema.optionalKey(Schema.String),
  collateralAmount: Schema.optionalKey(Schema.String),
  collateralAmountRaw: Schema.optionalKey(Schema.String),
  borrowAmount: Schema.optionalKey(Schema.String),
  targetLtv: Schema.optionalKey(Schema.String),
  marketId: Schema.String,
}).annotate({ identifier: "ArgumentsDto" });

export type BorrowPendingActionDto = {
  readonly type:
    | "supply"
    | "borrow"
    | "repay"
    | "withdraw"
    | "enableCollateral"
    | "disableCollateral"
    | "supplyAndBorrow";
  readonly label: string;
  readonly args: ArgumentsDto;
};

export const BorrowPendingActionDto = Schema.Struct({
  type: Schema.Literals([
    "supply",
    "borrow",
    "repay",
    "withdraw",
    "enableCollateral",
    "disableCollateral",
    "supplyAndBorrow",
  ]),
  label: Schema.String,
  args: Schema.suspend((): Schema.Codec<ArgumentsDto> => ArgumentsDto),
}).annotate({ identifier: "BorrowPendingActionDto" });

export type SupplyBalanceDto = {
  readonly marketId: string;
  readonly positionId?: string;
  readonly tokenAddress: string;
  readonly tokenSymbol: string;
  readonly balance: string;
  readonly balanceRaw: string;
  readonly balanceUsd: string;
  readonly apy: string;
  readonly isCollateral: boolean;
  readonly positionState?: PositionStateDto;
  readonly pendingActions: globalThis.ReadonlyArray<BorrowPendingActionDto>;
};

export const SupplyBalanceDto = Schema.Struct({
  marketId: Schema.String,
  positionId: Schema.optionalKey(Schema.String),
  tokenAddress: Schema.String,
  tokenSymbol: Schema.String,
  balance: Schema.String,
  balanceRaw: Schema.String,
  balanceUsd: Schema.String,
  apy: Schema.String,
  isCollateral: Schema.Boolean,
  positionState: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<PositionStateDto> => PositionStateDto)
  ),
  pendingActions: Schema.Array(BorrowPendingActionDto),
}).annotate({ identifier: "SupplyBalanceDto" });

export type DebtBalanceDto = {
  readonly marketId: string;
  readonly positionId?: string;
  readonly tokenAddress: string;
  readonly tokenSymbol: string;
  readonly balance: string;
  readonly balanceRaw: string;
  readonly balanceUsd: string;
  readonly apy: string;
  readonly pendingActions: globalThis.ReadonlyArray<BorrowPendingActionDto>;
};

export const DebtBalanceDto = Schema.Struct({
  marketId: Schema.String,
  positionId: Schema.optionalKey(Schema.String),
  tokenAddress: Schema.String,
  tokenSymbol: Schema.String,
  balance: Schema.String,
  balanceRaw: Schema.String,
  balanceUsd: Schema.String,
  apy: Schema.String,
  pendingActions: Schema.Array(BorrowPendingActionDto),
}).annotate({ identifier: "DebtBalanceDto" });

export type PositionDto = {
  readonly address: string;
  readonly integrationId: string;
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
  readonly totalSuppliedUsd: string;
  readonly totalCollateralUsd: string;
  readonly totalBorrowedUsd: string;
  readonly netWorthUsd: string;
  readonly healthFactor: string | null;
  readonly currentLtv: string;
  readonly maxLtv: string;
  readonly liquidationThreshold: string;
  readonly availableToBorrowUsd: string | null;
  readonly netApy: string;
  readonly supplyBalances: globalThis.ReadonlyArray<SupplyBalanceDto>;
  readonly debtBalances: globalThis.ReadonlyArray<DebtBalanceDto>;
};

export const PositionDto = Schema.Struct({
  address: Schema.String,
  integrationId: Schema.String,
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
  totalSuppliedUsd: Schema.String,
  totalCollateralUsd: Schema.String,
  totalBorrowedUsd: Schema.String,
  netWorthUsd: Schema.String,
  healthFactor: Schema.Union([Schema.String, Schema.Null]),
  currentLtv: Schema.String,
  maxLtv: Schema.String,
  liquidationThreshold: Schema.String,
  availableToBorrowUsd: Schema.Union([Schema.String, Schema.Null]),
  netApy: Schema.String,
  supplyBalances: Schema.Array(SupplyBalanceDto),
  debtBalances: Schema.Array(DebtBalanceDto),
}).annotate({ identifier: "PositionDto" });

export type ActionRequestDto = {
  readonly integrationId: string;
  readonly action:
    | "supply"
    | "borrow"
    | "repay"
    | "withdraw"
    | "enableCollateral"
    | "disableCollateral"
    | "supplyAndBorrow";
  readonly address: string;
  readonly args: ArgumentsDto;
};

export const ActionRequestDto = Schema.Struct({
  integrationId: Schema.String,
  action: Schema.Literals([
    "supply",
    "borrow",
    "repay",
    "withdraw",
    "enableCollateral",
    "disableCollateral",
    "supplyAndBorrow",
  ]),
  address: Schema.String,
  args: Schema.suspend((): Schema.Codec<ArgumentsDto> => ArgumentsDto),
}).annotate({ identifier: "ActionRequestDto" });

export type TransactionDto = {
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
  readonly chainId: string;
  readonly type:
    | "APPROVAL"
    | "AUTHORIZE"
    | "DEAUTHORIZE"
    | "SUPPLY"
    | "BORROW"
    | "REPAY"
    | "WITHDRAW"
    | "ENABLE_COLLATERAL"
    | "DISABLE_COLLATERAL"
    | "BUNDLE"
    | "WRAP"
    | "UNWRAP";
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
  readonly address: string;
  readonly signingFormat?:
    | "EVM_TRANSACTION"
    | "EIP712_TYPED_DATA"
    | "SOLANA_TRANSACTION"
    | "COSMOS_TRANSACTION";
  readonly signablePayload?: string | { readonly [x: string]: Schema.Json };
};

export const TransactionDto = Schema.Struct({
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
  chainId: Schema.String,
  type: Schema.Literals([
    "APPROVAL",
    "AUTHORIZE",
    "DEAUTHORIZE",
    "SUPPLY",
    "BORROW",
    "REPAY",
    "WITHDRAW",
    "ENABLE_COLLATERAL",
    "DISABLE_COLLATERAL",
    "BUNDLE",
    "WRAP",
    "UNWRAP",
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
  address: Schema.String,
  signingFormat: Schema.optionalKey(
    Schema.Literals([
      "EVM_TRANSACTION",
      "EIP712_TYPED_DATA",
      "SOLANA_TRANSACTION",
      "COSMOS_TRANSACTION",
    ])
  ),
  signablePayload: Schema.optionalKey(
    Schema.Union(
      [
        Schema.String,
        Schema.Record(
          Schema.String,
          Schema.Json.annotate({ expected: "JSON value" })
        ),
      ],
      { mode: "oneOf" }
    )
  ),
}).annotate({ identifier: "TransactionDto" });

export type ActionMetadataDto = {
  readonly currentHealthFactor: string | null;
  readonly predictedHealthFactor: string | null;
  readonly currentLtv: string;
  readonly predictedLtv: string;
  readonly liquidationThreshold: string;
  readonly predictedTotalSupplyUsd: string;
  readonly predictedTotalDebtUsd: string;
  readonly originationFeeBps?: number;
  readonly originationFeeAmount?: string;
  readonly effectivePrincipalAmount?: string;
  readonly feeAmount?: string;
  readonly feeBps?: number;
  readonly effectiveCollateralAmount?: string;
};

export const ActionMetadataDto = Schema.Struct({
  currentHealthFactor: Schema.Union([Schema.String, Schema.Null]),
  predictedHealthFactor: Schema.Union([Schema.String, Schema.Null]),
  currentLtv: Schema.String,
  predictedLtv: Schema.String,
  liquidationThreshold: Schema.String,
  predictedTotalSupplyUsd: Schema.String,
  predictedTotalDebtUsd: Schema.String,
  originationFeeBps: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  originationFeeAmount: Schema.optionalKey(Schema.String),
  effectivePrincipalAmount: Schema.optionalKey(Schema.String),
  feeAmount: Schema.optionalKey(Schema.String),
  feeBps: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
  effectiveCollateralAmount: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "ActionMetadataDto" });

export type ActionDto = {
  readonly id: string;
  readonly integrationId: string;
  readonly action:
    | "supply"
    | "borrow"
    | "repay"
    | "withdraw"
    | "enableCollateral"
    | "disableCollateral"
    | "supplyAndBorrow";
  readonly address: string;
  readonly status:
    | "CANCELED"
    | "CREATED"
    | "WAITING_FOR_NEXT"
    | "PROCESSING"
    | "FAILED"
    | "SUCCESS"
    | "STALE";
  readonly transactions: globalThis.ReadonlyArray<TransactionDto>;
  readonly hasNextStep: boolean;
  readonly currentStep: number;
  readonly totalSteps: number;
  readonly rawArguments?: ArgumentsDto;
  readonly metadata?: ActionMetadataDto;
  readonly createdAt: string;
};

export const ActionDto = Schema.Struct({
  id: Schema.String,
  integrationId: Schema.String,
  action: Schema.Literals([
    "supply",
    "borrow",
    "repay",
    "withdraw",
    "enableCollateral",
    "disableCollateral",
    "supplyAndBorrow",
  ]),
  address: Schema.String,
  status: Schema.Literals([
    "CANCELED",
    "CREATED",
    "WAITING_FOR_NEXT",
    "PROCESSING",
    "FAILED",
    "SUCCESS",
    "STALE",
  ]),
  transactions: Schema.Array(TransactionDto),
  hasNextStep: Schema.Boolean,
  currentStep: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  totalSteps: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  rawArguments: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ArgumentsDto> => ArgumentsDto)
  ),
  metadata: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ActionMetadataDto> => ActionMetadataDto)
  ),
  createdAt: Schema.String.annotate({ format: "date-time" }),
}).annotate({ identifier: "ActionDto" });

export type SubmitTransactionDto = {
  readonly signedPayload?: string;
  readonly transactionHash?: string;
};

export const SubmitTransactionDto = Schema.Struct({
  signedPayload: Schema.optionalKey(Schema.String),
  transactionHash: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "SubmitTransactionDto" });

export type SubmitTransactionResponseDto = {
  readonly transactionHash?: string;
  readonly link: string;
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
  readonly error?: string;
  readonly details?: { readonly [x: string]: Schema.Json };
};

export const SubmitTransactionResponseDto = Schema.Struct({
  transactionHash: Schema.optionalKey(Schema.String),
  link: Schema.String,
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
  error: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Json.annotate({ expected: "JSON value" })
    )
  ),
}).annotate({ identifier: "SubmitTransactionResponseDto" });

export type TokenDto = {
  readonly address?: string;
  readonly symbol: string;
  readonly name: string;
  readonly decimals: number;
  readonly logoURI?: string;
};

export const TokenDto = Schema.Struct({
  address: Schema.optionalKey(Schema.String),
  symbol: Schema.String,
  name: Schema.String,
  decimals: Schema.Number.check(
    Schema.isFinite().annotate({ expected: "a finite number" })
  ),
  logoURI: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "TokenDto" });

export type CollateralTokenDto = {
  readonly token: TokenDto;
  readonly priceUsd: string;
  readonly maxLtv: string;
  readonly liquidationThreshold: string;
  readonly liquidationPenalty: string;
  readonly supplyRate: string;
};

export const CollateralTokenDto = Schema.Struct({
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  priceUsd: Schema.String,
  maxLtv: Schema.String,
  liquidationThreshold: Schema.String,
  liquidationPenalty: Schema.String,
  supplyRate: Schema.String,
}).annotate({ identifier: "CollateralTokenDto" });

export type MarketDto = {
  readonly id: string;
  readonly integrationId: string;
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
  readonly type: "pool" | "isolated";
  readonly poolAddress: string;
  readonly loanToken: TokenDto;
  readonly collateralTokens: globalThis.ReadonlyArray<CollateralTokenDto>;
  readonly borrowRate: string;
  readonly totalSupply: string;
  readonly totalSupplyRaw: string;
  readonly totalBorrow: string;
  readonly totalBorrowRaw: string;
  readonly availableLiquidity: string;
  readonly availableLiquidityRaw: string;
  readonly utilizationRate: string;
  readonly loanTokenPriceUsd: string;
  readonly isBorrowEnabled: boolean;
  readonly supplyCollateralFeeBps: string;
  readonly feeWrapperAddress: string | null;
  readonly originationFeeBps: string;
  readonly originationFeeWrapperAddress: string | null;
  readonly blueBundleOriginationFeeBps: string | null;
  readonly minLoan: string | null;
};

export const MarketDto = Schema.Struct({
  id: Schema.String,
  integrationId: Schema.String,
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
  type: Schema.Literals(["pool", "isolated"]),
  poolAddress: Schema.String,
  loanToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto),
  collateralTokens: Schema.Array(CollateralTokenDto),
  borrowRate: Schema.String,
  totalSupply: Schema.String,
  totalSupplyRaw: Schema.String,
  totalBorrow: Schema.String,
  totalBorrowRaw: Schema.String,
  availableLiquidity: Schema.String,
  availableLiquidityRaw: Schema.String,
  utilizationRate: Schema.String,
  loanTokenPriceUsd: Schema.String,
  isBorrowEnabled: Schema.Boolean,
  supplyCollateralFeeBps: Schema.String,
  feeWrapperAddress: Schema.Union([Schema.String, Schema.Null]),
  originationFeeBps: Schema.String,
  originationFeeWrapperAddress: Schema.Union([Schema.String, Schema.Null]),
  blueBundleOriginationFeeBps: Schema.Union([Schema.String, Schema.Null]),
  minLoan: Schema.Union([Schema.String, Schema.Null]),
}).annotate({ identifier: "MarketDto" });

export type IntegrationsControllerGetIntegrationsV1200 =
  globalThis.ReadonlyArray<IntegrationDto>;

export const IntegrationsControllerGetIntegrationsV1200 =
  Schema.Array(IntegrationDto);

export type IntegrationsControllerGetIntegrationsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const IntegrationsControllerGetIntegrationsV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type IntegrationsControllerGetIntegrationsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const IntegrationsControllerGetIntegrationsV1429 = Schema.Struct({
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

export type MarketsControllerGetMarketsV1Params = {
  readonly offset?: number;
  readonly limit?: number;
  readonly integrationId?: string;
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
  readonly scope?: "enabled" | "all";
};

export const MarketsControllerGetMarketsV1Params = Schema.Struct({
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
    Schema.Number.annotate({ default: 25 })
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
  integrationId: Schema.optionalKey(Schema.String),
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
  scope: Schema.optionalKey(
    Schema.Literals(["enabled", "all"]).annotate({ default: "enabled" })
  ),
});

export type MarketsControllerGetMarketsV1200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};

export const MarketsControllerGetMarketsV1200 = Schema.Struct({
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

export type MarketsControllerGetMarketsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const MarketsControllerGetMarketsV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type MarketsControllerGetMarketsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const MarketsControllerGetMarketsV1429 = Schema.Struct({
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

export type PositionsControllerGetPositionsV1Params = {
  readonly integrationId: string;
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
  readonly address: string;
};

export const PositionsControllerGetPositionsV1Params = Schema.Struct({
  integrationId: Schema.String,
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
  address: Schema.String,
});

export type PositionsControllerGetPositionsV1200 = PositionDto;

export const PositionsControllerGetPositionsV1200 = PositionDto;

export type PositionsControllerGetPositionsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const PositionsControllerGetPositionsV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type PositionsControllerGetPositionsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const PositionsControllerGetPositionsV1429 = Schema.Struct({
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

export type ActionsControllerGetActionsV1Params = {
  readonly offset?: number;
  readonly limit?: number;
  readonly address: string;
  readonly integrationId?: string;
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
  readonly action?:
    | "supply"
    | "borrow"
    | "repay"
    | "withdraw"
    | "enableCollateral"
    | "disableCollateral"
    | "supplyAndBorrow";
  readonly status?:
    | "CANCELED"
    | "CREATED"
    | "WAITING_FOR_NEXT"
    | "PROCESSING"
    | "FAILED"
    | "SUCCESS"
    | "STALE";
  readonly statuses?: globalThis.ReadonlyArray<
    | "CANCELED"
    | "CREATED"
    | "WAITING_FOR_NEXT"
    | "PROCESSING"
    | "FAILED"
    | "SUCCESS"
    | "STALE"
  >;
};

export const ActionsControllerGetActionsV1Params = Schema.Struct({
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
    Schema.Number.annotate({ default: 25 })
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
  integrationId: Schema.optionalKey(Schema.String),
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
  action: Schema.optionalKey(
    Schema.Literals([
      "supply",
      "borrow",
      "repay",
      "withdraw",
      "enableCollateral",
      "disableCollateral",
      "supplyAndBorrow",
    ])
  ),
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
});

export type ActionsControllerGetActionsV1200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};

export const ActionsControllerGetActionsV1200 = Schema.Struct({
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

export type ActionsControllerGetActionsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const ActionsControllerGetActionsV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type ActionsControllerGetActionsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerGetActionsV1429 = Schema.Struct({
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

export type ActionsControllerExecuteActionV1RequestJson = ActionRequestDto;

export const ActionsControllerExecuteActionV1RequestJson = ActionRequestDto;

export type ActionsControllerExecuteActionV1201 = ActionDto;

export const ActionsControllerExecuteActionV1201 = ActionDto;

export type ActionsControllerExecuteActionV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const ActionsControllerExecuteActionV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type ActionsControllerExecuteActionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerExecuteActionV1429 = Schema.Struct({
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

export type ActionsControllerGetActionV1PathParams = { readonly id: string };

export const ActionsControllerGetActionV1PathParams = Schema.Struct({
  id: Schema.String,
});

export type ActionsControllerGetActionV1200 = ActionDto;

export const ActionsControllerGetActionV1200 = ActionDto;

export type ActionsControllerGetActionV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const ActionsControllerGetActionV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type ActionsControllerGetActionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerGetActionV1429 = Schema.Struct({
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

export type ActionsControllerStepV1PathParams = { readonly id: string };

export const ActionsControllerStepV1PathParams = Schema.Struct({
  id: Schema.String,
});

export type ActionsControllerStepV1200 = ActionDto;

export const ActionsControllerStepV1200 = ActionDto;

export type ActionsControllerStepV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const ActionsControllerStepV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type ActionsControllerStepV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerStepV1429 = Schema.Struct({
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

export type TransactionsControllerSubmitTransactionV1PathParams = {
  readonly transactionId: string;
};

export const TransactionsControllerSubmitTransactionV1PathParams =
  Schema.Struct({
    transactionId: Schema.String,
  });

export type TransactionsControllerSubmitTransactionV1RequestJson =
  SubmitTransactionDto;

export const TransactionsControllerSubmitTransactionV1RequestJson =
  SubmitTransactionDto;

export type TransactionsControllerSubmitTransactionV1200 =
  SubmitTransactionResponseDto;

export const TransactionsControllerSubmitTransactionV1200 =
  SubmitTransactionResponseDto;

export type TransactionsControllerSubmitTransactionV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const TransactionsControllerSubmitTransactionV1401 = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(
    Schema.Number.check(
      Schema.isFinite().annotate({ expected: "a finite number" })
    )
  ),
});

export type TransactionsControllerSubmitTransactionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const TransactionsControllerSubmitTransactionV1429 = Schema.Struct({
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
