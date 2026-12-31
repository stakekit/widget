import BigNumber from "bignumber.js";

import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import type { Token } from "../../../../src/domain/token/token.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

export const nativeYield = yieldApiYieldFixture();

/** Two tokens available, no campaign, no gate, and no amount entered yet. */
export const entryInput = ({
  amount = "0",
  availableAmount = new BigNumber(2),
  connected = true,
  yieldDto = nativeYield,
  token = yieldDto.token,
}: Readonly<{
  amount?: string | null;
  availableAmount?: BigNumber | null;
  connected?: boolean;
  token?: Token;
  yieldDto?: EarnYieldWithProvider;
}> = {}) =>
  ({
    amount,
    publicAmount: availableAmount,
    campaign: null,
    selectedProviderOption: null,
    token,
    tronResource: null,
    useMaxAmount: false,
    validators: [],
    yield: yieldDto,
    configuration: { hideGasFee: false },
    kyc: { blocking: false, loading: false },
    readiness: "Ready",
    selectedYieldHasActivePosition: false,
    validateAmount: amount !== "0",
    submitted: false,
    queries: {},
    wallet: connected ? walletShare(connectedWallet()) : walletShare(),
  }) as const;
