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
  integration = positionYield,
}: Readonly<{
  amount?: string;
  amountUsd?: string;
  type?: "active" | "locked";
  /** An encrypted balance's handle, for a confidential position. */
  handle?: string;
  /** The Yield it earns in. */
  integration?: typeof positionYield;
}> = {}) =>
  Schema.decodeSync(EarnPosition)({
    balances: [
      yieldBalanceFixture({
        amount,
        amountUsd,
        token: integration.token,
        type,
        ...(handle
          ? {
              amount: "0",
              amountRaw: "0",
              isEncrypted: true,
              shareAmountRaw: handle,
              ...(integration.outputToken
                ? { shareToken: integration.outputToken }
                : {}),
            }
          : {}),
      }),
    ],
    outputTokenBalance: null,
    yieldId: integration.id,
  });
