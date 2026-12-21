// @ts-nocheck
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import type * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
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
export type GetBalancesArgumentsDto = {
  readonly cAddressBech?: string;
  readonly pAddressBech?: string;
  readonly autoSweepDayOfMonth?: number;
  readonly autoSweepTimezone?: string;
};
export type BalanceType =
  | "active"
  | "entering"
  | "exiting"
  | "withdrawable"
  | "claimable"
  | "locked";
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
  readonly default?: unknown;
  readonly placeholder?: string;
  readonly minimum?: string | null;
  readonly maximum?: string | null;
  readonly isArray?: boolean;
};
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
export type RevShareDetailsDto = {
  readonly minRevShare: number;
  readonly maxRevShare: number;
};
export type ValidatorSubnetDto = {
  readonly id: number;
  readonly name?: string;
  readonly tokenSymbol?: string;
  readonly tvl?: string;
  readonly pricePerShare?: string;
};
export type YieldErrorDto = {
  readonly yieldId: string;
  readonly error: string;
};
export type YieldStatisticsDto = {
  readonly tvlUsd?: string | null;
  readonly tvl?: string | null;
  readonly tvlRaw?: string | null;
  readonly uniqueUsers?: number | null;
  readonly averagePositionSizeUsd?: string | null;
  readonly averagePositionSize?: string | null;
};
export type YieldRiskEntryDto = {
  readonly rating: string;
  readonly source: "credora" | "stakingRewards";
  readonly score: number | null;
};
export type YieldStatusDto = {
  readonly enter: boolean;
  readonly exit: boolean;
};
export type ERCStandards =
  | "ERC20"
  | "ERC4626"
  | "ERC721"
  | "ERC1155"
  | "ERC7984";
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
export type RewardSchedule =
  | "block"
  | "hour"
  | "day"
  | "week"
  | "month"
  | "era"
  | "epoch"
  | "campaign";
export type RewardClaiming = "auto" | "manual";
export type TimePeriodDto = { readonly seconds: number };
export type YieldFeeDto = {
  readonly deposit?: string;
  readonly withdrawal?: string;
  readonly management?: string;
  readonly performance?: string;
};
export type YieldEntryLimitsDto = {
  readonly minimum: string | null;
  readonly maximum: string | null;
  readonly subsequentMinimum: string | null;
};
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
export type YieldRoute = "primary" | "secondary";
export type SelfAttestationDocumentDto = {
  readonly name: string;
  readonly url: string;
};
export type PossibleFeeTakingMechanismsDto = {
  readonly depositFee: boolean;
  readonly managementFee: boolean;
  readonly performanceFee: boolean;
  readonly validatorRebates: boolean;
};
export type CuratorDto = {
  readonly name?: string | null;
  readonly description?: string | null;
  readonly logoURI?: string | null;
};
export type CapacityDto = {
  readonly current: string;
  readonly max?: string | null;
  readonly remaining?: string | null;
};
export type LiquidityStateDto = {
  readonly liquidity?: string | null;
  readonly utilization?: string | null;
};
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
export type PathLimitsDto = {
  readonly individualPer24h?: string;
  readonly globalPer24h?: string;
  readonly globalRemainingPer24h?: string;
  readonly maxFractionOfNav?: number;
  readonly liquidityBounded?: boolean;
  readonly availableLiquidity?: string;
  readonly minimumAmount?: string;
};
export type PathFeeDto = { readonly rate: number };
export type ExecutionContractsDto = {
  readonly enter?: ReadonlyArray<string>;
  readonly exit?: ReadonlyArray<string>;
};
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
export type YieldRewardAmountDto = {
  readonly amount: string;
  readonly amountRaw: string;
};
export type RewardRateSnapshotDto = {
  readonly timestamp: string;
  readonly rewardRate: string;
};
export type TvlHistoryResponseDto = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly yieldId: string;
  readonly interval: "day" | "week" | "month";
  readonly from: string;
  readonly to: string;
};
export type CampaignStatus = "draft" | "active" | "paused" | "ended";
export type CampaignRewardMode = "normal" | "compound";
export type CampaignRewardTotalsDto = {
  readonly earned: string;
  readonly paid: string;
  readonly unpaid: string;
};
export type CampaignQualificationStatus =
  | "qualified"
  | "below_threshold"
  | "not_eligible";
export type ExternalTransactionStatus =
  | "PENDING"
  | "BROADCASTED"
  | "CANCELLED"
  | "REJECTED"
  | "FAILED"
  | "EXPIRED";
export type ReportExternalTransactionDto = {
  readonly externalId: string;
  readonly status: "PENDING" | "CANCELLED" | "REJECTED" | "FAILED" | "EXPIRED";
};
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
    | { readonly [x: string]: unknown }
    | null;
  readonly annotatedTransaction?: { readonly [x: string]: unknown } | null;
  readonly structuredTransaction?: { readonly [x: string]: unknown } | null;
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
export type ShareTokenDto = {
  readonly address: string;
  readonly symbol: string;
  readonly decimals: number;
  readonly network: string;
};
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
export type SubmitHashDto = { readonly hash: string };
export type SubmitTransactionDto = { readonly signedTransaction: string };
export type KycStatusResponseDto = {
  readonly kycStatus:
    | "not_required"
    | "not_started"
    | "pending"
    | "approved"
    | "rejected";
  readonly authorizeUrl?: string;
};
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
export type HealthStatus = "OK" | "FAIL";
export type BalancesQueryDto = {
  readonly yieldId?: string;
  readonly address: string;
  readonly network: Networks;
  readonly arguments?: GetBalancesArgumentsDto;
};
export type YieldBalancesRequestDto = {
  readonly address: string;
  readonly arguments?: GetBalancesArgumentsDto;
};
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
export type ArgumentSchemaDto = {
  readonly fields: ReadonlyArray<ArgumentFieldDto>;
  readonly notes?: string;
};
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
export type PricePerShareStateDto = {
  readonly price: number;
  readonly shareToken: TokenDto;
  readonly quoteToken: TokenDto;
};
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
export type ConfirmedOutcomeOutgoingDto = {
  readonly amount: string;
  readonly amountRaw: string;
  readonly token: TokenDto;
};
export type OutcomeOutgoingDto = {
  readonly amount: string | null;
  readonly amountRaw: string | null;
  readonly token: TokenDto;
};
export type RevShareTiersDto = {
  readonly trial?: RevShareDetailsDto;
  readonly standard?: RevShareDetailsDto;
  readonly pro?: RevShareDetailsDto;
};
export type YieldRiskSummaryDto = {
  readonly ratings: ReadonlyArray<YieldRiskEntryDto>;
};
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
export type SettlementSpecDto = {
  readonly type: "atomic" | "next_business_day" | "cohort" | "cooldown";
  readonly marketDays?: number;
  readonly estimatedDuration?: TimePeriodDto;
  readonly estimatedSettlementAt?: string;
  readonly claimRequired?: boolean;
  readonly instantPortion?: number;
  readonly deferredDeliveryAt?: string;
};
export type AccrualSpecDto = {
  readonly startsAt:
    | "immediate"
    | "next_business_day"
    | "on_cycle_start"
    | "on_settlement";
  readonly startsAtDate?: string;
  readonly minimumHold?: TimePeriodDto;
};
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
export type SelfAttestationDto = {
  readonly documents: ReadonlyArray<SelfAttestationDocumentDto>;
  readonly notes?: string;
};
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
export type ConfirmedOutcomeIncomingDto = {
  readonly amount: string;
  readonly amountRaw: string;
  readonly token: ShareTokenDto;
  readonly status: "confirmed";
  readonly reason: string | null;
};
export type TransactionGasEstimateDto = {
  readonly amount: string | null;
  readonly token: TokenDto;
  readonly gasLimit?: string;
  readonly stepIndex: number;
  readonly type: TransactionType | null;
};
export type HealthStatusDto = {
  readonly status: HealthStatus;
  readonly timestamp: string;
};
export type BalancesRequestDto = {
  readonly queries: ReadonlyArray<BalancesQueryDto>;
};
export type YieldMechanicsArgumentsDto = {
  readonly enter?: ArgumentSchemaDto;
  readonly exit?: ArgumentSchemaDto;
  readonly manage?: { readonly [x: string]: ArgumentSchemaDto };
  readonly balance?: ArgumentSchemaDto;
};
export type RewardRateDto = {
  readonly total: number;
  readonly rateType: string;
  readonly components: ReadonlyArray<RewardDto>;
};
export type YieldStateDto = {
  readonly pricePerShareState?: PricePerShareStateDto;
  readonly concentratedLiquidityPoolState?: ConcentratedLiquidityPoolStateDto;
  readonly capacityState?: CapacityDto;
  readonly liquidityState?: LiquidityStateDto;
  readonly allocations?: ReadonlyArray<AllocationDto>;
};
export type OutcomeDto = {
  readonly incoming: ShareAmountValueDto;
  readonly outgoing: OutcomeOutgoingDto;
};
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
export type CreateActionDto = {
  readonly yieldId: string;
  readonly address: string;
  readonly arguments?: ActionArgumentsDto;
};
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
export type CampaignRewardsResponseDto = {
  readonly items: ReadonlyArray<CampaignRewardsDto>;
};
export type ConfirmedOutcomeDto = {
  readonly incoming: ConfirmedOutcomeIncomingDto;
  readonly outgoing: ConfirmedOutcomeOutgoingDto;
};
export type SimulationGasDto = {
  readonly amount: string | null;
  readonly token: TokenDto;
  readonly gasLimit?: string;
  readonly transactions: ReadonlyArray<TransactionGasEstimateDto>;
};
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
export type SideScheduleDto = {
  readonly paths: ReadonlyArray<SchedulePathDto>;
};
export type YieldRequirementsDto = {
  readonly kycRequired: boolean;
  readonly kyc?: KycMetadataDto;
};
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
export type ActionSimulationDto = {
  readonly gas: SimulationGasDto;
  readonly entryReserveEstimate?: string;
  readonly outcome?: OutcomeDto;
};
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
    readonly [x: string]: unknown;
  };
  readonly tokenId?: string;
  readonly shareAmount?: string;
  readonly shareAmountRaw?: string;
  readonly shareToken?: TokenDto;
  readonly isEncrypted?: boolean;
  readonly campaignId?: string;
};
export type InvestmentScheduleDto = {
  readonly timezone: string;
  readonly subscription: SideScheduleDto;
  readonly redemption: SideScheduleDto;
  readonly notes?: string;
};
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
      readonly [x: string]: unknown;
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
export type BalancesResponseDto = {
  readonly items: ReadonlyArray<YieldBalancesDto>;
  readonly errors: ReadonlyArray<YieldErrorDto>;
};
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
export type YieldsControllerGetYields200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export type YieldsControllerGetYields400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYields401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYields429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetYields500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetAggregateBalancesRequestJson =
  BalancesRequestDto;
