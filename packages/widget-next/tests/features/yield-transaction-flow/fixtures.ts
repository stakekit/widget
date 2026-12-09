import { Schema } from "effect";

import { WalletAddress } from "#legacy/domain/identity/identifiers.ts";
import { WalletScopeKey } from "#legacy/domain/wallet/wallet-scope.ts";

import { EnterReviewIntake } from "../../../src/domain/yield-flow/enter-review-intake.ts";
import { ExitReviewIntake } from "../../../src/domain/yield-flow/exit-review-intake.ts";
import type { YieldFlowIntake } from "../../../src/features/yield-transaction-flow/model/review.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiYieldFixture,
} from "../../fixtures/index.ts";

const address = WalletAddress.make(
  "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7"
);

/** The connected wallet that made the intakes. */
export const owner = new WalletScopeKey({ address, network: "ethereum" });

/** The default Ethereum staking yield, paying gas in ETH. */
export const stake = yieldApiYieldFixture();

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
export const exitFlow = (amount = "1"): YieldFlowIntake => ({
  _tag: "Exit",
  intake: Schema.decodeSync(ExitReviewIntake)({
    request: { address, yieldId: stake.id, arguments: { amount } },
    unstakeToken: stake.token,
    receiveToken: null,
    network: "ethereum",
  }),
});

/** A previewed action of two transactions, each estimated at `gas` ETH. */
export const previewedAction = (gas = "0.001") =>
  yieldApiActionFixture({
    yieldId: stake.id,
    transactions: [0, 1].map((index) =>
      yieldApiTransactionFixture({
        id: `transaction-${index}`,
        type: index === 0 ? "APPROVAL" : "STAKE",
        status: "CREATED",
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
