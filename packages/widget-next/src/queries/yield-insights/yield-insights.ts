import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { KycStatus } from "#legacy/domain/earn/kyc.ts";
import { WalletAddress, YieldId } from "#legacy/domain/identity/identifiers.ts";
import {
  HistoryPeriod,
  RewardRateHistoryResponse,
  TvlHistoryResponse,
} from "#legacy/domain/portfolio/models.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiReadError } from "../conventions.ts";

/** How long a Yield's KYC status and histories stay fresh. */
const staleTime = "2 minutes";

const historyArgs = {
  interval: Schema.Literals(["day", "week"]),
  period: HistoryPeriod,
  yieldId: YieldId,
};

/** Whether a wallet may enter a Yield that requires KYC. */
export class YieldKycStatus extends Query.Service<YieldKycStatus>()(
  "@stakekit/widget-next/queries/YieldKycStatus",
  {
    args: { address: WalletAddress, yieldId: YieldId },
    success: Schema.toType(KycStatus),
    error: ApiReadError,
    staleTime,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (args) => source.getKycStatus(args);
    })
  );
}

/** A Yield's reward rate over a period. */
export class YieldRewardRateHistory extends Query.Service<YieldRewardRateHistory>()(
  "@stakekit/widget-next/queries/YieldRewardRateHistory",
  {
    args: historyArgs,
    success: Schema.toType(RewardRateHistoryResponse),
    error: ApiReadError,
    staleTime,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (args) => source.getRewardRateHistory(args);
    })
  );
}

/** A Yield's total value locked over a period. */
export class YieldTvlHistory extends Query.Service<YieldTvlHistory>()(
  "@stakekit/widget-next/queries/YieldTvlHistory",
  {
    args: historyArgs,
    success: Schema.toType(TvlHistoryResponse),
    error: ApiReadError,
    staleTime,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (args) => source.getTvlHistory(args);
    })
  );
}
