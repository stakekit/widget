import { Schema } from "effect";

import { EarnPosition } from "../../../../src/domain/earn/balance.ts";
import {
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";

/** A Yield the positions below earn in, with a 5% APY. */
export const positionYield = yieldApiYieldFixture({
  id: "ethereum-eth-lido-staking",
  rewardRate: { components: [], rateType: "APY", total: 0.05 },
});

/**
 * One Earn position of `amount` worth `amountUsd`; a `locked` one asks the
 * user to act.
 */
export const earnPosition = ({
  amount = "2",
  amountUsd = "5",
  type = "active",
  handle,
}: Readonly<{
  amount?: string;
  amountUsd?: string;
  type?: "active" | "locked";
  /** An encrypted balance's handle, for a confidential position. */
  handle?: string;
}> = {}) =>
  Schema.decodeSync(EarnPosition)({
    balances: [
      yieldBalanceFixture({
        amount,
        amountUsd,
        token: positionYield.token,
        type,
        ...(handle ? { isEncrypted: true, shareAmountRaw: handle } : {}),
      }),
    ],
    outputTokenBalance: null,
    yieldId: positionYield.id,
  });