export type YieldsControllerGetAggregateBalances200 = BalancesResponseDto;
export type YieldsControllerGetAggregateBalances400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetAggregateBalances401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetAggregateBalances429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetAggregateBalances500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYield200 = YieldDto;
export type YieldsControllerGetYield400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldBalancesRequestJson =
  YieldBalancesRequestDto;
export type YieldsControllerGetYieldBalances200 = YieldBalancesDto;
export type YieldsControllerGetYieldBalances400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldBalances401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldBalances429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetYieldBalances500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldRewardsSummaryParams = {
  readonly address: string;
  readonly feeConfigurationId?: string;
};
export type YieldsControllerGetYieldRewardsSummary200 =
  YieldRewardsSummaryResponseDto;
export type YieldsControllerGetYieldRewardsSummary401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldRewardsSummary429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetYieldRewardsSummary500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldRewardRateHistoryParams = {
  readonly offset?: number;
  readonly from?: string;
  readonly to?: string;
  readonly period?: "1d" | "7d" | "30d" | "90d" | "1y" | "all";
  readonly interval?: "day" | "week" | "month";
  readonly limit?: number;
};
export type YieldsControllerGetYieldRewardRateHistory200 =
  RewardRateHistoryResponseDto;
export type YieldsControllerGetYieldRewardRateHistory400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldRewardRateHistory401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldRewardRateHistory429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetYieldRewardRateHistory500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldTvlHistoryParams = {
  readonly offset?: number;
  readonly from?: string;
  readonly to?: string;
  readonly period?: "1d" | "7d" | "30d" | "90d" | "1y" | "all";
  readonly interval?: "day" | "week" | "month";
  readonly limit?: number;
  readonly feeConfigurationId?: string;
};
export type YieldsControllerGetYieldTvlHistory200 = TvlHistoryResponseDto;
export type YieldsControllerGetYieldTvlHistory400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldTvlHistory401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldTvlHistory429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetYieldTvlHistory500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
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
export type YieldsControllerGetYieldValidators200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export type YieldsControllerGetYieldValidators400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldValidators401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type YieldsControllerGetYieldValidators429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type YieldsControllerGetYieldValidators500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetProjectCampaignsParams = {
  readonly offset?: number;
  readonly limit?: number;
  readonly status?: "active" | "paused";
};
export type CampaignsControllerGetProjectCampaigns200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export type CampaignsControllerGetProjectCampaigns400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetProjectCampaigns401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetProjectCampaigns429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type CampaignsControllerGetProjectCampaigns500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetCampaignRewardsParams = {
  readonly address: string;
  readonly yieldId?: string;
};
export type CampaignsControllerGetCampaignRewards200 =
  CampaignRewardsResponseDto;
export type CampaignsControllerGetCampaignRewards400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetCampaignRewards401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetCampaignRewards429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type CampaignsControllerGetCampaignRewards500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetCampaignPayoutsParams = {
  readonly offset?: number;
  readonly limit?: number;
  readonly address: string;
};
export type CampaignsControllerGetCampaignPayouts200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export type CampaignsControllerGetCampaignPayouts400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetCampaignPayouts401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type CampaignsControllerGetCampaignPayouts429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type CampaignsControllerGetCampaignPayouts500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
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
export type ActionsControllerGetActions200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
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
export type ActionsControllerGetActions401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerGetActions429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ActionsControllerGetActions500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerGetAction200 = ActionDto;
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
export type ActionsControllerGetAction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerGetAction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ActionsControllerGetAction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerEnterYieldRequestJson = CreateActionDto;
export type ActionsControllerEnterYield201 = ActionDto;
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
export type ActionsControllerEnterYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerEnterYield403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerEnterYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ActionsControllerEnterYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerExitYieldRequestJson = CreateActionDto;
export type ActionsControllerExitYield201 = ActionDto;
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
export type ActionsControllerExitYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerExitYield403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerExitYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ActionsControllerExitYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerSimulateEnterRequestJson = CreateActionDto;
export type ActionsControllerSimulateEnter200 = ActionSimulationDto;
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
export type ActionsControllerSimulateEnter401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerSimulateEnter403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerSimulateEnter429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ActionsControllerSimulateEnter500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerSimulateExitRequestJson = CreateActionDto;
export type ActionsControllerSimulateExit200 = ActionSimulationDto;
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
export type ActionsControllerSimulateExit401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerSimulateExit403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerSimulateExit429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ActionsControllerSimulateExit500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerManageYieldRequestJson = CreateManageActionDto;
export type ActionsControllerManageYield201 = ActionDto;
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
export type ActionsControllerManageYield401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerManageYield403 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ActionsControllerManageYield429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ActionsControllerManageYield500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerReportExternalTransactionRequestJson =
  ReportExternalTransactionDto;
export type TransactionsControllerReportExternalTransaction200 = TransactionDto;
export type TransactionsControllerReportExternalTransaction400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerReportExternalTransaction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerReportExternalTransaction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type TransactionsControllerReportExternalTransaction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerSubmitTransactionHashRequestJson =
  SubmitHashDto;
export type TransactionsControllerSubmitTransactionHash200 = TransactionDto;
export type TransactionsControllerSubmitTransactionHash401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerSubmitTransactionHash429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type TransactionsControllerSubmitTransactionHash500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerSubmitTransactionRequestJson =
  SubmitTransactionDto;
