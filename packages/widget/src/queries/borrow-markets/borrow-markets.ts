import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Market } from "../../domain/borrow/market.ts";
import { BorrowNetwork } from "../../domain/borrow/network.ts";
import { BorrowResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { API_MAX_PAGE_SIZE, loadAllPages } from "../../shared/pagination.ts";
import { BorrowReadError, borrowRead } from "../borrow-resource-error.ts";

/**
 * Every Borrow market of a network, read to the last page: `all` of them,
 * or the ones the project `enabled`. Read again every minute while shown.
 * None when Borrow is off.
 */
export class BorrowMarkets extends Query.Service<BorrowMarkets>()(
  "@stakekit/widget/queries/BorrowMarkets",
  {
    args: {
      network: BorrowNetwork,
      scope: Schema.Literals(["all", "enabled"]),
    },
    success: Schema.Array(Schema.toType(Market)),
    error: BorrowReadError,
    staleTime: "1 minute",
    refetchInterval: "1 minute",
    reactivityKeys: ({ network }) =>
      resourceInvalidationKeys.borrowMarkets(network),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* BorrowResourceSource;
      return ({ network, scope }) =>
        loadAllPages({
          concurrency: 5,
          fetchPage: (offset) =>
            source.getMarkets({
              limit: API_MAX_PAGE_SIZE,
              network,
              offset,
              scope,
            }),
          pageSize: API_MAX_PAGE_SIZE,
        }).pipe(borrowRead([]));
    })
  );
}
