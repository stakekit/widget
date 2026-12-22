// @ts-nocheck
import * as Schema from "effect/Schema";

export type IntegrationMetadataDto = {
  readonly description: string;
  readonly externalLink: string;
  readonly logoURI: string;
};

export const IntegrationMetadataDto = Schema.Struct({
  description: Schema.String.annotate({
    description: "Integration description",
    examples: [
      "Aave is a decentralized non-custodial liquidity protocol for lending and borrowing.",
    ],
  }),
  externalLink: Schema.String.annotate({
    description: "External link to the protocol website",
    examples: ["https://aave.com"],
  }),
  logoURI: Schema.String.annotate({
    description: "Protocol logo URI",
    examples: ["https://assets.stakek.it/protocols/aave.svg"],
  }),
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
  type: Schema.optionalKey(
    Schema.String.annotate({ description: "Schema type", examples: ["object"] })
  ),
  properties: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Json.annotate({ expected: "JSON value" })
    ).annotate({
      description: "Schema properties (fields)",
      examples: [
        {
          asset: {
            type: "string",
            label: "Asset",
            pattern: "^0x[a-fA-F0-9]{40}$",
          },
          amount: { type: "string", label: "Amount", pattern: "^\\d+$" },
        },
      ],
    })
  ),
  required: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description: "Required field names",
      examples: [["network", "asset", "amount"]],
    })
  ),
  additionalProperties: Schema.optionalKey(
    Schema.Json.annotate({
      expected: "JSON value",
      description: "Allow additional properties",
    })
  ),
  items: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Json.annotate({ expected: "JSON value" })
    ).annotate({ description: "Array items schema" })
  ),
  enum: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({ description: "Enum values" })
  ),
  default: Schema.optionalKey(
    Schema.Json.annotate({
      expected: "JSON value",
      description: "Default value",
    })
  ),
  notes: Schema.optionalKey(
    Schema.String.annotate({
      description: "Notes about this action schema",
      examples: [
        "Supply assets to earn interest and optionally use as collateral for borrowing.",
      ],
    })
  ),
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
  ]).annotate({ description: "Action identifier", examples: ["supply"] }),
  label: Schema.String.annotate({
    description: "Human-readable action label",
    examples: ["Supply Collateral"],
  }),
  schema: Schema.suspend(
    (): Schema.Codec<ArgumentSchemaDto> => ArgumentSchemaDto
  ).annotate({
    description: "Argument schema for this action (JSON Schema format)",
  }),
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
  id: Schema.String.annotate({
    description: "Integration identifier",
    examples: ["aave-borrow"],
  }),
  providerId: Schema.String.annotate({
    description: "Provider identifier",
    examples: ["aave"],
  }),
  name: Schema.String.annotate({
    description: "Integration display name",
    examples: ["Aave V3"],
  }),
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
  ).annotate({
    description: "Supported networks",
    examples: [["ethereum", "polygon", "arbitrum"]],
  }),
  metadata: Schema.suspend(
    (): Schema.Codec<IntegrationMetadataDto> => IntegrationMetadataDto
  ).annotate({
    description: "Integration metadata (description, logo, links)",
  }),
  actions: Schema.Array(ActionDefinitionDto).annotate({
    description: "Supported actions with labels and argument schemas",
  }),
}).annotate({ identifier: "IntegrationDto" });

export type PositionStateDto = {
  readonly currentLtv: string;
  readonly liquidationThreshold: string;
  readonly healthFactor: string | null;
  readonly availableToBorrowUsd: string;
};

