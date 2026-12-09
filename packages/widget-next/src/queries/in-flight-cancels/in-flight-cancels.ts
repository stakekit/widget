import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { ConfidentialHandle } from "#legacy/domain/earn/balance.ts";
import { getCancellingHandles } from "#legacy/domain/earn/confidential-balance.ts";
import { YieldId } from "#legacy/domain/identity/identifiers.ts";
import { WalletScopeOwnerKey } from "#legacy/domain/wallet/wallet-scope.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import { ApiReadError, WalletScopeOwnerArgs } from "../conventions.ts";

/** One cancel per pending batch position; a wallet holds a handful at most. */
const IN_FLIGHT_CANCELS_LIMIT = 20;

/**
 * Handles of a Yield's pending positions with a cancel broadcast but not
 * yet confirmed. Follows the owner's positions: read again every minute
 * while shown and whenever they are invalidated, since a confirmed cancel
 * removes its position.
 */
export class InFlightCancels extends Query.Service<InFlightCancels>()(
  "@stakekit/widget-next/queries/InFlightCancels",
  {
    args: { owner: WalletScopeOwnerArgs, yieldId: YieldId },
    success: Schema.ReadonlySet(Schema.toType(ConfidentialHandle)),
    error: ApiReadError,
    staleTime: "1 minute",
    refetchInterval: "1 minute",
    reactivityKeys: ({ owner }) =>
      resourceInvalidationKeys.yieldPositions(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ owner, yieldId }) =>
        source
          .listActivity({
            address: owner.address,
            limit: IN_FLIGHT_CANCELS_LIMIT,
            offset: 0,
            statuses: ["PROCESSING"],
            type: "CANCEL_PENDING",
            yieldId,
          })
          .pipe(Effect.map((page) => getCancellingHandles(page.items ?? [])));
    })
  );
}
