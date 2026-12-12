import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { KycStatus } from "../../domain/earn/kyc.ts";
import { WalletAddress, YieldId } from "../../domain/identity/identifiers.ts";
import {
  HistoryPeriod,
  RewardRateHistoryResponse,
  TvlHistoryResponse,
} from "../../domain/portfolio/models.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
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
  "@stakekit/widget/queries/YieldKycStatus",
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

// A query may keep its previous page while its arguments change. Carry the
// actual period with that page so its points always use the right time axis.
/** A Yield's reward rate over a period. */
export class YieldRewardRateHistory extends Query.Service<YieldRewardRateHistory>()(
  "@stakekit/widget/queries/YieldRewardRateHistory",
  {
    args: historyArgs,
    success: Schema.toType(
      Schema.Struct({
        ...RewardRateHistoryResponse.fields,
        period: HistoryPeriod,
      })
    ),
    error: ApiReadError,
    staleTime,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (args) =>
        source
          .getRewardRateHistory(args)
          .pipe(Effect.map((page) => ({ ...page, period: args.period })));
    })
  );
}

/** A Yield's total value locked over a period. */
export class YieldTvlHistory extends Query.Service<YieldTvlHistory>()(
  "@stakekit/widget/queries/YieldTvlHistory",
  {
    args: historyArgs,
    success: Schema.toType(
      Schema.Struct({
        ...TvlHistoryResponse.fields,
        period: HistoryPeriod,
      })
    ),
    error: ApiReadError,
    staleTime,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (args) =>
        source
          .getTvlHistory(args)
          .pipe(Effect.map((page) => ({ ...page, period: args.period })));
    })
  );
}