export const PositionStateDto = Schema.Struct({
  currentLtv: Schema.String.annotate({
    description:
      'Loan-to-value for this market as a decimal (e.g., "0.20" = 20%)',
    examples: ["0.1980"],
  }),
  liquidationThreshold: Schema.String.annotate({
    description:
      'Liquidation LTV for this market as a decimal (e.g., "0.86" = 86%)',
    examples: ["0.8600"],
  }),
  healthFactor: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Health factor for this market (>1 is safe, <1 means liquidatable). Null when this market has no debt.",
    examples: ["4.3430"],
  }),
  availableToBorrowUsd: Schema.String.annotate({
    description: "Remaining borrowing power in USD within this market",
    examples: ["2.01"],
  }),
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
  amount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Amount in human-readable units (e.g. "1.5" for 1.5 USDC). Provide either amount or amountRaw.',
      examples: ["1.5"],
    })
  ),
  amountRaw: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Amount in raw token units (e.g. "1500000" for 1.5 USDC with 6 decimals). Provide either amount or amountRaw.',
      examples: ["1500000"],
    })
  ),
  repayAll: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "Repay the full outstanding debt using protocol-specific full-repay semantics. Only valid for repay actions. When true, omit amount and amountRaw.",
      examples: [true],
    })
  ),
  tokenAddress: Schema.optionalKey(
    Schema.String.annotate({
      description: "Token address to supply/borrow/repay/withdraw",
      examples: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
    })
  ),
  collateralTokenAddress: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Collateral token address. Required when providing collateralAmount for pool-based protocols (Aave). Inferred from marketId for isolated-market protocols (Morpho Blue).",
      examples: ["0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"],
    })
  ),
  feePayerAddress: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Solana only. Address that pays the transaction fees instead of the user (gas sponsorship). It may also pay the rent for accounts the action opens. Defaults to the user address.",
      examples: ["Bz1ZcCVojFzYzGkajvwRb4onLpRn2c1kzJQndRR5ZPCm"],
    })
  ),
  positionId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "The position to act on, as GET /v1/positions returns it on each balance. Only for integrations where a wallet can hold several positions per market (Jupiter Lend); others reject it. Required there when the wallet holds more than one open position in the market.",
      examples: ["12"],
    })
  ),
  collateralAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Optional collateral amount in human-readable units (e.g. "0.5" for 0.5 ETH). For borrow: collateral to deposit before borrowing. For repay: collateral to withdraw after repaying. Provide either collateralAmount or collateralAmountRaw.',
      examples: ["0.5"],
    })
  ),
  collateralAmountRaw: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Optional collateral amount in raw token units (e.g. "50000000" for 0.5 ETH with 8 decimals). Provide either collateralAmount or collateralAmountRaw.',
      examples: ["50000000"],
    })
  ),
  borrowAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Supply action only. Desired borrow amount in human-readable units of the market loan token. Provide together with targetLtv to have the API derive the required collateral (post-fee). Mutually exclusive with amount/amountRaw.",
      examples: ["100"],
    })
  ),
  targetLtv: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Supply action only. Target loan-to-value as a decimal (e.g. "0.1" = 10%). Provide together with borrowAmount. Must not exceed the market max LTV.',
      examples: ["0.1"],
    })
  ),
  marketId: Schema.String.annotate({
    description:
      "Market ID as returned by GET /v1/markets. Identifies the specific lending market for the action.",
    examples: ["morpho-blue-borrow-base-cbbtc-usdc-86"],
  }),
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
  ]).annotate({
    description:
      "Action type — pass this value to POST /v1/actions as the action field",
    examples: ["withdraw"],
  }),
  label: Schema.String.annotate({
    description: "Human-readable action label",
    examples: ["Withdraw USDC"],
  }),
  args: Schema.suspend((): Schema.Codec<ArgumentsDto> => ArgumentsDto).annotate(
    { description: "Pre-filled arguments for the action" }
  ),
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
  marketId: Schema.String.annotate({
    description: "Market ID",
    examples: ["aave-v3-ethereum-usdc"],
  }),
  positionId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "The position this balance belongs to, for integrations where a wallet can hold several positions per market (Jupiter Lend). A position's supply and debt balances share it; pass it as positionId in action args. Omitted for other integrations.",
      examples: ["12"],
    })
  ),
  tokenAddress: Schema.String.annotate({
    description: "Token contract address",
    examples: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
  }),
  tokenSymbol: Schema.String.annotate({
    description: "Token symbol",
    examples: ["USDC"],
  }),
  balance: Schema.String.annotate({
    description: "Supplied balance in human-readable token units",
    examples: ["1000.00"],
  }),
  balanceRaw: Schema.String.annotate({
    description: "Supplied balance in raw token units",
    examples: ["1000000000"],
  }),
  balanceUsd: Schema.String.annotate({
    description: "Supplied balance in USD",
    examples: ["1000.00"],
  }),
  apy: Schema.String.annotate({
    description: "Current supply APY as percentage",
    examples: ["3.45"],
  }),
  isCollateral: Schema.Boolean.annotate({
    description: "Whether this supply is being used as collateral",
    examples: [true],
  }),
  positionState: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<PositionStateDto> => PositionStateDto
    ).annotate({
      description:
        "Per-market risk state for isolated-market protocols (e.g. Morpho Blue), where borrowing power and liquidation are scoped to this market. Omitted for pool-based protocols (e.g. Aave), where the account-level fields apply.",
    })
  ),
  pendingActions: Schema.Array(BorrowPendingActionDto).annotate({
    description: "Available actions for this supply balance",
  }),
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
  marketId: Schema.String.annotate({
    description: "Market ID",
    examples: ["aave-v3-ethereum-weth"],
  }),
  positionId: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "The position this balance belongs to, for integrations where a wallet can hold several positions per market (Jupiter Lend). A position's supply and debt balances share it; pass it as positionId in action args. Omitted for other integrations.",
      examples: ["12"],
    })
  ),
  tokenAddress: Schema.String.annotate({
    description: "Token contract address",
    examples: ["0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"],
  }),
  tokenSymbol: Schema.String.annotate({
    description: "Token symbol",
    examples: ["WETH"],
  }),
  balance: Schema.String.annotate({
    description: "Borrowed balance in human-readable token units",
    examples: ["0.5"],
  }),
  balanceRaw: Schema.String.annotate({
    description: "Borrowed balance in raw token units",
    examples: ["500000000000000000"],
  }),
  balanceUsd: Schema.String.annotate({
    description: "Borrowed balance in USD",
    examples: ["1500.00"],
  }),
  apy: Schema.String.annotate({
    description: "Current borrow APY as percentage",
    examples: ["5.67"],
  }),
  pendingActions: Schema.Array(BorrowPendingActionDto).annotate({
    description: "Available actions for this debt balance",
  }),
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
  address: Schema.String.annotate({
    description: "User wallet address",
    examples: ["0x742d35Cc6634C0532925a3b844Bc9e7595f8fB28"],
  }),
  integrationId: Schema.String.annotate({
    description: "Integration ID",
    examples: ["aave-borrow"],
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
  ]).annotate({ description: "Network", examples: ["ethereum"] }),
  totalSuppliedUsd: Schema.String.annotate({
    description: "Total supplied value in USD (all supplied assets)",
    examples: ["5000.00"],
  }),
  totalCollateralUsd: Schema.String.annotate({
    description:
      "Total collateral value in USD (only assets enabled as collateral)",
    examples: ["4200.00"],
  }),
  totalBorrowedUsd: Schema.String.annotate({
    description: "Total borrowed value in USD",
    examples: ["2000.00"],
  }),
  netWorthUsd: Schema.String.annotate({
    description: "Net worth (supplied - borrowed) in USD",
    examples: ["3000.00"],
  }),
  healthFactor: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Account-level health factor (>1 is safe, <1 means liquidatable). Null when there is no debt, and always null for isolated-market protocols (e.g. Morpho) — read each supply balance's positionState.healthFactor instead.",
    examples: ["1.85"],
  }),
  currentLtv: Schema.String.annotate({
    description: 'Current loan-to-value ratio as decimal (e.g., "0.55" = 55%)',
    examples: ["0.55"],
  }),
  maxLtv: Schema.String.annotate({
    description:
      'Account-level max LTV as a decimal (e.g., "0.80" = 80%). For pooled protocols (Aave), the collateral-weighted blend from the pool (includes e-mode). For isolated-market protocols, a portfolio rollup — prefer each supply balance\'s market maxLtv / positionState for per-market sizing.',
    examples: ["0.80"],
  }),
  liquidationThreshold: Schema.String.annotate({
    description:
      'Account-level liquidation threshold as a decimal (e.g., "0.825" = 82.5%). For pooled protocols (Aave), the collateral-weighted blend from the pool (includes e-mode). For isolated-market protocols, a portfolio rollup — prefer each supply balance\'s positionState.liquidationThreshold for per-market risk.',
    examples: ["0.8250"],
  }),
  availableToBorrowUsd: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Account-level available to borrow in USD based on collateral. Null for isolated-market protocols (e.g. Morpho), where headroom is per-market — read each supply balance's positionState.availableToBorrowUsd instead.",
    examples: ["1500.00"],
  }),
  netApy: Schema.String.annotate({
    description: "Net APY (supply earnings - borrow costs)",
    examples: ["2.34"],
  }),
  supplyBalances: Schema.Array(SupplyBalanceDto).annotate({
    description: "Supply positions",
  }),
  debtBalances: Schema.Array(DebtBalanceDto).annotate({
    description: "Debt positions",
  }),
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
  integrationId: Schema.String.annotate({
    description: "Integration identifier",
    examples: ["aave-borrow"],
  }),
  action: Schema.Literals([
    "supply",
    "borrow",
    "repay",
    "withdraw",
    "enableCollateral",
    "disableCollateral",
    "supplyAndBorrow",
  ]).annotate({ description: "Action to execute", examples: ["supply"] }),
  address: Schema.String.annotate({
    description:
      "User wallet address in the market network's format: 0x on EVM, base58 on Solana",
    examples: ["0x742d35Cc6634C0532925a3b844Bc9e7595f8fB28"],
  }),
  args: Schema.suspend((): Schema.Codec<ArgumentsDto> => ArgumentsDto).annotate(
    { description: "Action arguments" }
  ),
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
  id: Schema.String.annotate({
    description: "Transaction ID (UUID)",
    examples: ["550e8400-e29b-41d4-a716-446655440000"],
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
  ]).annotate({ description: "Network identifier", examples: ["ethereum"] }),
  chainId: Schema.String.annotate({ description: "Chain ID", examples: ["1"] }),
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
  ]).annotate({ description: "Transaction type", examples: ["SUPPLY"] }),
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
    description: "Current transaction status",
    examples: ["CREATED"],
  }),
  address: Schema.String.annotate({
    description: "User address",
    examples: ["0x742d35Cc6634C0532925a3b844Bc9e7595f8fB28"],
  }),
  signingFormat: Schema.optionalKey(
    Schema.Literals([
      "EVM_TRANSACTION",
      "EIP712_TYPED_DATA",
      "SOLANA_TRANSACTION",
      "COSMOS_TRANSACTION",
    ]).annotate({
      description: "Signing format required",
      examples: ["EVM_TRANSACTION"],
    })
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
    ).annotate({
      description:
        "Unsigned transaction payload to sign. For EVM transactions, this is a JSON string containing from, to, data, gasLimit, and value fields.",
      examples: [
        '{"from":"0x6877BB79...","gasLimit":"350000","to":"0xA238Dd80...","data":"0x617ba037..."}',
      ],
    })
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
  currentHealthFactor: Schema.Union([Schema.String, Schema.Null]).annotate({
    description: "Current health factor. Null when there is no debt.",
    examples: ["1.85"],
  }),
  predictedHealthFactor: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Predicted health factor after the action. Null when predicted debt is zero.",
    examples: ["1.42"],
  }),
  currentLtv: Schema.String.annotate({
    description: "Current loan-to-value ratio as decimal",
    examples: ["0.55"],
  }),
  predictedLtv: Schema.String.annotate({
    description: "Predicted loan-to-value ratio after the action",
    examples: ["0.72"],
  }),
  liquidationThreshold: Schema.String.annotate({
    description: "Liquidation threshold as decimal",
    examples: ["0.85"],
  }),
  predictedTotalSupplyUsd: Schema.String.annotate({
    description: "Predicted total supply in USD after the action",
    examples: ["10000.00"],
  }),
  predictedTotalDebtUsd: Schema.String.annotate({
    description: "Predicted total debt in USD after the action",
    examples: ["7200.00"],
  }),
  originationFeeBps: Schema.optionalKey(
    Schema.Number.annotate({
      description:
        "Origination fee in basis points when the borrow charges one, through a wrapper or a fee transfer in the borrow transaction",
      examples: [100],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  originationFeeAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Origination fee amount in borrowed-token units when the borrow charges one, through a wrapper or a fee transfer in the borrow transaction",
      examples: ["1.00"],
    })
  ),
  effectivePrincipalAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Actual principal recorded onchain in borrowed-token units when the borrow charges an origination fee: the requested amount plus the fee",
      examples: ["101.00"],
    })
  ),
  feeAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Fee charged on supplied collateral, in human-readable units of the supplied token. Present on supply actions; may also be present on borrow actions that bundle a collateral leg, depending on the integration. "0" when no supply fee wrapper is configured or its rate is 0.',
      examples: ["0.0005"],
    })
  ),
  feeBps: Schema.optionalKey(
    Schema.Number.annotate({
      description:
        "Fee rate in basis points on supplied collateral. Present on supply actions; may also be present on borrow actions that bundle a collateral leg, depending on the integration. 0 when no supply fee wrapper is configured or its rate is 0.",
      examples: [50],
    }).check(Schema.isFinite().annotate({ expected: "a finite number" }))
  ),
  effectiveCollateralAmount: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Collateral derived from borrowAmount + targetLtv, in human-readable units of the collateral token (post-fee). Present only when a supply action is called in borrow-derived mode.",
      examples: ["0.0125"],
    })
  ),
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
  id: Schema.String.annotate({
    description: "Unique action identifier (UUID)",
    examples: ["550e8400-e29b-41d4-a716-446655440000"],
  }),
  integrationId: Schema.String.annotate({
    description: "Integration identifier",
    examples: ["aave-borrow"],
  }),
  action: Schema.Literals([
    "supply",
    "borrow",
    "repay",
    "withdraw",
    "enableCollateral",
    "disableCollateral",
    "supplyAndBorrow",
  ]).annotate({ description: "Action type executed", examples: ["supply"] }),
  address: Schema.String.annotate({
    description: "User wallet address",
    examples: ["0x742d35Cc6634C0532925a3b844Bc9e7595f8fB28"],
  }),
  status: Schema.Literals([
    "CANCELED",
    "CREATED",
    "WAITING_FOR_NEXT",
    "PROCESSING",
    "FAILED",
    "SUCCESS",
    "STALE",
  ]).annotate({ description: "Current action status", examples: ["CREATED"] }),
  transactions: Schema.Array(TransactionDto).annotate({
    description: "Transactions to sign (current step only)",
  }),
  hasNextStep: Schema.Boolean.annotate({
    description:
      "Whether there are more transactions to sign after the current step completes. When true, call POST /actions/:id/step after confirming to get the next transaction(s). Used for async multi-step flows such as cross-chain bridges or delayed withdrawals.",
    examples: [false],
  }),
  currentStep: Schema.Number.annotate({
    description: "Current step number (1-indexed)",
    examples: [1],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  totalSteps: Schema.Number.annotate({
    description:
      "Total number of steps in this action. Most actions are single-step. Multi-step actions occur when an async operation (e.g., bridge confirmation) must complete before the next transaction can be constructed.",
    examples: [1],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  rawArguments: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<ArgumentsDto> => ArgumentsDto).annotate({
      description: "Raw arguments as submitted",
    })
  ),
  metadata: Schema.optionalKey(
    Schema.suspend(
      (): Schema.Codec<ActionMetadataDto> => ActionMetadataDto
    ).annotate({
      description:
        "Action metadata with predicted position impact (health factor, LTV, USD totals)",
    })
  ),
  createdAt: Schema.String.annotate({
    description: "When the action was created",
    format: "date-time",
  }),
}).annotate({ identifier: "ActionDto" });

