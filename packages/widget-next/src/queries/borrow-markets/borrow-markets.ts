import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Market } from "#legacy/domain/borrow/market.ts";
import { BorrowNetwork } from "#legacy/domain/borrow/network.ts";
import { BorrowResourceSource } from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import { API_MAX_PAGE_SIZE, loadAllPages } from "../../shared/pagination.ts";
import { BorrowReadError, borrowRead } from "../borrow-resource-error.ts";

/**
 * Every Borrow market of a network, read to the last page: `all` of them,
 * or the ones the project `enabled`. None when Borrow is off.
 */
export class BorrowMarkets extends Query.Service<BorrowMarkets>()(
  "@stakekit/widget-next/queries/BorrowMarkets",
  {
    args: {
      network: BorrowNetwork,
      scope: Schema.Literals(["all", "enabled"]),
    },
    success: Schema.Array(Schema.toType(Market)),
    error: BorrowReadError,
    staleTime: "1 minute",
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
