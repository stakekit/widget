/**
 * A Borrow flow's fixtures: a new borrow on Base from the Borrow entry, a
 * market position's withdrawal, and the Borrow API's action for them.
 */
import { Schema } from "effect";

import type {
  BorrowEntryFlowDetails,
  BorrowReview,
} from "../../../src/domain/borrow-flow/review-intake.ts";
import { ActionCommand } from "../../../src/domain/borrow/action-command.ts";
import { Action } from "../../../src/domain/borrow/action.ts";
import { MarketId } from "../../../src/domain/borrow/ids.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  makeBorrowCollateralTokenDto,
  makeBorrowMarket,
} from "../../fixtures/borrow.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
export const owner = new WalletScopeKey({ address, network: "base" });

export const borrowEntryFlowMarket = makeBorrowMarket({
  collateralTokens: [
    makeBorrowCollateralTokenDto({
      liquidationThreshold: "0.86",
      maxLtv: "0.77",
      priceUsd: "60000",
      supplyRate: "0",
      token: {
        address: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf",
        decimals: 8,
        name: "Coinbase Wrapped BTC",
        symbol: "cbBTC",
      },
    }),
  ],
  id: "morpho-blue-borrow-base-cbbtc-usdc-86",
  integrationId: "morpho-blue",
  loanToken: {
    address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    decimals: 6,
    name: "USD Coin",
    symbol: "USDC",
  },
  network: "base",
  poolAddress: "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb",
  type: "isolated",
});

export const borrowEntryFlowDetails: BorrowEntryFlowDetails = {
  collateralToken: borrowEntryFlowMarket.collateralTokens[0] ?? null,
  integration: null,
  market: borrowEntryFlowMarket,
};

export const borrowEntryFlowEntry = {
  _tag: "BorrowEntry",
  details: borrowEntryFlowDetails,
} as const;

const command = Schema.decodeSync(ActionCommand)({
  action: "borrow",
  address,
  args: {
    amount: "25",
    marketId: borrowEntryFlowMarket.id,
    tokenAddress: "0x0000000000000000000000000000000000000002",
  },
  integrationId: "morpho-blue",
});

/** Borrowing 25 USDC against 0.5 cbBTC, with risk unavailable. */
export const borrowReview: BorrowReview = {
  command,
  riskVerdict: { _tag: "Allow" },
  summary: {
    action: "borrowAndSupply",
    borrowAmount: "25",
    debtPrincipalAmount: "25",
    loanTokenPriceUsd: "1",
    originationFeeAmount: "0",
    collateralAmount: "0.5",
    collateralFeeAmount: "0.025",
    collateralTokenSymbol: "cbBTC",
    effectiveCollateralAmount: "0.475",
    existingCollateralUsd: "1000",
    existingDebtUsd: "400",
    loanTokenSymbol: "USDC",
    marketLabel: "cbBTC / USDC",
    network: "base",
    projectedCollateralUsd: "1500",
    projectedDebtUsd: "425",
    providerName: "Morpho Blue",
    riskStatus: "unavailable",
    warnings: [],
  },
};

export const positionMarketId = MarketId.make("market-position-1");

/** Withdrawing 2 USDC of a market position's collateral. */
export const withdrawReview: BorrowReview = {
  command: Schema.decodeSync(ActionCommand)({
    action: "withdraw",
    address,
    args: {
      amount: "2",
      marketId: positionMarketId,
      tokenAddress: "0x0000000000000000000000000000000000000003",
    },
    integrationId: "morpho-blue",
  }),
  riskVerdict: { _tag: "Allow" },
  summary: {
    action: "withdraw",
    suppliedBalance: { before: "2", after: "0" },
    amountUsd: "2",
    collateralAmount: "2",
    collateralTokenSymbol: "USDC",
    existingCollateralUsd: "2",
    marketLabel: "USDC",
    network: "base",
    projectedCollateralUsd: "0",
    providerName: "Aave V3",
    riskStatus: "unavailable",
    warnings: [],
  },
};

type ActionDto = typeof Action.Encoded;
type TransactionDto = ActionDto["transactions"][number];

export const transaction = (
  overrides: Partial<TransactionDto> = {}
): TransactionDto => ({
  address,
  chainId: "8453",
  id: "tx-1",
  network: "base",
  signablePayload: JSON.stringify({
    data: "0xabcdef",
    from: address,
    gasLimit: "21000",
    to: "0x0000000000000000000000000000000000000002",
    value: "0",
  }),
  signingFormat: "EVM_TRANSACTION",
  status: "WAITING_FOR_SIGNATURE",
  type: "BORROW",
  ...overrides,
});

/** The Borrow API's action, as it encodes it. */
export const actionDto = (overrides: Partial<ActionDto> = {}): ActionDto => ({
  action: "borrow",
  address,
  currentStep: 1,
  hasNextStep: false,
  id: "action-1",
  integrationId: "morpho-blue",
  rawArguments: command.args,
  status: "CREATED",
  totalSteps: 1,
  transactions: [transaction()],
  ...overrides,
});

export const borrowAction = (overrides: Partial<ActionDto> = {}) =>
  Schema.decodeSync(Action)(actionDto(overrides));