export type SubmitTransactionDto = {
  readonly signedPayload?: string;
  readonly transactionHash?: string;
};

export const SubmitTransactionDto = Schema.Struct({
  signedPayload: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Signed transaction payload. Required if transactionHash is not provided.",
      examples: ["0x1234567890abcdef..."],
    })
  ),
  transactionHash: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Transaction hash if already submitted (0x hash on EVM, base58 signature on Solana). Required if signedPayload is not provided.",
      examples: ["0xabcdef1234567890..."],
    })
  ),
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
  transactionHash: Schema.optionalKey(
    Schema.String.annotate({
      description: "Transaction hash (if available)",
      examples: ["0x1234567890abcdef..."],
    })
  ),
  link: Schema.String.annotate({
    description: "Link to view transaction on block explorer",
    examples: ["https://etherscan.io/tx/0x..."],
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
    description: "Transaction status after submission",
    examples: ["BROADCASTED"],
  }),
  error: Schema.optionalKey(
    Schema.String.annotate({
      description: "Error message if submission failed",
    })
  ),
  details: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Json.annotate({ expected: "JSON value" })
    ).annotate({ description: "Additional details" })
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
  address: Schema.optionalKey(
    Schema.String.annotate({
      description: "Token contract address",
      examples: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
    })
  ),
  symbol: Schema.String.annotate({
    description: "Token symbol",
    examples: ["USDC"],
  }),
  name: Schema.String.annotate({
    description: "Token name",
    examples: ["USD Coin"],
  }),
  decimals: Schema.Number.annotate({
    description: "Token decimals",
    examples: [6],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  logoURI: Schema.optionalKey(
    Schema.String.annotate({ description: "Token logo URI" })
  ),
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
  token: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "Collateral token details",
  }),
  priceUsd: Schema.String.annotate({
    description: "Token price in USD",
    examples: ["2800.00"],
  }),
  maxLtv: Schema.String.annotate({
    description:
      'Maximum loan-to-value ratio as decimal (e.g. "0.80" = 80% borrowing power)',
    examples: ["0.80"],
  }),
  liquidationThreshold: Schema.String.annotate({
    description: "Liquidation threshold as decimal",
    examples: ["0.825"],
  }),
  liquidationPenalty: Schema.String.annotate({
    description: "Liquidation penalty as decimal",
    examples: ["0.05"],
  }),
  supplyRate: Schema.String.annotate({
    description:
      'APY earned on this collateral while deposited (decimal, e.g. "0.02" = 2%)',
    examples: ["0.02"],
  }),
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
  id: Schema.String.annotate({
    description: "Market ID",
    examples: ["aave-v3-ethereum-usdc"],
  }),
  integrationId: Schema.String.annotate({
    description: "Integration ID",
    examples: ["aave-borrow"],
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
  ]).annotate({ description: "Network", examples: ["ethereum"] }),
  type: Schema.Literals(["pool", "isolated"]).annotate({
    description:
      'Market type. "pool" for shared-pool protocols (Aave), "isolated" for pair-based protocols (Morpho Blue).',
    examples: ["pool"],
  }),
  poolAddress: Schema.String.annotate({
    description: "Pool/protocol contract address",
    examples: ["0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2"],
  }),
  loanToken: Schema.suspend((): Schema.Codec<TokenDto> => TokenDto).annotate({
    description: "The borrowable token",
  }),
  collateralTokens: Schema.Array(CollateralTokenDto).annotate({
    description:
      "Accepted collateral tokens with per-collateral risk parameters. For isolated markets: single entry. For pool markets: all eligible collateral assets.",
  }),
  borrowRate: Schema.String.annotate({
    description: "Current variable borrow rate as decimal",
    examples: ["0.0567"],
  }),
  totalSupply: Schema.String.annotate({
    description: "Total supplied amount in human-readable token units",
    examples: ["1234567.89"],
  }),
  totalSupplyRaw: Schema.String.annotate({
    description: "Total supplied amount in raw token units",
    examples: ["1234567890000000"],
  }),
  totalBorrow: Schema.String.annotate({
    description: "Total borrowed amount in human-readable token units",
    examples: ["987654.321"],
  }),
  totalBorrowRaw: Schema.String.annotate({
    description: "Total borrowed amount in raw token units",
    examples: ["987654321000000"],
  }),
  availableLiquidity: Schema.String.annotate({
    description: "Available liquidity in human-readable token units",
    examples: ["246913.569"],
  }),
  availableLiquidityRaw: Schema.String.annotate({
    description: "Available liquidity in raw token units",
    examples: ["246913569000000"],
  }),
  utilizationRate: Schema.String.annotate({
    description: "Utilization rate as decimal",
    examples: ["0.80"],
  }),
  loanTokenPriceUsd: Schema.String.annotate({
    description: "Loan token price in USD",
    examples: ["1.00"],
  }),
  isBorrowEnabled: Schema.Boolean.annotate({
    description: "Whether borrowing is enabled for this asset",
    examples: [true],
  }),
  supplyCollateralFeeBps: Schema.String.annotate({
    description:
      "Deposit fee charged on supplyCollateral, in basis points (1 bp = 0.01%; 50 = 0.5%). Ranges from 0 to 500 (0% to 5%).",
    examples: ["50"],
  }),
  feeWrapperAddress: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Address of the fee wrapper contract charging the deposit fee for the requesting project. null when no wrapper is configured for the (project, integration) pair.",
    examples: ["0x29ac0c53Eb4b19295875D3895Fb1514ffC8e1616"],
  }),
  originationFeeBps: Schema.String.annotate({
    description:
      'Origination fee for plain borrow, in basis points (1 bp = 0.01%): the allocator wrapper rate, or the configured direct fee paid by a transfer in the borrow transaction (Solana). Without either, mirrors blueBundleOriginationFeeBps if BlueBundle is configured, else "0".',
    examples: ["100"],
  }),
  originationFeeWrapperAddress: Schema.Union([
    Schema.String,
    Schema.Null,
  ]).annotate({
    description:
      "Address of the wrapper contract charging the origination fee for the requesting project. null when no origination wrapper is configured.",
    examples: ["0x3C778911B9e36eA8CE53dBF211a203e3300939b6"],
  }),
  blueBundleOriginationFeeBps: Schema.Union([
    Schema.String,
    Schema.Null,
  ]).annotate({
    description:
      "BlueBundle origination fee for supplyAndBorrow, in basis points. null when not configured.",
    examples: ["50"],
  }),
  minLoan: Schema.Union([Schema.String, Schema.Null]).annotate({
    description:
      "Minimum borrowable amount in human-readable loan-token units. Borrows that would leave debt below this floor, and partial repays that leave remaining debt below it, revert on-chain. null when the market enforces no minimum (e.g. non-Lista integrations).",
    examples: ["0.01"],
  }),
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

export type IntegrationsControllerGetIntegrationsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const IntegrationsControllerGetIntegrationsV1429 = Schema.Struct({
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 25, examples: [25] })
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
  integrationId: Schema.optionalKey(
    Schema.String.annotate({ examples: ["aave-borrow"] })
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
    ]).annotate({ examples: ["ethereum"] })
  ),
  scope: Schema.optionalKey(
    Schema.Literals(["enabled", "all"]).annotate({
      default: "enabled",
      examples: ["enabled"],
    })
  ),
});

export type MarketsControllerGetMarketsV1200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};

export const MarketsControllerGetMarketsV1200 = Schema.Struct({
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [150],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  items: Schema.optionalKey(Schema.Never),
});

export type MarketsControllerGetMarketsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const MarketsControllerGetMarketsV1401 = Schema.Struct({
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

export type MarketsControllerGetMarketsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const MarketsControllerGetMarketsV1429 = Schema.Struct({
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
  integrationId: Schema.String.annotate({ examples: ["aave-borrow"] }),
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
  ]).annotate({ examples: ["ethereum"] }),
  address: Schema.String.annotate({
    examples: ["0x742d35Cc6634C0532925a3b844Bc9e7595f8fB28"],
  }),
});

export type PositionsControllerGetPositionsV1200 = PositionDto;

