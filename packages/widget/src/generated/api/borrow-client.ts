// @ts-nocheck
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import type * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Schema from "effect/Schema";

export type IntegrationMetadataDto = {
  readonly description: string;
  readonly externalLink: string;
  readonly logoURI: string;
};

export type ArgumentSchemaDto = {
  readonly type?: string;
  readonly properties?: { readonly [x: string]: unknown };
  readonly required?: globalThis.ReadonlyArray<string>;
  readonly additionalProperties?: unknown;
  readonly items?: { readonly [x: string]: unknown };
  readonly enum?: globalThis.ReadonlyArray<string>;
  readonly default?: unknown;
  readonly notes?: string;
};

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

export type PositionStateDto = {
  readonly currentLtv: string;
  readonly liquidationThreshold: string;
  readonly healthFactor: string | null;
  readonly availableToBorrowUsd: string;
};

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
  readonly signablePayload?: string | { readonly [x: string]: unknown };
};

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

export type SubmitTransactionDto = {
  readonly signedPayload?: string;
  readonly transactionHash?: string;
};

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
  readonly details?: { readonly [x: string]: unknown };
};

export type IntegrationsControllerGetIntegrationsV1200 =
  globalThis.ReadonlyArray<IntegrationDto>;

export type IntegrationsControllerGetIntegrationsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type IntegrationsControllerGetIntegrationsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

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

export type MarketsControllerGetMarketsV1200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};

export type MarketsControllerGetMarketsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type MarketsControllerGetMarketsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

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

export type PositionsControllerGetPositionsV1200 = PositionDto;

export type PositionsControllerGetPositionsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type PositionsControllerGetPositionsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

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

export type ActionsControllerGetActionsV1200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};

export type ActionsControllerGetActionsV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type ActionsControllerGetActionsV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export type ActionsControllerExecuteActionV1RequestJson = ActionRequestDto;

export type ActionsControllerExecuteActionV1201 = ActionDto;

export type ActionsControllerExecuteActionV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type ActionsControllerExecuteActionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export type ActionsControllerGetActionV1PathParams = { readonly id: string };

export type ActionsControllerGetActionV1200 = ActionDto;

export type ActionsControllerGetActionV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type ActionsControllerGetActionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export type ActionsControllerStepV1PathParams = { readonly id: string };

export type ActionsControllerStepV1200 = ActionDto;

export type ActionsControllerStepV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type ActionsControllerStepV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export type TransactionsControllerSubmitTransactionV1PathParams = {
  readonly transactionId: string;
};

export type TransactionsControllerSubmitTransactionV1RequestJson =
  SubmitTransactionDto;

export type TransactionsControllerSubmitTransactionV1200 =
  SubmitTransactionResponseDto;

export type TransactionsControllerSubmitTransactionV1401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};

export type TransactionsControllerSubmitTransactionV1429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};

export interface OperationConfig {
  /**
   * Whether or not the response should be included in the value returned from
   * an operation.
   *
   * If set to `true`, a tuple of `[A, HttpClientResponse]` will be returned,
   * where `A` is the success type of the operation.
   *
   * If set to `false`, only the success type of the operation will be returned.
   */
  readonly includeResponse?: boolean | undefined;
}

/**
 * A utility type which optionally includes the response in the return result
 * of an operation based upon the value of the `includeResponse` configuration
 * option.
 */
export type WithOptionalResponse<
  A,
  Config extends OperationConfig | undefined,
> = Config extends {
  readonly includeResponse: true;
}
  ? [A, HttpClientResponse.HttpClientResponse]
  : Config extends { readonly includeResponse?: false | undefined } | undefined
    ? A
    : A | [A, HttpClientResponse.HttpClientResponse];