export type TransactionsControllerSubmitTransaction201 = TransactionDto;
export type TransactionsControllerSubmitTransaction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerSubmitTransaction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type TransactionsControllerSubmitTransaction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerGetTransaction200 = TransactionDto;
export type TransactionsControllerGetTransaction400 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerGetTransaction401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type TransactionsControllerGetTransaction429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type TransactionsControllerGetTransaction500 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type KycControllerGetStatusParams = { readonly address: string };
export type KycControllerGetStatus200 = KycStatusResponseDto;
export type KycControllerGetStatus401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type KycControllerGetStatus429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type NetworksControllerGetNetworks200 = ReadonlyArray<NetworkDto>;
export type NetworksControllerGetNetworks401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type NetworksControllerGetNetworks429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type NetworksControllerGetNetworks500 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
};
export type ProvidersControllerGetProvidersParams = {
  readonly offset?: number;
  readonly limit?: number;
};
export type ProvidersControllerGetProviders200 = {
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly items?: never;
};
export type ProvidersControllerGetProviders400 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
  readonly validation?: { readonly message?: ReadonlyArray<string> };
};
export type ProvidersControllerGetProviders401 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
};
export type ProvidersControllerGetProviders429 = {
  readonly message?: string;
  readonly error?: string;
  readonly statusCode?: number;
  readonly retryAfter?: number;
};
export type ProvidersControllerGetProviders500 = {
  readonly statusCode?: number;
  readonly timestamp?: string;
  readonly path?: string;
  readonly message?: string;
};
export type HealthControllerHealth200 = HealthStatusDto;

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
): YieldApi<E, R> => {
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
  const __encodePathParam = encodeURIComponent;
  const __makePathRequest = (
    method: (url: string) => HttpClientRequest.HttpClientRequest,
    parameters: ReadonlyArray<string>,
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
          (value) => value === "" || /^(?:\.|%2e){1,2}$/i.test(value)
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
      Effect.fail(YieldApiError(tag, undefined, response));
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
      YieldApiError<Tag, E> | HttpClientError.HttpClientError
    > =>
      Effect.flatMap(
        response.json as Effect.Effect<E, HttpClientError.HttpClientError>,
        (cause) => Effect.fail(YieldApiError(tag, cause, response))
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
    YieldsControllerGetYields: (
      options: Parameters<YieldApi["YieldsControllerGetYields"]>[0]
    ) =>
      HttpClientRequest.get("/v1/yields").pipe(
        HttpClientRequest.setUrlParams({
          offset: options?.params?.["offset"] as any,
          limit: options?.params?.["limit"] as any,
          network: options?.params?.["network"] as any,
          chainId: options?.params?.["chainId"] as any,
          networks: options?.params?.["networks"] as any,
          yieldId: options?.params?.["yieldId"] as any,
          yieldIds: options?.params?.["yieldIds"] as any,
          type: options?.params?.["type"] as any,
          types: options?.params?.["types"] as any,
          hasCooldownPeriod: options?.params?.["hasCooldownPeriod"] as any,
          hasWarmupPeriod: options?.params?.["hasWarmupPeriod"] as any,
          token: options?.params?.["token"] as any,
          inputToken: options?.params?.["inputToken"] as any,
          inputTokens: options?.params?.["inputTokens"] as any,
          provider: options?.params?.["provider"] as any,
          providers: options?.params?.["providers"] as any,
          search: options?.params?.["search"] as any,
          prime: options?.params?.["prime"] as any,
          testnet: options?.params?.["testnet"] as any,
          sort: options?.params?.["sort"] as any,
        }),
        onRequest(options?.config)(["2xx"], {
          "400": "YieldsControllerGetYields400",
          "401": "YieldsControllerGetYields401",
          "429": "YieldsControllerGetYields429",
          "500": "YieldsControllerGetYields500",
        })
      ),
    YieldsControllerGetAggregateBalances: (
      options: Parameters<YieldApi["YieldsControllerGetAggregateBalances"]>[0]
    ) =>
      HttpClientRequest.post("/v1/yields/balances").pipe(
        HttpClientRequest.bodyJsonUnsafe(options.payload),
        onRequest(options.config)(["2xx"], {
          "400": "YieldsControllerGetAggregateBalances400",
          "401": "YieldsControllerGetAggregateBalances401",
          "429": "YieldsControllerGetAggregateBalances429",
          "500": "YieldsControllerGetAggregateBalances500",
        })
      ),
    YieldsControllerGetYield: (
      yieldId,
      options: Parameters<YieldApi["YieldsControllerGetYield"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [yieldId],
        () => "/v1/yields/" + __encodePathParam(yieldId) + ""
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            onRequest(options?.config)(
              ["2xx"],
              {
                "400": "YieldsControllerGetYield400",
                "401": "YieldsControllerGetYield401",
                "429": "YieldsControllerGetYield429",
                "500": "YieldsControllerGetYield500",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    YieldsControllerGetYieldBalances: (
      yieldId,
      options: Parameters<YieldApi["YieldsControllerGetYieldBalances"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.post,
        [yieldId],
        () => "/v1/yields/" + __encodePathParam(yieldId) + "/balances"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.bodyJsonUnsafe(options.payload),
            onRequest(options.config)(
              ["2xx"],
              {
                "400": "YieldsControllerGetYieldBalances400",
                "401": "YieldsControllerGetYieldBalances401",
                "429": "YieldsControllerGetYieldBalances429",
                "500": "YieldsControllerGetYieldBalances500",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    YieldsControllerGetYieldRewardsSummary: (
      yieldId,
      options: Parameters<YieldApi["YieldsControllerGetYieldRewardsSummary"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [yieldId],
        () => "/v1/yields/" + __encodePathParam(yieldId) + "/rewards/summary"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.setUrlParams({
              address: options.params["address"] as any,
              feeConfigurationId: options.params["feeConfigurationId"] as any,
            }),
            onRequest(options.config)(
              ["2xx"],
              {
                "401": "YieldsControllerGetYieldRewardsSummary401",
                "429": "YieldsControllerGetYieldRewardsSummary429",
                "500": "YieldsControllerGetYieldRewardsSummary500",
              },
              { binary: [], voidSuccess: [], voidError: ["400", "404"] }
            )
          )
        )
      ),
    YieldsControllerGetYieldRewardRateHistory: (
      yieldId,
      options: Parameters<
        YieldApi["YieldsControllerGetYieldRewardRateHistory"]
      >[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [yieldId],
        () =>
          "/v1/yields/" + __encodePathParam(yieldId) + "/reward-rate/history"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.setUrlParams({
              offset: options?.params?.["offset"] as any,
              from: options?.params?.["from"] as any,
              to: options?.params?.["to"] as any,
              period: options?.params?.["period"] as any,
              interval: options?.params?.["interval"] as any,
              limit: options?.params?.["limit"] as any,
            }),
            onRequest(options?.config)(
              ["2xx"],
              {
                "400": "YieldsControllerGetYieldRewardRateHistory400",
                "401": "YieldsControllerGetYieldRewardRateHistory401",
                "429": "YieldsControllerGetYieldRewardRateHistory429",
                "500": "YieldsControllerGetYieldRewardRateHistory500",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    YieldsControllerGetYieldTvlHistory: (
      yieldId,
      options: Parameters<YieldApi["YieldsControllerGetYieldTvlHistory"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [yieldId],
        () => "/v1/yields/" + __encodePathParam(yieldId) + "/tvl/history"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.setUrlParams({
              offset: options?.params?.["offset"] as any,
              from: options?.params?.["from"] as any,
              to: options?.params?.["to"] as any,
              period: options?.params?.["period"] as any,
              interval: options?.params?.["interval"] as any,
              limit: options?.params?.["limit"] as any,
              feeConfigurationId: options?.params?.[
                "feeConfigurationId"
              ] as any,
            }),
            onRequest(options?.config)(
              ["2xx"],
              {
                "400": "YieldsControllerGetYieldTvlHistory400",
                "401": "YieldsControllerGetYieldTvlHistory401",
                "429": "YieldsControllerGetYieldTvlHistory429",
                "500": "YieldsControllerGetYieldTvlHistory500",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    YieldsControllerGetYieldValidators: (
      yieldId,
      options: Parameters<YieldApi["YieldsControllerGetYieldValidators"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [yieldId],
        () => "/v1/yields/" + __encodePathParam(yieldId) + "/validators"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.setUrlParams({
              offset: options?.params?.["offset"] as any,
              limit: options?.params?.["limit"] as any,
              name: options?.params?.["name"] as any,
              address: options?.params?.["address"] as any,
              addresses: options?.params?.["addresses"] as any,
              provider: options?.params?.["provider"] as any,
              status: options?.params?.["status"] as any,
              preferred: options?.params?.["preferred"] as any,
            }),
            onRequest(options?.config)(
              ["2xx"],
              {
                "400": "YieldsControllerGetYieldValidators400",
                "401": "YieldsControllerGetYieldValidators401",
                "429": "YieldsControllerGetYieldValidators429",
                "500": "YieldsControllerGetYieldValidators500",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    CampaignsControllerGetProjectCampaigns: (
      options: Parameters<YieldApi["CampaignsControllerGetProjectCampaigns"]>[0]
    ) =>
      HttpClientRequest.get("/v1/campaigns").pipe(
        HttpClientRequest.setUrlParams({
          offset: options?.params?.["offset"] as any,
          limit: options?.params?.["limit"] as any,
          status: options?.params?.["status"] as any,
        }),
        onRequest(options?.config)(["2xx"], {
          "400": "CampaignsControllerGetProjectCampaigns400",
          "401": "CampaignsControllerGetProjectCampaigns401",
          "429": "CampaignsControllerGetProjectCampaigns429",
          "500": "CampaignsControllerGetProjectCampaigns500",
        })
      ),
    CampaignsControllerGetCampaignRewards: (
      options: Parameters<YieldApi["CampaignsControllerGetCampaignRewards"]>[0]
    ) =>
      HttpClientRequest.get("/v1/campaigns/rewards").pipe(
        HttpClientRequest.setUrlParams({
          address: options.params["address"] as any,
          yieldId: options.params["yieldId"] as any,
        }),
        onRequest(options.config)(["2xx"], {
          "400": "CampaignsControllerGetCampaignRewards400",
          "401": "CampaignsControllerGetCampaignRewards401",
          "429": "CampaignsControllerGetCampaignRewards429",
          "500": "CampaignsControllerGetCampaignRewards500",
        })
      ),
    CampaignsControllerGetCampaignPayouts: (
      campaignId,
      options: Parameters<YieldApi["CampaignsControllerGetCampaignPayouts"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [campaignId],
        () => "/v1/campaigns/" + __encodePathParam(campaignId) + "/payouts"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.setUrlParams({
              offset: options.params["offset"] as any,
              limit: options.params["limit"] as any,
              address: options.params["address"] as any,
            }),
            onRequest(options.config)(
              ["2xx"],
              {
                "400": "CampaignsControllerGetCampaignPayouts400",
                "401": "CampaignsControllerGetCampaignPayouts401",
                "429": "CampaignsControllerGetCampaignPayouts429",
                "500": "CampaignsControllerGetCampaignPayouts500",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    ActionsControllerGetActions: (
      options: Parameters<YieldApi["ActionsControllerGetActions"]>[0]
    ) =>
      HttpClientRequest.get("/v1/actions").pipe(
        HttpClientRequest.setUrlParams({
          offset: options.params["offset"] as any,
          limit: options.params["limit"] as any,
          address: options.params["address"] as any,
          status: options.params["status"] as any,
          statuses: options.params["statuses"] as any,
          intent: options.params["intent"] as any,
          type: options.params["type"] as any,
          yieldId: options.params["yieldId"] as any,
          yieldTypes: options.params["yieldTypes"] as any,
          network: options.params["network"] as any,
          pendingExternal: options.params["pendingExternal"] as any,
          includeExternalCancellations: options.params[
            "includeExternalCancellations"
          ] as any,
        }),
        onRequest(options.config)(["2xx"], {
          "400": "ActionsControllerGetActions400",
          "401": "ActionsControllerGetActions401",
          "429": "ActionsControllerGetActions429",
          "500": "ActionsControllerGetActions500",
        })
      ),
    ActionsControllerGetAction: (
      actionId,
      options: Parameters<YieldApi["ActionsControllerGetAction"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [actionId],
        () => "/v1/actions/" + __encodePathParam(actionId) + ""
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            onRequest(options?.config)(
              ["2xx"],
              {
                "400": "ActionsControllerGetAction400",
                "401": "ActionsControllerGetAction401",
                "429": "ActionsControllerGetAction429",
                "500": "ActionsControllerGetAction500",
              },
              { binary: [], voidSuccess: [], voidError: ["404", "503"] }
            )
          )
        )
      ),
    ActionsControllerEnterYield: (
      options: Parameters<YieldApi["ActionsControllerEnterYield"]>[0]
    ) =>
      HttpClientRequest.post("/v1/actions/enter").pipe(
        HttpClientRequest.bodyJsonUnsafe(options.payload),
        onRequest(options.config)(
          ["2xx"],
          {
            "400": "ActionsControllerEnterYield400",
            "401": "ActionsControllerEnterYield401",
            "403": "ActionsControllerEnterYield403",
            "429": "ActionsControllerEnterYield429",
            "500": "ActionsControllerEnterYield500",
          },
          { binary: [], voidSuccess: [], voidError: ["404", "412"] }
        )
      ),
    ActionsControllerExitYield: (
      options: Parameters<YieldApi["ActionsControllerExitYield"]>[0]
    ) =>
      HttpClientRequest.post("/v1/actions/exit").pipe(
        HttpClientRequest.bodyJsonUnsafe(options.payload),
        onRequest(options.config)(
          ["2xx"],
          {
            "400": "ActionsControllerExitYield400",
            "401": "ActionsControllerExitYield401",
            "403": "ActionsControllerExitYield403",
            "429": "ActionsControllerExitYield429",
            "500": "ActionsControllerExitYield500",
          },
          { binary: [], voidSuccess: [], voidError: ["404", "412"] }
        )
      ),
    ActionsControllerSimulateEnter: (
      options: Parameters<YieldApi["ActionsControllerSimulateEnter"]>[0]
    ) =>
      HttpClientRequest.post("/v1/actions/enter/simulate").pipe(
        HttpClientRequest.bodyJsonUnsafe(options.payload),
        onRequest(options.config)(
          ["2xx"],
          {
            "400": "ActionsControllerSimulateEnter400",
            "401": "ActionsControllerSimulateEnter401",
            "403": "ActionsControllerSimulateEnter403",
            "429": "ActionsControllerSimulateEnter429",
            "500": "ActionsControllerSimulateEnter500",
          },
          { binary: [], voidSuccess: [], voidError: ["404", "412"] }
        )
      ),
    ActionsControllerSimulateExit: (
      options: Parameters<YieldApi["ActionsControllerSimulateExit"]>[0]
    ) =>
      HttpClientRequest.post("/v1/actions/exit/simulate").pipe(
        HttpClientRequest.bodyJsonUnsafe(options.payload),
        onRequest(options.config)(
          ["2xx"],
          {
            "400": "ActionsControllerSimulateExit400",
            "401": "ActionsControllerSimulateExit401",
            "403": "ActionsControllerSimulateExit403",
            "429": "ActionsControllerSimulateExit429",
            "500": "ActionsControllerSimulateExit500",
          },
          { binary: [], voidSuccess: [], voidError: ["404", "412"] }
        )
      ),
    ActionsControllerManageYield: (
      options: Parameters<YieldApi["ActionsControllerManageYield"]>[0]
    ) =>
      HttpClientRequest.post("/v1/actions/manage").pipe(
        HttpClientRequest.bodyJsonUnsafe(options.payload),
        onRequest(options.config)(
          ["2xx"],
          {
            "400": "ActionsControllerManageYield400",
            "401": "ActionsControllerManageYield401",
            "403": "ActionsControllerManageYield403",
            "429": "ActionsControllerManageYield429",
            "500": "ActionsControllerManageYield500",
          },
          { binary: [], voidSuccess: [], voidError: ["404"] }
        )
      ),
    TransactionsControllerReportExternalTransaction: (
      transactionId,
      options: Parameters<
        YieldApi["TransactionsControllerReportExternalTransaction"]
      >[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.put,
        [transactionId],
        () =>
          "/v1/transactions/" + __encodePathParam(transactionId) + "/external"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.bodyJsonUnsafe(options.payload),
            onRequest(options.config)(
              ["2xx"],
              {
                "400": "TransactionsControllerReportExternalTransaction400",
                "401": "TransactionsControllerReportExternalTransaction401",
                "429": "TransactionsControllerReportExternalTransaction429",
                "500": "TransactionsControllerReportExternalTransaction500",
              },
              { binary: [], voidSuccess: [], voidError: ["404", "409", "412"] }
            )
          )
        )
      ),
    TransactionsControllerSubmitTransactionHash: (
      transactionId,
      options: Parameters<
        YieldApi["TransactionsControllerSubmitTransactionHash"]
      >[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.put,
        [transactionId],
        () =>
          "/v1/transactions/" +
          __encodePathParam(transactionId) +
          "/submit-hash"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.bodyJsonUnsafe(options.payload),
            onRequest(options.config)(
              ["2xx"],
              {
                "401": "TransactionsControllerSubmitTransactionHash401",
                "429": "TransactionsControllerSubmitTransactionHash429",
                "500": "TransactionsControllerSubmitTransactionHash500",
              },
              {
                binary: [],
                voidSuccess: [],
                voidError: ["400", "404", "409", "412", "503"],
              }
            )
          )
        )
      ),
    TransactionsControllerSubmitTransaction: (
      transactionId,
      options: Parameters<
        YieldApi["TransactionsControllerSubmitTransaction"]
      >[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.post,
        [transactionId],
        () => "/v1/transactions/" + __encodePathParam(transactionId) + "/submit"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.bodyJsonUnsafe(options.payload),
            onRequest(options.config)(
              ["2xx"],
              {
                "401": "TransactionsControllerSubmitTransaction401",
                "429": "TransactionsControllerSubmitTransaction429",
                "500": "TransactionsControllerSubmitTransaction500",
              },
              { binary: [], voidSuccess: [], voidError: ["400", "404", "412"] }
            )
          )
        )
      ),
    TransactionsControllerGetTransaction: (
      transactionId,
      options: Parameters<YieldApi["TransactionsControllerGetTransaction"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [transactionId],
        () => "/v1/transactions/" + __encodePathParam(transactionId) + ""
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            onRequest(options?.config)(
              ["2xx"],
              {
                "400": "TransactionsControllerGetTransaction400",
                "401": "TransactionsControllerGetTransaction401",
                "429": "TransactionsControllerGetTransaction429",
                "500": "TransactionsControllerGetTransaction500",
              },
              { binary: [], voidSuccess: [], voidError: ["404"] }
            )
          )
        )
      ),
    KycControllerGetStatus: (
      yieldId,
      options: Parameters<YieldApi["KycControllerGetStatus"]>[1]
    ) =>
      __makePathRequest(
        HttpClientRequest.get,
        [yieldId],
        () => "/v1/yields/" + __encodePathParam(yieldId) + "/kyc/status"
      ).pipe(
        Effect.flatMap((request) =>
          request.pipe(
            HttpClientRequest.setUrlParams({
              address: options.params["address"] as any,
            }),
            onRequest(options.config)(
              ["2xx"],
              {
                "401": "KycControllerGetStatus401",
                "429": "KycControllerGetStatus429",
              },
              { binary: [], voidSuccess: [], voidError: ["400", "404"] }
            )
          )
        )
      ),
    NetworksControllerGetNetworks: (
      options: Parameters<YieldApi["NetworksControllerGetNetworks"]>[0]
    ) =>
      HttpClientRequest.get("/v1/networks").pipe(
        onRequest(options?.config)(["2xx"], {
          "401": "NetworksControllerGetNetworks401",
          "429": "NetworksControllerGetNetworks429",
          "500": "NetworksControllerGetNetworks500",
        })
      ),
    ProvidersControllerGetProviders: (
      options: Parameters<YieldApi["ProvidersControllerGetProviders"]>[0]
    ) =>
      HttpClientRequest.get("/v1/providers").pipe(
        HttpClientRequest.setUrlParams({
          offset: options?.params?.["offset"] as any,
          limit: options?.params?.["limit"] as any,
        }),
        onRequest(options?.config)(["2xx"], {
          "400": "ProvidersControllerGetProviders400",
          "401": "ProvidersControllerGetProviders401",
          "429": "ProvidersControllerGetProviders429",
          "500": "ProvidersControllerGetProviders500",
        })
      ),
    HealthControllerHealth: (
      options: Parameters<YieldApi["HealthControllerHealth"]>[0]
    ) =>
      HttpClientRequest.get("/health").pipe(
        onRequest(options?.config)(["2xx"])
      ),
  };
};

export interface YieldApi<E = HttpClientError.HttpClientError, R = never> {
  readonly httpClient: HttpClient.HttpClient.With<E, R>;
  /**
   * Retrieve a paginated list of the yield opportunities enabled for the project that owns the API key. Yields that are not enabled for your project are not returned.
   */
  readonly YieldsControllerGetYields: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params?: YieldsControllerGetYieldsParams | undefined;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYields200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYields400",
          YieldsControllerGetYields400
        >
      | YieldApiError<
          "YieldsControllerGetYields401",
          YieldsControllerGetYields401
        >
      | YieldApiError<
          "YieldsControllerGetYields429",
          YieldsControllerGetYields429
        >
      | YieldApiError<
          "YieldsControllerGetYields500",
          YieldsControllerGetYields500
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      options:
        | {
            readonly params?: YieldsControllerGetYieldsParams | undefined;
            readonly config?: Config | undefined;
          }
        | undefined
    ): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYields200, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYields400",
          YieldsControllerGetYields400
        >
      | YieldApiError<
          "YieldsControllerGetYields401",
          YieldsControllerGetYields401
        >
      | YieldApiError<
          "YieldsControllerGetYields429",
          YieldsControllerGetYields429
        >
      | YieldApiError<
          "YieldsControllerGetYields500",
          YieldsControllerGetYields500
        >,
      R
    >;
  };
  /**
   * Retrieve balances for multiple wallet addresses across different networks and yield opportunities. Send an array of balance requests - each request can specify a yieldId (optional for chain scanning), address, network, and custom arguments. This is the same format as the single yield balance endpoint but in array form. Duplicate requests (same yieldId + address + network) are automatically deduplicated, with specific yield requests taking precedence over chain scans.
   */
  readonly YieldsControllerGetAggregateBalances: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: YieldsControllerGetAggregateBalancesRequestJson;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetAggregateBalances200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetAggregateBalances400",
          YieldsControllerGetAggregateBalances400
        >
      | YieldApiError<
          "YieldsControllerGetAggregateBalances401",
          YieldsControllerGetAggregateBalances401
        >
      | YieldApiError<
          "YieldsControllerGetAggregateBalances429",
          YieldsControllerGetAggregateBalances429
        >
      | YieldApiError<
          "YieldsControllerGetAggregateBalances500",
          YieldsControllerGetAggregateBalances500
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: YieldsControllerGetAggregateBalancesRequestJson;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<
        YieldsControllerGetAggregateBalances200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetAggregateBalances400",
          YieldsControllerGetAggregateBalances400
        >
      | YieldApiError<
          "YieldsControllerGetAggregateBalances401",
          YieldsControllerGetAggregateBalances401
        >
      | YieldApiError<
          "YieldsControllerGetAggregateBalances429",
          YieldsControllerGetAggregateBalances429
        >
      | YieldApiError<
          "YieldsControllerGetAggregateBalances500",
          YieldsControllerGetAggregateBalances500
        >,
      R
    >;
  };
  /**
   * Retrieve detailed information about a specific yield opportunity including APY, tokens, protocol details, and more.
   */
  readonly YieldsControllerGetYield: {
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: { readonly config: Config }
    ): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYield200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYield400",
          YieldsControllerGetYield400
        >
      | YieldApiError<
          "YieldsControllerGetYield401",
          YieldsControllerGetYield401
        >
      | YieldApiError<
          "YieldsControllerGetYield429",
          YieldsControllerGetYield429
        >
      | YieldApiError<
          "YieldsControllerGetYield500",
          YieldsControllerGetYield500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYield200, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYield400",
          YieldsControllerGetYield400
        >
      | YieldApiError<
          "YieldsControllerGetYield401",
          YieldsControllerGetYield401
        >
      | YieldApiError<
          "YieldsControllerGetYield429",
          YieldsControllerGetYield429
        >
      | YieldApiError<
          "YieldsControllerGetYield500",
          YieldsControllerGetYield500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Retrieve all balances associated with a yield opportunity for a specific wallet address, including active, pending, claimable, and withdrawable balances. The network is automatically determined from the yield configuration.
   */
  readonly YieldsControllerGetYieldBalances: {
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly payload: YieldsControllerGetYieldBalancesRequestJson;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYieldBalances200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldBalances400",
          YieldsControllerGetYieldBalances400
        >
      | YieldApiError<
          "YieldsControllerGetYieldBalances401",
          YieldsControllerGetYieldBalances401
        >
      | YieldApiError<
          "YieldsControllerGetYieldBalances429",
          YieldsControllerGetYieldBalances429
        >
      | YieldApiError<
          "YieldsControllerGetYieldBalances500",
          YieldsControllerGetYieldBalances500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly payload: YieldsControllerGetYieldBalancesRequestJson;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        YieldsControllerGetYieldBalances200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldBalances400",
          YieldsControllerGetYieldBalances400
        >
      | YieldApiError<
          "YieldsControllerGetYieldBalances401",
          YieldsControllerGetYieldBalances401
        >
      | YieldApiError<
          "YieldsControllerGetYieldBalances429",
          YieldsControllerGetYieldBalances429
        >
      | YieldApiError<
          "YieldsControllerGetYieldBalances500",
          YieldsControllerGetYieldBalances500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Returns base-token earnings for a wallet over fixed windows. Every window is measured from the request and ends at the last aggregated hour. last24H is the 24 hourly rows ending at the hour that contains the request, clipped to the last aggregated hour. last7D, last30D, and lastYear start at midnight UTC 7, 30, and 365 days before the request, so last7D is seven full UTC days plus the partial day up to the last aggregated hour, and lastYear is 365 days rather than a calendar year. total is all earnings through the last aggregated hour.
   */
  readonly YieldsControllerGetYieldRewardsSummary: {
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly params: YieldsControllerGetYieldRewardsSummaryParams;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYieldRewardsSummary200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldRewardsSummary401",
          YieldsControllerGetYieldRewardsSummary401
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardsSummary429",
          YieldsControllerGetYieldRewardsSummary429
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardsSummary500",
          YieldsControllerGetYieldRewardsSummary500
        >
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly params: YieldsControllerGetYieldRewardsSummaryParams;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        YieldsControllerGetYieldRewardsSummary200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldRewardsSummary401",
          YieldsControllerGetYieldRewardsSummary401
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardsSummary429",
          YieldsControllerGetYieldRewardsSummary429
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardsSummary500",
          YieldsControllerGetYieldRewardsSummary500
        >
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Returns a chronological time series of reward rate snapshots for the specified yield, suitable for charting and analytics. Supports configurable time ranges, sampling intervals (day/week/month), and pagination.
   */
  readonly YieldsControllerGetYieldRewardRateHistory: {
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly params?:
          | YieldsControllerGetYieldRewardRateHistoryParams
          | undefined;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        YieldsControllerGetYieldRewardRateHistory200,
        Config
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory400",
          YieldsControllerGetYieldRewardRateHistory400
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory401",
          YieldsControllerGetYieldRewardRateHistory401
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory429",
          YieldsControllerGetYieldRewardRateHistory429
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory500",
          YieldsControllerGetYieldRewardRateHistory500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options:
        | {
            readonly params?:
              | YieldsControllerGetYieldRewardRateHistoryParams
              | undefined;
            readonly config?: Config | undefined;
          }
        | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        YieldsControllerGetYieldRewardRateHistory200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory400",
          YieldsControllerGetYieldRewardRateHistory400
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory401",
          YieldsControllerGetYieldRewardRateHistory401
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory429",
          YieldsControllerGetYieldRewardRateHistory429
        >
      | YieldApiError<
          "YieldsControllerGetYieldRewardRateHistory500",
          YieldsControllerGetYieldRewardRateHistory500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Returns a chronological time series of Total Value Locked for the specified yield, expressed in underlying token units. Supports configurable time ranges, sampling intervals (day/week/month), and pagination.
   */
  readonly YieldsControllerGetYieldTvlHistory: {
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly params?: YieldsControllerGetYieldTvlHistoryParams | undefined;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYieldTvlHistory200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory400",
          YieldsControllerGetYieldTvlHistory400
        >
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory401",
          YieldsControllerGetYieldTvlHistory401
        >
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory429",
          YieldsControllerGetYieldTvlHistory429
        >
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory500",
          YieldsControllerGetYieldTvlHistory500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options:
        | {
            readonly params?:
              | YieldsControllerGetYieldTvlHistoryParams
              | undefined;
            readonly config?: Config | undefined;
          }
        | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        YieldsControllerGetYieldTvlHistory200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory400",
          YieldsControllerGetYieldTvlHistory400
        >
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory401",
          YieldsControllerGetYieldTvlHistory401
        >
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory429",
          YieldsControllerGetYieldTvlHistory429
        >
      | YieldApiError<
          "YieldsControllerGetYieldTvlHistory500",
          YieldsControllerGetYieldTvlHistory500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Retrieve a paginated list of validators available for staking or delegation for this yield opportunity.
   */
  readonly YieldsControllerGetYieldValidators: {
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly params?: YieldsControllerGetYieldValidatorsParams | undefined;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<YieldsControllerGetYieldValidators200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldValidators400",
          YieldsControllerGetYieldValidators400
        >
      | YieldApiError<
          "YieldsControllerGetYieldValidators401",
          YieldsControllerGetYieldValidators401
        >
      | YieldApiError<
          "YieldsControllerGetYieldValidators429",
          YieldsControllerGetYieldValidators429
        >
      | YieldApiError<
          "YieldsControllerGetYieldValidators500",
          YieldsControllerGetYieldValidators500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options:
        | {
            readonly params?:
              | YieldsControllerGetYieldValidatorsParams
              | undefined;
            readonly config?: Config | undefined;
          }
        | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        YieldsControllerGetYieldValidators200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "YieldsControllerGetYieldValidators400",
          YieldsControllerGetYieldValidators400
        >
      | YieldApiError<
          "YieldsControllerGetYieldValidators401",
          YieldsControllerGetYieldValidators401
        >
      | YieldApiError<
          "YieldsControllerGetYieldValidators429",
          YieldsControllerGetYieldValidators429
        >
      | YieldApiError<
          "YieldsControllerGetYieldValidators500",
          YieldsControllerGetYieldValidators500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Returns campaign metadata for every yield in the API key's project. Active includes upcoming campaigns.
   */
  readonly CampaignsControllerGetProjectCampaigns: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params?:
        | CampaignsControllerGetProjectCampaignsParams
        | undefined;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<CampaignsControllerGetProjectCampaigns200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns400",
          CampaignsControllerGetProjectCampaigns400
        >
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns401",
          CampaignsControllerGetProjectCampaigns401
        >
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns429",
          CampaignsControllerGetProjectCampaigns429
        >
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns500",
          CampaignsControllerGetProjectCampaigns500
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      options:
        | {
            readonly params?:
              | CampaignsControllerGetProjectCampaignsParams
              | undefined;
            readonly config?: Config | undefined;
          }
        | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        CampaignsControllerGetProjectCampaigns200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns400",
          CampaignsControllerGetProjectCampaigns400
        >
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns401",
          CampaignsControllerGetProjectCampaigns401
        >
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns429",
          CampaignsControllerGetProjectCampaigns429
        >
      | YieldApiError<
          "CampaignsControllerGetProjectCampaigns500",
          CampaignsControllerGetProjectCampaigns500
        >,
      R
    >;
  };
  /**
   * Returns earned, paid and unpaid campaign rewards for a wallet, one item per campaign in the API key's project that the wallet has accrued in. Unpaid is estimated from the campaign's released budget.
   */
  readonly CampaignsControllerGetCampaignRewards: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: CampaignsControllerGetCampaignRewardsParams;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<CampaignsControllerGetCampaignRewards200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards400",
          CampaignsControllerGetCampaignRewards400
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards401",
          CampaignsControllerGetCampaignRewards401
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards429",
          CampaignsControllerGetCampaignRewards429
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards500",
          CampaignsControllerGetCampaignRewards500
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: CampaignsControllerGetCampaignRewardsParams;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<
        CampaignsControllerGetCampaignRewards200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards400",
          CampaignsControllerGetCampaignRewards400
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards401",
          CampaignsControllerGetCampaignRewards401
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards429",
          CampaignsControllerGetCampaignRewards429
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignRewards500",
          CampaignsControllerGetCampaignRewards500
        >,
      R
    >;
  };
  /**
   * Returns the payout history of a wallet in a campaign. Pending payouts (approved, awaiting multisig execution) come first, then executed payouts, newest first.
   */
  readonly CampaignsControllerGetCampaignPayouts: {
    <Config extends OperationConfig | undefined = undefined>(
      campaignId: string,
      options: {
        readonly params: CampaignsControllerGetCampaignPayoutsParams;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<CampaignsControllerGetCampaignPayouts200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts400",
          CampaignsControllerGetCampaignPayouts400
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts401",
          CampaignsControllerGetCampaignPayouts401
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts429",
          CampaignsControllerGetCampaignPayouts429
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts500",
          CampaignsControllerGetCampaignPayouts500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      campaignId: string,
      options: {
        readonly params: CampaignsControllerGetCampaignPayoutsParams;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        CampaignsControllerGetCampaignPayouts200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts400",
          CampaignsControllerGetCampaignPayouts400
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts401",
          CampaignsControllerGetCampaignPayouts401
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts429",
          CampaignsControllerGetCampaignPayouts429
        >
      | YieldApiError<
          "CampaignsControllerGetCampaignPayouts500",
          CampaignsControllerGetCampaignPayouts500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Retrieve all actions performed by a user, with optional filtering by yield, status, category, etc. STALE actions that never reached the chain are excluded unless a status filter is provided. In the future, this may include personalized action recommendations.
   */
  readonly ActionsControllerGetActions: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: ActionsControllerGetActionsParams;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerGetActions200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerGetActions400",
          ActionsControllerGetActions400
        >
      | YieldApiError<
          "ActionsControllerGetActions401",
          ActionsControllerGetActions401
        >
      | YieldApiError<
          "ActionsControllerGetActions429",
          ActionsControllerGetActions429
        >
      | YieldApiError<
          "ActionsControllerGetActions500",
          ActionsControllerGetActions500
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params: ActionsControllerGetActionsParams;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerGetActions200, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerGetActions400",
          ActionsControllerGetActions400
        >
      | YieldApiError<
          "ActionsControllerGetActions401",
          ActionsControllerGetActions401
        >
      | YieldApiError<
          "ActionsControllerGetActions429",
          ActionsControllerGetActions429
        >
      | YieldApiError<
          "ActionsControllerGetActions500",
          ActionsControllerGetActions500
        >,
      R
    >;
  };
  /**
   * Retrieve detailed information about a specific action including current status, transactions, and execution details.
   */
  readonly ActionsControllerGetAction: {
    <Config extends OperationConfig | undefined = undefined>(
      actionId: string,
      options: { readonly config: Config }
    ): Effect.Effect<
      WithOptionalResponse<ActionsControllerGetAction200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerGetAction400",
          ActionsControllerGetAction400
        >
      | YieldApiError<
          "ActionsControllerGetAction401",
          ActionsControllerGetAction401
        >
      | YieldApiError<
          "ActionsControllerGetAction429",
          ActionsControllerGetAction429
        >
      | YieldApiError<
          "ActionsControllerGetAction500",
          ActionsControllerGetAction500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"503", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      actionId: string,
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<ActionsControllerGetAction200, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerGetAction400",
          ActionsControllerGetAction400
        >
      | YieldApiError<
          "ActionsControllerGetAction401",
          ActionsControllerGetAction401
        >
      | YieldApiError<
          "ActionsControllerGetAction429",
          ActionsControllerGetAction429
        >
      | YieldApiError<
          "ActionsControllerGetAction500",
          ActionsControllerGetAction500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"503", undefined>,
      R
    >;
  };
  /**
   * Generate the transactions needed to enter a yield position with the provided parameters.
   */
  readonly ActionsControllerEnterYield: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerEnterYieldRequestJson;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerEnterYield201, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerEnterYield400",
          ActionsControllerEnterYield400
        >
      | YieldApiError<
          "ActionsControllerEnterYield401",
          ActionsControllerEnterYield401
        >
      | YieldApiError<
          "ActionsControllerEnterYield403",
          ActionsControllerEnterYield403
        >
      | YieldApiError<
          "ActionsControllerEnterYield429",
          ActionsControllerEnterYield429
        >
      | YieldApiError<
          "ActionsControllerEnterYield500",
          ActionsControllerEnterYield500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerEnterYieldRequestJson;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerEnterYield201, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerEnterYield400",
          ActionsControllerEnterYield400
        >
      | YieldApiError<
          "ActionsControllerEnterYield401",
          ActionsControllerEnterYield401
        >
      | YieldApiError<
          "ActionsControllerEnterYield403",
          ActionsControllerEnterYield403
        >
      | YieldApiError<
          "ActionsControllerEnterYield429",
          ActionsControllerEnterYield429
        >
      | YieldApiError<
          "ActionsControllerEnterYield500",
          ActionsControllerEnterYield500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
  };
  /**
   * Generate the transactions needed to exit a yield position with the provided parameters.
   */
  readonly ActionsControllerExitYield: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerExitYieldRequestJson;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerExitYield201, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerExitYield400",
          ActionsControllerExitYield400
        >
      | YieldApiError<
          "ActionsControllerExitYield401",
          ActionsControllerExitYield401
        >
      | YieldApiError<
          "ActionsControllerExitYield403",
          ActionsControllerExitYield403
        >
      | YieldApiError<
          "ActionsControllerExitYield429",
          ActionsControllerExitYield429
        >
      | YieldApiError<
          "ActionsControllerExitYield500",
          ActionsControllerExitYield500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerExitYieldRequestJson;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerExitYield201, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerExitYield400",
          ActionsControllerExitYield400
        >
      | YieldApiError<
          "ActionsControllerExitYield401",
          ActionsControllerExitYield401
        >
      | YieldApiError<
          "ActionsControllerExitYield403",
          ActionsControllerExitYield403
        >
      | YieldApiError<
          "ActionsControllerExitYield429",
          ActionsControllerExitYield429
        >
      | YieldApiError<
          "ActionsControllerExitYield500",
          ActionsControllerExitYield500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
  };
  /**
   * Simulates an enter action without creating or persisting an action or transactions. The response includes gas and may include an expected receipt/share amount when the yield exposes a quote capability. A 200 does not guarantee the action would succeed on-chain — construction-level prechecks may be skipped during simulation.
   */
  readonly ActionsControllerSimulateEnter: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerSimulateEnterRequestJson;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerSimulateEnter200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerSimulateEnter400",
          ActionsControllerSimulateEnter400
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter401",
          ActionsControllerSimulateEnter401
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter403",
          ActionsControllerSimulateEnter403
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter429",
          ActionsControllerSimulateEnter429
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter500",
          ActionsControllerSimulateEnter500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerSimulateEnterRequestJson;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<
        ActionsControllerSimulateEnter200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerSimulateEnter400",
          ActionsControllerSimulateEnter400
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter401",
          ActionsControllerSimulateEnter401
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter403",
          ActionsControllerSimulateEnter403
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter429",
          ActionsControllerSimulateEnter429
        >
      | YieldApiError<
          "ActionsControllerSimulateEnter500",
          ActionsControllerSimulateEnter500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
  };
  /**
   * Simulates an exit action without creating or persisting an action or transactions. This phase returns gas only; receipt/share quotes are available only for enter simulations. A 200 does not guarantee the action would succeed on-chain — construction-level prechecks may be skipped during simulation.
   */
  readonly ActionsControllerSimulateExit: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerSimulateExitRequestJson;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerSimulateExit200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerSimulateExit400",
          ActionsControllerSimulateExit400
        >
      | YieldApiError<
          "ActionsControllerSimulateExit401",
          ActionsControllerSimulateExit401
        >
      | YieldApiError<
          "ActionsControllerSimulateExit403",
          ActionsControllerSimulateExit403
        >
      | YieldApiError<
          "ActionsControllerSimulateExit429",
          ActionsControllerSimulateExit429
        >
      | YieldApiError<
          "ActionsControllerSimulateExit500",
          ActionsControllerSimulateExit500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerSimulateExitRequestJson;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<
        ActionsControllerSimulateExit200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerSimulateExit400",
          ActionsControllerSimulateExit400
        >
      | YieldApiError<
          "ActionsControllerSimulateExit401",
          ActionsControllerSimulateExit401
        >
      | YieldApiError<
          "ActionsControllerSimulateExit403",
          ActionsControllerSimulateExit403
        >
      | YieldApiError<
          "ActionsControllerSimulateExit429",
          ActionsControllerSimulateExit429
        >
      | YieldApiError<
          "ActionsControllerSimulateExit500",
          ActionsControllerSimulateExit500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
  };
  /**
   * Generate the transactions needed to perform management actions on a yield position.
   */
  readonly ActionsControllerManageYield: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerManageYieldRequestJson;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerManageYield201, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerManageYield400",
          ActionsControllerManageYield400
        >
      | YieldApiError<
          "ActionsControllerManageYield401",
          ActionsControllerManageYield401
        >
      | YieldApiError<
          "ActionsControllerManageYield403",
          ActionsControllerManageYield403
        >
      | YieldApiError<
          "ActionsControllerManageYield429",
          ActionsControllerManageYield429
        >
      | YieldApiError<
          "ActionsControllerManageYield500",
          ActionsControllerManageYield500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly payload: ActionsControllerManageYieldRequestJson;
      readonly config?: Config | undefined;
    }): Effect.Effect<
      WithOptionalResponse<ActionsControllerManageYield201, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ActionsControllerManageYield400",
          ActionsControllerManageYield400
        >
      | YieldApiError<
          "ActionsControllerManageYield401",
          ActionsControllerManageYield401
        >
      | YieldApiError<
          "ActionsControllerManageYield403",
          ActionsControllerManageYield403
        >
      | YieldApiError<
          "ActionsControllerManageYield429",
          ActionsControllerManageYield429
        >
      | YieldApiError<
          "ActionsControllerManageYield500",
          ActionsControllerManageYield500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Register the host wallet's request ID once it accepts this transaction but has not broadcast it yet (PENDING), or report that the request ended unsuccessfully. Repeating the same registration is a no-op. After broadcast, submit the hash with submit-hash.
   */
  readonly TransactionsControllerReportExternalTransaction: {
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: {
        readonly payload: TransactionsControllerReportExternalTransactionRequestJson;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerReportExternalTransaction200,
        Config
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction400",
          TransactionsControllerReportExternalTransaction400
        >
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction401",
          TransactionsControllerReportExternalTransaction401
        >
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction429",
          TransactionsControllerReportExternalTransaction429
        >
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction500",
          TransactionsControllerReportExternalTransaction500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"409", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: {
        readonly payload: TransactionsControllerReportExternalTransactionRequestJson;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerReportExternalTransaction200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction400",
          TransactionsControllerReportExternalTransaction400
        >
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction401",
          TransactionsControllerReportExternalTransaction401
        >
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction429",
          TransactionsControllerReportExternalTransaction429
        >
      | YieldApiError<
          "TransactionsControllerReportExternalTransaction500",
          TransactionsControllerReportExternalTransaction500
        >
      | YieldApiError<"404", undefined>
      | YieldApiError<"409", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
  };
  /**
   * Submit the transaction hash after broadcasting a transaction to the blockchain. This updates the transaction status and enables tracking.
   */
  readonly TransactionsControllerSubmitTransactionHash: {
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: {
        readonly payload: TransactionsControllerSubmitTransactionHashRequestJson;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerSubmitTransactionHash200,
        Config
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerSubmitTransactionHash401",
          TransactionsControllerSubmitTransactionHash401
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransactionHash429",
          TransactionsControllerSubmitTransactionHash429
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransactionHash500",
          TransactionsControllerSubmitTransactionHash500
        >
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>
      | YieldApiError<"409", undefined>
      | YieldApiError<"412", undefined>
      | YieldApiError<"503", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: {
        readonly payload: TransactionsControllerSubmitTransactionHashRequestJson;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerSubmitTransactionHash200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerSubmitTransactionHash401",
          TransactionsControllerSubmitTransactionHash401
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransactionHash429",
          TransactionsControllerSubmitTransactionHash429
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransactionHash500",
          TransactionsControllerSubmitTransactionHash500
        >
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>
      | YieldApiError<"409", undefined>
      | YieldApiError<"412", undefined>
      | YieldApiError<"503", undefined>,
      R
    >;
  };
  /**
   * Submit the transaction to the blockchain.
   */
  readonly TransactionsControllerSubmitTransaction: {
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: {
        readonly payload: TransactionsControllerSubmitTransactionRequestJson;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<TransactionsControllerSubmitTransaction201, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerSubmitTransaction401",
          TransactionsControllerSubmitTransaction401
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransaction429",
          TransactionsControllerSubmitTransaction429
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransaction500",
          TransactionsControllerSubmitTransaction500
        >
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: {
        readonly payload: TransactionsControllerSubmitTransactionRequestJson;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerSubmitTransaction201,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerSubmitTransaction401",
          TransactionsControllerSubmitTransaction401
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransaction429",
          TransactionsControllerSubmitTransaction429
        >
      | YieldApiError<
          "TransactionsControllerSubmitTransaction500",
          TransactionsControllerSubmitTransaction500
        >
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>
      | YieldApiError<"412", undefined>,
      R
    >;
  };
  /**
   * Retrieve detailed information about a specific transaction including current status, hash, and execution details.
   */
  readonly TransactionsControllerGetTransaction: {
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: { readonly config: Config }
    ): Effect.Effect<
      WithOptionalResponse<TransactionsControllerGetTransaction200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerGetTransaction400",
          TransactionsControllerGetTransaction400
        >
      | YieldApiError<
          "TransactionsControllerGetTransaction401",
          TransactionsControllerGetTransaction401
        >
      | YieldApiError<
          "TransactionsControllerGetTransaction429",
          TransactionsControllerGetTransaction429
        >
      | YieldApiError<
          "TransactionsControllerGetTransaction500",
          TransactionsControllerGetTransaction500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      transactionId: string,
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        TransactionsControllerGetTransaction200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "TransactionsControllerGetTransaction400",
          TransactionsControllerGetTransaction400
        >
      | YieldApiError<
          "TransactionsControllerGetTransaction401",
          TransactionsControllerGetTransaction401
        >
      | YieldApiError<
          "TransactionsControllerGetTransaction429",
          TransactionsControllerGetTransaction429
        >
      | YieldApiError<
          "TransactionsControllerGetTransaction500",
          TransactionsControllerGetTransaction500
        >
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Returns the normalized KYC status for the given address. Yields without a KYC requirement return not_required.
   */
  readonly KycControllerGetStatus: {
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly params: KycControllerGetStatusParams;
        readonly config: Config;
      }
    ): Effect.Effect<
      WithOptionalResponse<KycControllerGetStatus200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<"KycControllerGetStatus401", KycControllerGetStatus401>
      | YieldApiError<"KycControllerGetStatus429", KycControllerGetStatus429>
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      yieldId: string,
      options: {
        readonly params: KycControllerGetStatusParams;
        readonly config?: Config | undefined;
      }
    ): Effect.Effect<
      WithOptionalResponse<KycControllerGetStatus200, Config | undefined>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<"KycControllerGetStatus401", KycControllerGetStatus401>
      | YieldApiError<"KycControllerGetStatus429", KycControllerGetStatus429>
      | YieldApiError<"400", undefined>
      | YieldApiError<"404", undefined>,
      R
    >;
  };
  /**
   * Retrieve networks with enabled yield opportunities for the authenticated project.
   */
  readonly NetworksControllerGetNetworks: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<NetworksControllerGetNetworks200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "NetworksControllerGetNetworks401",
          NetworksControllerGetNetworks401
        >
      | YieldApiError<
          "NetworksControllerGetNetworks429",
          NetworksControllerGetNetworks429
        >
      | YieldApiError<
          "NetworksControllerGetNetworks500",
          NetworksControllerGetNetworks500
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        NetworksControllerGetNetworks200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "NetworksControllerGetNetworks401",
          NetworksControllerGetNetworks401
        >
      | YieldApiError<
          "NetworksControllerGetNetworks429",
          NetworksControllerGetNetworks429
        >
      | YieldApiError<
          "NetworksControllerGetNetworks500",
          NetworksControllerGetNetworks500
        >,
      R
    >;
  };
  /**
   * Returns a paginated list of all providers, including both protocol and validator providers.
   */
  readonly ProvidersControllerGetProviders: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly params?: ProvidersControllerGetProvidersParams | undefined;
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<ProvidersControllerGetProviders200, Config>,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ProvidersControllerGetProviders400",
          ProvidersControllerGetProviders400
        >
      | YieldApiError<
          "ProvidersControllerGetProviders401",
          ProvidersControllerGetProviders401
        >
      | YieldApiError<
          "ProvidersControllerGetProviders429",
          ProvidersControllerGetProviders429
        >
      | YieldApiError<
          "ProvidersControllerGetProviders500",
          ProvidersControllerGetProviders500
        >,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      options:
        | {
            readonly params?: ProvidersControllerGetProvidersParams | undefined;
            readonly config?: Config | undefined;
          }
        | undefined
    ): Effect.Effect<
      WithOptionalResponse<
        ProvidersControllerGetProviders200,
        Config | undefined
      >,
      | E
      | HttpClientError.HttpClientError
      | YieldApiError<
          "ProvidersControllerGetProviders400",
          ProvidersControllerGetProviders400
        >
      | YieldApiError<
          "ProvidersControllerGetProviders401",
          ProvidersControllerGetProviders401
        >
      | YieldApiError<
          "ProvidersControllerGetProviders429",
          ProvidersControllerGetProviders429
        >
      | YieldApiError<
          "ProvidersControllerGetProviders500",
          ProvidersControllerGetProviders500
        >,
      R
    >;
  };
  /**
   * Get the health status of the yield API with current timestamp
   */
  readonly HealthControllerHealth: {
    <Config extends OperationConfig | undefined = undefined>(options: {
      readonly config: Config;
    }): Effect.Effect<
      WithOptionalResponse<HealthControllerHealth200, Config>,
      E | HttpClientError.HttpClientError,
      R
    >;
    <Config extends OperationConfig | undefined = undefined>(
      options: { readonly config?: Config | undefined } | undefined
    ): Effect.Effect<
      WithOptionalResponse<HealthControllerHealth200, Config | undefined>,
      E | HttpClientError.HttpClientError,
      R
    >;
  };
}

export interface YieldApiError<Tag extends string, E> {
  readonly _tag: Tag;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly response: HttpClientResponse.HttpClientResponse;
  readonly cause: E;
}

class YieldApiErrorImpl extends Data.Error<{
  _tag: string;
  cause: any;
  request: HttpClientRequest.HttpClientRequest;
  response: HttpClientResponse.HttpClientResponse;
}> {}

export const YieldApiError = <Tag extends string, E>(
  tag: Tag,
  cause: E,
  response: HttpClientResponse.HttpClientResponse
): YieldApiError<Tag, E> =>
  new YieldApiErrorImpl({
    _tag: tag,
    cause,
    response,
    request: response.request,
  }) as any;
