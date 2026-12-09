import { Effect, Option, Schema } from "effect";
import { Query } from "effect/ui";

import { WalletAddress, YieldId } from "#legacy/domain/identity/identifiers.ts";
import { YieldRewardsSummary as Summary } from "#legacy/domain/portfolio/models.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiReadError } from "../conventions.ts";

/**
 * A wallet's fixed-window earnings in a Yield, one read per wallet and
 * Yield; null when the API does not track the Yield's earnings. The API
 * caches a summary for 10 minutes and aggregates earnings hourly.
 */
export class YieldRewardsSummary extends Query.Service<YieldRewardsSummary>()(
  "@stakekit/widget-next/queries/YieldRewardsSummary",
  {
    args: { address: WalletAddress, yieldId: YieldId },
    success: Schema.NullOr(Schema.toType(Summary)),
    error: ApiReadError,
    staleTime: "10 minutes",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (request) =>
        source.getRewardsSummary(request).pipe(Effect.map(Option.getOrNull));
    })
  );
}
