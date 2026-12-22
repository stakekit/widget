import { Schema } from "effect";

import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { EnterReviewIntake } from "../../../src/domain/yield-flow/enter-review-intake.ts";
import { ExitReviewIntake } from "../../../src/domain/yield-flow/exit-review-intake.ts";
import { ManageReviewIntake } from "../../../src/domain/yield-flow/manage-review-intake.ts";
import type { YieldFlowIntake } from "../../../src/features/yield-transaction-flow/model/review.ts";
import {
  confidentialYieldFixture,
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../fixtures/index.ts";

export const address = WalletAddress.make(
  "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7"
);

/** The connected wallet that made the intakes. */
export const owner = new WalletScopeKey({ address, network: "ethereum" });

/** The default Ethereum staking yield, paying gas in ETH. */
export const stake = yieldApiYieldFixture();

/** `stake` paying its deposits out in sETH, its share priced at `price` ETH. */
export const receiptStake = (price?: number) => {
  const { token } = yieldApiYieldDtoFixture();
  const shareToken = {
    ...token,
    address: "0x00000000000000000000000000000000000000e1",
    symbol: "sETH",
  };
  return yieldApiYieldFixture({
    outputToken: shareToken,
    ...(price === undefined
      ? {}
      : {
          state: {
            pricePerShareState: { price, quoteToken: token, shareToken },
          },
        }),
  });
};

/** An entry of `amount` ETH into `stake`, as Earn submits it. */
export const enterIntake = (amount = "1"): EnterReviewIntake =>
  Schema.decodeSync(EnterReviewIntake)({
    request: { address, yieldId: stake.id, arguments: { amount } },
    selectedToken: stake.token,
    network: "ethereum",
    selectedProviderOption: null,
    campaignStanding: { _tag: "Unknown" },
  });

/** `enterIntake` as Review reads it. */
export const enterFlow = (amount = "1"): YieldFlowIntake => ({
  _tag: "Enter",
  intake: enterIntake(amount),
});

/** An exit of `amount` ETH from `stake`, as its position submits it. */
export const exitFlow = (
  amount = "1"
): Extract<YieldFlowIntake, { _tag: "Exit" }> => ({
  _tag: "Exit",
  intake: Schema.decodeSync(ExitReviewIntake)({
    request: { address, yieldId: stake.id, arguments: { amount } },
    unstakeToken: stake.token,
    receiveToken: null,
    validatorAddresses: [],
    network: "ethereum",
  }),
});

/** A claim of `stake`'s rewards, as its position submits it. */
export const claimFlow = (): Extract<YieldFlowIntake, { _tag: "Manage" }> => ({
  _tag: "Manage",
  intake: Schema.decodeSync(ManageReviewIntake)({
    request: {
      action: "CLAIM_REWARDS",
      address,
      passthrough: "claim",
      yieldId: stake.id,
    },
    balanceType: "claimable",
    amount: null,
    balanceHidden: false,
    cancelReturnToken: null,
    confidentialHandle: null,
    interactedToken: stake.token,
    validatorAddresses: [],
    redelegatesTo: [],
    network: "ethereum",
  }),
});

/**
 * A previewed action of the owner's, of two transactions to sign, each
 * estimated at `gas` ETH.
 */
export const previewedAction = (gas = "0.001") =>
  yieldApiActionFixture({
    address,
    yieldId: stake.id,
    transactions: [0, 1].map((index) =>
      yieldApiTransactionFixture({
        id: `transaction-${index}`,
        type: index === 0 ? "APPROVAL" : "STAKE",
        status: "CREATED",
        stepIndex: index,
        unsignedTransaction: `unsigned-${index}`,
        gasEstimate: JSON.stringify({ amount: gas, token: stake.token }),
      })
    ),
  });

/** What Review read about `stake`, as it hands it to Steps and Complete. */
export const subject = {
  yieldDto: stake,
  validators: [],
  provider: null,
  prices: null,
  campaign: null,
} as const;

/** A confidential vault of USDC on Sepolia, paying gas in Sepolia ETH. */
export const vault = confidentialYieldFixture();

/** A deposit of 5 into `vault`: of its cUSDC asset, or of USDC it wraps first. */
export const vaultEnterFlow = (
  pick: "asset" | "underlying"
): YieldFlowIntake => {
  const token = pick === "asset" ? vault.inputTokens[0]! : vault.token;
  return {
    _tag: "Enter",
    intake: Schema.decodeSync(EnterReviewIntake)({
      request: {
        address,
        yieldId: vault.id,
        arguments: {
          amount: "5",
          ...(token.address === undefined ? {} : { inputToken: token.address }),
        },
      },
      selectedToken: token,
      network: "ethereum",
      selectedProviderOption: null,
      campaignStanding: { _tag: "Unknown" },
    }),
  };
};

/**
 * An exit of 7 shares from `vault`: paid out in `outputToken` at once (an
 * Instant Exit), else queued for the next redemption batch.
 */
export const vaultExitFlow = (outputToken?: string): YieldFlowIntake => ({
  _tag: "Exit",
  intake: Schema.decodeSync(ExitReviewIntake)({
    request: {
      address,
      yieldId: vault.id,
      arguments: {
        amount: "7",
        shareAmountRaw: "7000000",
        ...(outputToken === undefined ? {} : { outputToken }),
      },
    },
    unstakeToken: vault.token,
    receiveToken: null,
    validatorAddresses: [],
    network: "ethereum",
  }),
});

/** The unwrap withdrawal of `vault`'s withdrawable balance, still encrypted. */
export const vaultWithdrawFlow = (): YieldFlowIntake => ({
  _tag: "Manage",
  intake: Schema.decodeSync(ManageReviewIntake)({
    request: {
      action: "WITHDRAW",
      address,
      passthrough: "unwrap",
      yieldId: vault.id,
    },
    balanceType: "withdrawable",
    amount: null,
    balanceHidden: true,
    cancelReturnToken: null,
    confidentialHandle: `0x${"ab".repeat(32)}`,
    interactedToken: vault.token,
    validatorAddresses: [],
    redelegatesTo: [],
    network: "ethereum",
  }),
});

/** A previewed action of `vault`, its one transaction estimated at 0.01 ETH. */
export const vaultAction = yieldApiActionFixture({
  address,
  id: "vault-action",
  yieldId: vault.id,
  transactions: [
    yieldApiTransactionFixture({
      id: "deposit",
      network: "ethereum",
      status: "CREATED",
      stepIndex: 0,
      unsignedTransaction: "unsigned-deposit",
      gasEstimate: JSON.stringify({
        amount: "0.01",
        token: vault.mechanics.gasFeeToken,
      }),
    }),
  ],
});