export const PositionsControllerGetPositionsV1200 = PositionDto;

export type PositionsControllerGetPositionsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const PositionsControllerGetPositionsV1401 = Schema.Struct({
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

export type PositionsControllerGetPositionsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const PositionsControllerGetPositionsV1429 = Schema.Struct({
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
    Schema.Number.annotate({ default: 0, examples: [0] })
      .check(Schema.isFinite().annotate({ expected: "a finite number" }))
      .check(
        Schema.isGreaterThanOrEqualTo(0).annotate({
          expected: "a value greater than or equal to 0",
        })
      )
  ),
  limit: Schema.optionalKey(
    Schema.Number.annotate({ default: 25, examples: [25] })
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
    examples: ["0x742d35Cc6634C0532925a3b844Bc9e7595f8fB28"],
  }),
  integrationId: Schema.optionalKey(
    Schema.String.annotate({ examples: ["aave-borrow"] })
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
    ]).annotate({ examples: ["ethereum"] })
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
    ]).annotate({ examples: ["supply"] })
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
  total: Schema.Number.annotate({
    description: "Total number of items available",
    examples: [150],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  offset: Schema.Number.annotate({
    description: "Offset of the current page",
    examples: [0],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  limit: Schema.Number.annotate({
    description: "Limit of the current page",
    examples: [100],
  }).check(Schema.isFinite().annotate({ expected: "a finite number" })),
  items: Schema.optionalKey(Schema.Never),
});

export type ActionsControllerGetActionsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const ActionsControllerGetActionsV1401 = Schema.Struct({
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

export type ActionsControllerGetActionsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerGetActionsV1429 = Schema.Struct({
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

export type ActionsControllerExecuteActionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerExecuteActionV1429 = Schema.Struct({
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

export type ActionsControllerGetActionV1PathParams = { readonly id: string };

export const ActionsControllerGetActionV1PathParams = Schema.Struct({
  id: Schema.String.annotate({
    examples: ["550e8400-e29b-41d4-a716-446655440000"],
  }),
});

export type ActionsControllerGetActionV1200 = ActionDto;

export const ActionsControllerGetActionV1200 = ActionDto;

export type ActionsControllerGetActionV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const ActionsControllerGetActionV1401 = Schema.Struct({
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

export type ActionsControllerGetActionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerGetActionV1429 = Schema.Struct({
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

export type ActionsControllerStepV1PathParams = { readonly id: string };

export const ActionsControllerStepV1PathParams = Schema.Struct({
  id: Schema.String.annotate({
    examples: ["550e8400-e29b-41d4-a716-446655440000"],
  }),
});

export type ActionsControllerStepV1200 = ActionDto;

export const ActionsControllerStepV1200 = ActionDto;

export type ActionsControllerStepV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export const ActionsControllerStepV1401 = Schema.Struct({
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

export type ActionsControllerStepV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const ActionsControllerStepV1429 = Schema.Struct({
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

export type TransactionsControllerSubmitTransactionV1PathParams = {
  readonly transactionId: string;
};

export const TransactionsControllerSubmitTransactionV1PathParams =
  Schema.Struct({
    transactionId: Schema.String.annotate({
      examples: ["550e8400-e29b-41d4-a716-446655440000"],
    }),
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

export type TransactionsControllerSubmitTransactionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export const TransactionsControllerSubmitTransactionV1429 = Schema.Struct({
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