export const make = <E, R>(
  httpClient: HttpClient.HttpClient.With<E, R>,
  options: {
    readonly transformClient?:
      | ((
          client: HttpClient.HttpClient.With<E, R>
        ) => Effect.Effect<HttpClient.HttpClient.With<E, R>>)
      | undefined;
  } = {}
): BorrowApi<E, R> => {
  const unexpectedStatus = (response: HttpClientResponse.HttpClientResponse) =>
    Effect.flatMap(
      Effect.orElseSucceed(response.json, () => "Unexpected status code"),
      (description) =>
        Effect.fail(
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.StatusCodeError({
              request: response.request,
              response,
              description:
                typeof description === "string"
                  ? description
                  : JSON.stringify(description),
            }),
          })
        )
    );
  const withResponse =
    <Config extends OperationConfig>(config: Config | undefined) =>
    (
      f: (
        response: HttpClientResponse.HttpClientResponse
      ) => Effect.Effect<any, any>
    ): ((
      request: HttpClientRequest.HttpClientRequest
    ) => Effect.Effect<any, any, R>) => {
      const withOptionalResponse = (
        config?.includeResponse
          ? (response: HttpClientResponse.HttpClientResponse) =>
              Effect.map(f(response), (a) => [a, response])
          : (response: HttpClientResponse.HttpClientResponse) => f(response)
      ) as any;
      return options?.transformClient
        ? (request) =>
            Effect.flatMap(
              Effect.flatMap(options.transformClient!(httpClient), (client) =>
                client.execute(request)
              ),
              withOptionalResponse
            )
        : (request) =>
            Effect.flatMap(httpClient.execute(request), withOptionalResponse);
    };
  const __encodePathParam = (
    name: string,
    value: unknown,
    style: "simple" | "label" | "matrix",
    explode: boolean
  ): string => {
    const encode = (value: unknown): string => {
      if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      ) {
        throw new TypeError(
          "Path parameters must be scalars or arrays of scalars"
        );
      }
      return encodeURIComponent(String(value)).replace(
        /[!'()*]/g,
        (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase()
      );
    };
    const values = Array.isArray(value) ? value.map(encode) : [encode(value)];
    if (values.length === 0)
      throw new TypeError("Path parameter arrays must be non-empty");
    switch (style) {
      case "simple": {
        const result = values.join(",");
        if (result === "")
          throw new TypeError("Path parameters must be non-empty");
        return result;
      }
      case "label":
        return "." + values.join(explode ? "." : ",");
      case "matrix": {
        const prefix = ";" + encode(name);
        return explode
          ? values
              .map((value) => prefix + (value === "" ? "" : "=" + value))
              .join("")
          : prefix + "=" + values.join(",");
      }
    }
  };
  const __makePathRequest = (
    method: (url: string) => HttpClientRequest.HttpClientRequest,
    parameters: ReadonlyArray<unknown>,
    getPath: () => string
  ) =>
    Effect.suspend(() => {
      const fail = (description: string, cause?: unknown) =>
        Effect.fail(
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.InvalidUrlError({
              request: method(""),
              cause,
              description,
            }),
          })
        );
      if (
        parameters.some(
          (value) =>
            typeof value === "string" &&
            (value === "" || /^(?:\.|%2e){1,2}$/i.test(value))
        )
      ) {
        return fail(
          "Path parameters must be non-empty and cannot be dot segments"
        );
      }
      let path: string;
      try {
        path = getPath();
      } catch (cause) {
        return fail("Failed to encode path parameter", cause);
      }
      if (
        path.split("/").some((segment) => /^(?:\.|%2e){1,2}$/i.test(segment))
      ) {
        return fail("Request paths cannot contain dot segments");
      }
      return Effect.succeed(method(path));
    });
  const decodeBinary = (response: HttpClientResponse.HttpClientResponse) =>
    Effect.map(response.arrayBuffer, (buffer) => new Uint8Array(buffer));
  const decodeVoidError =
    <const Tag extends string>(tag: Tag) =>
    (response: HttpClientResponse.HttpClientResponse) =>
      Effect.fail(BorrowApiError(tag, undefined, response));
  const decodeSuccess = <A>(response: HttpClientResponse.HttpClientResponse) =>
    response.json as Effect.Effect<A, HttpClientError.HttpClientError>;
  const decodeVoid = (_response: HttpClientResponse.HttpClientResponse) =>
    Effect.void;
  const decodeError =
    <Tag extends string, E>(tag: Tag) =>
    (
      response: HttpClientResponse.HttpClientResponse
    ): Effect.Effect<
      never,
      BorrowApiError<Tag, E> | HttpClientError.HttpClientError
    > =>
      Effect.flatMap(
        response.json as Effect.Effect<E, HttpClientError.HttpClientError>,
        (cause) => Effect.fail(BorrowApiError(tag, cause, response))
      );
  const onRequest =
    <Config extends OperationConfig>(config: Config | undefined) =>
    (
      successCodes: ReadonlyArray<string>,
      errorCodes?: Record<string, string>,
      responseCodes: {
        readonly binary: ReadonlyArray<string>;
        readonly voidSuccess: ReadonlyArray<string>;
        readonly voidError: ReadonlyArray<string>;
      } = { binary: [], voidSuccess: [], voidError: [] }
    ) => {
      const cases: any = { orElse: unexpectedStatus };
      for (const code of successCodes) {
        cases[code] = decodeSuccess;
      }
      if (errorCodes) {
        for (const [code, tag] of Object.entries(errorCodes)) {
          cases[code] = decodeError(tag);
        }
      }
      for (const code of responseCodes.binary) {
        cases[code] = decodeBinary;
      }
      for (const code of responseCodes.voidSuccess) {
        cases[code] = decodeVoid;
      }
      for (const code of responseCodes.voidError) {
        cases[code] = decodeVoidError(code);
      }
      if (
        successCodes.length === 0 &&
        responseCodes.binary.length === 0 &&
        responseCodes.voidSuccess.length === 0
      ) {
        cases["2xx"] = decodeVoid;
      }
      return withResponse(config)(HttpClientResponse.matchStatus(cases) as any);
    };
  return {
    httpClient,
    IntegrationsControllerGetIntegrationsV1: (
      options: Parameters<
        BorrowApi["IntegrationsControllerGetIntegrationsV1"]
      >[0]
    ) =>
      HttpClientRequest.get("/v1/integrations").pipe(
        onRequest(options?.config)(["2xx"], {
          "401": "IntegrationsControllerGetIntegrationsV1401",
          "429": "IntegrationsControllerGetIntegrationsV1429",
        })
      ),
    MarketsControllerGetMarketsV1: (
      options: Parameters<BorrowApi["MarketsControllerGetMarketsV1"]>[0]
    ) =>
      HttpClientRequest.get("/v1/markets").pipe(
        HttpClientRequest.setUrlParams({
          offset: options?.params?.["offset"] as any,
          limit: options?.params?.["limit"] as any,
          integrationId: options?.params?.["integrationId"] as any,
          network: options?.params?.["network"] as any,
          scope: options?.params?.["scope"] as any,
        }),
        onRequest(options?.config)(["2xx"], {
          "401": "MarketsControllerGetMarketsV1401",
          "429": "MarketsControllerGetMarketsV1429",
        })
      ),
    PositionsControllerGetPositionsV1: (
      options: Parameters<BorrowApi["PositionsControllerGetPositionsV1"]>[0]
    ) =>
      HttpClientRequest.get("/v1/positions").pipe(
        HttpClientRequest.setUrlParams({
          integrationId: options.params["integrationId"] as any,
          network: options.params["network"] as any,
          address: options.params["address"] as any,
        }),
        onRequest(options.config)(["2xx"], {
          "401": "PositionsControllerGetPositionsV1401",
          "429": "PositionsControllerGetPositionsV1429",
        })
      ),
    ActionsControllerGetActionsV1: (
      options: Parameters<BorrowApi["ActionsControllerGetActionsV1"]>[0]
    ) =>
      HttpClientRequest.get("/v1/actions").pipe(
        HttpClientRequest.setUrlParams({
          offset: options.params["offset"] as any,
          limit: options.params["limit"] as any,
          address: options.params["address"] as any,
          integrationId: options.params["integrationId"] as any,
          network: options.params["network"] as any,
          action: options.params["action"] as any,
          status: options.params["status"] as any,
          statuses: options.params["statuses"] as any,
        }),
        onRequest(options.config)(["2xx"], {
          "401": "ActionsControllerGetActionsV1401",
          "429": "ActionsControllerGetActionsV1429",
        })
      ),
    ActionsControllerExecuteActionV1: (
      options: Parameters<BorrowApi["ActionsControllerExecuteActionV1"]>[0]
    ) =>
      HttpClientRequest.post("/v1/actions").pipe(
        HttpClientRequest.bodyJsonUnsafe(options.payload),
        onRequest(options.config)(["2xx"], {
          "401": "ActionsControllerExecuteActionV1401",
          "429": "ActionsControllerExecuteActionV1429",
        })
      ),
    ActionsControllerGetActionV1: (
      id,
      options: Parameters<BorrowApi["ActionsControllerGetActionV1"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [id],
        () => "/v1/actions/" + __encodePathParam("id", id, "simple", false) + ""
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            onRequest(options?.config)(
              ["2xx"],
              {
                "401": "ActionsControllerGetActionV1401",
                "429": "ActionsControllerGetActionV1429",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    ActionsControllerStepV1: (
      id,
      options: Parameters<BorrowApi["ActionsControllerStepV1"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.post,
        [id],
        () =>
          "/v1/actions/" +
          __encodePathParam("id", id, "simple", false) +
          "/step"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            onRequest(options?.config)(
              ["2xx"],
              {
                "401": "ActionsControllerStepV1401",
                "429": "ActionsControllerStepV1429",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    TransactionsControllerSubmitTransactionV1: (
      transactionId,
      options: Parameters<
        BorrowApi["TransactionsControllerSubmitTransactionV1"]
      >[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.post,
        [transactionId],
        () =>
          "/v1/transactions/" +
          __encodePathParam("transactionId", transactionId, "simple", false) +
          "/submit"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.bodyJsonUnsafe(options.payload),
            onRequest(options.config)(
              ["2xx"],
              {
                "401": "TransactionsControllerSubmitTransactionV1401",
                "429": "TransactionsControllerSubmitTransactionV1429",
              },
              { binary: [], voidSuccess: [], voidError: ["403", "404"] }
            )
          )
        )
      ),
  };
};

export interface BorrowApi<E = HttpClientError.HttpClientError, R = never> {
  readonly httpClient: HttpClient.HttpClient.With<E, R>;
  /**
   * List all integrations
   *
   * Retrieve a list of available lending/borrowing integrations (e.g., Aave, Spark, Morpho) with their supported actions and networks.
   */
  readonly IntegrationsControllerGetIntegrationsV1: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<IntegrationsControllerGetIntegrationsV1200, Config>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "IntegrationsControllerGetIntegrationsV1401",
          IntegrationsControllerGetIntegrationsV1401
        >
      | BorrowApiError<
          "IntegrationsControllerGetIntegrationsV1429",
          IntegrationsControllerGetIntegrationsV1429
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        IntegrationsControllerGetIntegrationsV1200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "IntegrationsControllerGetIntegrationsV1401",
          IntegrationsControllerGetIntegrationsV1401
        >
      | BorrowApiError<
          "IntegrationsControllerGetIntegrationsV1429",
          IntegrationsControllerGetIntegrationsV1429
        >,
      R
    >;
  };
  /**
   * List all lending markets
   *
   * Retrieve a paginated list of available lending markets across all supported integrations and networks. Each market represents a token that can be supplied or borrowed.
   */
  readonly MarketsControllerGetMarketsV1: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params?: MarketsControllerGetMarketsV1Params | undefined;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<MarketsControllerGetMarketsV1200, Config>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "MarketsControllerGetMarketsV1401",
          MarketsControllerGetMarketsV1401
        >
      | BorrowApiError<
          "MarketsControllerGetMarketsV1429",
          MarketsControllerGetMarketsV1429
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      options:
        | {
            readonly params?: MarketsControllerGetMarketsV1Params | undefined;
            readonly config?: Config | undefined;
          }
        | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        MarketsControllerGetMarketsV1200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "MarketsControllerGetMarketsV1401",
          MarketsControllerGetMarketsV1401
        >
      | BorrowApiError<
          "MarketsControllerGetMarketsV1429",
          MarketsControllerGetMarketsV1429
        >,
      R
    >;
  };
  /**
   * Get user positions
   *
   * Retrieve supply and borrow positions for a wallet on the given integration and network. For isolated-market integrations (Morpho, Lista), only markets the wallet acted on through this API are read; with none, an empty position is returned.
   */
  readonly PositionsControllerGetPositionsV1: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: PositionsControllerGetPositionsV1Params;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<PositionsControllerGetPositionsV1200, Config>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "PositionsControllerGetPositionsV1401",
          PositionsControllerGetPositionsV1401
        >
      | BorrowApiError<
          "PositionsControllerGetPositionsV1429",
          PositionsControllerGetPositionsV1429
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: PositionsControllerGetPositionsV1Params;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<
        PositionsControllerGetPositionsV1200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "PositionsControllerGetPositionsV1401",
          PositionsControllerGetPositionsV1401
        >
      | BorrowApiError<
          "PositionsControllerGetPositionsV1429",
          PositionsControllerGetPositionsV1429
        >,
      R
    >;
  };
  /**
   * List actions
   *
   * Get a paginated list of actions, with optional filtering by address, integration, status, etc.
   */
  readonly ActionsControllerGetActionsV1: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: ActionsControllerGetActionsV1Params;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerGetActionsV1200, Config>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "ActionsControllerGetActionsV1401",
          ActionsControllerGetActionsV1401
        >
      | BorrowApiError<
          "ActionsControllerGetActionsV1429",
          ActionsControllerGetActionsV1429
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: ActionsControllerGetActionsV1Params;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<
        ActionsControllerGetActionsV1200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "ActionsControllerGetActionsV1401",
          ActionsControllerGetActionsV1401
        >
      | BorrowApiError<
          "ActionsControllerGetActionsV1429",
          ActionsControllerGetActionsV1429
        >,
      R
    >;
  };
  /**
   * Execute a borrow action
   *
   * Generate unsigned transactions for a lending/borrowing action. Returns transaction(s) to sign. Submit each signed transaction via POST /transactions/:id/submit. For async multi-step flows (e.g., cross-chain bridges), hasNextStep will be true — call POST /actions/:id/step after confirmation to get the next transaction(s).
   */
  readonly ActionsControllerExecuteActionV1: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerExecuteActionV1RequestJson;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerExecuteActionV1201, Config>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "ActionsControllerExecuteActionV1401",
          ActionsControllerExecuteActionV1401
        >
      | BorrowApiError<
          "ActionsControllerExecuteActionV1429",
          ActionsControllerExecuteActionV1429
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerExecuteActionV1RequestJson;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<
        ActionsControllerExecuteActionV1201,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "ActionsControllerExecuteActionV1401",
          ActionsControllerExecuteActionV1401
        >
      | BorrowApiError<
          "ActionsControllerExecuteActionV1429",
          ActionsControllerExecuteActionV1429
        >,
      R
    >;
  };
  /**
   * Get action by ID
   *
   * Retrieve detailed information about a specific action including current status, transactions, and step progress.
   */
  readonly ActionsControllerGetActionV1: {
    <Config extends OperationConfig | undefined = undefined>(
      id: ActionsControllerGetActionV1PathParams["id"],
      options: { readonly config: Config }
    ): Effect.Effect<
      WithOptionalResponse<ActionsControllerGetActionV1200, Config>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "ActionsControllerGetActionV1401",
          ActionsControllerGetActionV1401
        >
      | BorrowApiError<
          "ActionsControllerGetActionV1429",
          ActionsControllerGetActionV1429
        >
      | BorrowApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      id: ActionsControllerGetActionV1PathParams["id"],
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<ActionsControllerGetActionV1200, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "ActionsControllerGetActionV1401",
          ActionsControllerGetActionV1401
        >
      | BorrowApiError<
          "ActionsControllerGetActionV1429",
          ActionsControllerGetActionV1429
        >
      | BorrowApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Get next step transaction(s)
   *
   * For async multi-step actions (e.g., cross-chain bridges, delayed withdrawals), retrieve the next transaction(s) after the previous step has been confirmed on-chain. Call this when hasNextStep is true on the action response.
   */
  readonly ActionsControllerStepV1: {
    <Config extends OperationConfig | undefined = undefined>(
      id: ActionsControllerStepV1PathParams["id"],
      options: { readonly config: Config }
    ): Effect.Effect<
      WithOptionalResponse<ActionsControllerStepV1200, Config>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<"ActionsControllerStepV1401", ActionsControllerStepV1401>
      | BorrowApiError<"ActionsControllerStepV1429", ActionsControllerStepV1429>
      | BorrowApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      id: ActionsControllerStepV1PathParams["id"],
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<ActionsControllerStepV1200, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<"ActionsControllerStepV1401", ActionsControllerStepV1401>
      | BorrowApiError<"ActionsControllerStepV1429", ActionsControllerStepV1429>
      | BorrowApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Submit signed transaction
   *
   * Submit a signed transaction. Provide signedPayload to have us broadcast it to the blockchain, or transactionHash if already submitted by the client.
   */
  readonly TransactionsControllerSubmitTransactionV1: {
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: TransactionsControllerSubmitTransactionV1PathParams["transactionId"],
      options: {
        readonly payload: TransactionsControllerSubmitTransactionV1RequestJson;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerSubmitTransactionV1200,
        Config
      >,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "TransactionsControllerSubmitTransactionV1401",
          TransactionsControllerSubmitTransactionV1401
        >
      | BorrowApiError<
          "TransactionsControllerSubmitTransactionV1429",
          TransactionsControllerSubmitTransactionV1429
        >
      | BorrowApiError<"403", undefined>
      | BorrowApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: TransactionsControllerSubmitTransactionV1PathParams["transactionId"],
      options: {
        readonly payload: TransactionsControllerSubmitTransactionV1RequestJson;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerSubmitTransactionV1200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | BorrowApiError<
          "TransactionsControllerSubmitTransactionV1401",
          TransactionsControllerSubmitTransactionV1401
        >
      | BorrowApiError<
          "TransactionsControllerSubmitTransactionV1429",
          TransactionsControllerSubmitTransactionV1429
        >
      | BorrowApiError<"403", undefined>
      | BorrowApiError<"404", undefined>,
      R
    >;
  };
}

export interface BorrowApiError<Tag extends string, E> {
  readonly _tag: Tag;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly response: HttpClientResponse.HttpClientResponse;
  readonly cause: E;
}

class BorrowApiErrorImpl extends Data.Error<{
  _tag: string;
  cause: any;
  request: HttpClientRequest.HttpClientRequest;
  response: HttpClientResponse.HttpClientResponse;
}> {}

export const BorrowApiError = <Tag extends string, E>(
  tag: Tag,
  cause: E,
  response: HttpClientResponse.HttpClientResponse
): BorrowApiError<Tag, E> =>
  new BorrowApiErrorImpl({
    _tag: tag,
    cause,
    response,
    request: response.request,
  }) as any;
