import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { MarketId } from "../../domain/borrow/ids.ts";
import { Market } from "../../domain/borrow/market.ts";
import { BorrowNetwork } from "../../domain/borrow/network.ts";
import { BorrowResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { API_MAX_PAGE_SIZE, loadAllPages } from "../../shared/pagination.ts";
import { BorrowReadError, borrowRead } from "../borrow-resource-error.ts";

/**
 * Every Borrow market of a network, read to the last page: `all` of them,
 * or the ones the project `enabled`. Read again every minute while shown.
 * None when Borrow is off. `rejected` names the listed markets the widget
 * can't read, which are not closed ones.
 */
export class BorrowMarkets extends Query.Service<BorrowMarkets>()(
  "@stakekit/widget/queries/BorrowMarkets",
  {
    args: {
      network: BorrowNetwork,
      scope: Schema.Literals(["all", "enabled"]),
    },
    success: Schema.Struct({
      items: Schema.Array(Schema.toType(Market)),
      rejected: Schema.Array(Schema.toType(MarketId)),
    }),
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
            source
              .getMarkets({
                limit: API_MAX_PAGE_SIZE,
                network,
                offset,
                scope,
              })
              .pipe(
                Effect.map((page) => ({
                  ...page,
                  items: page.items ? [page.items] : [],
                }))
              ),
          pageSize: API_MAX_PAGE_SIZE,
        }).pipe(
          Effect.map((pages) => ({
            items: pages.flatMap(({ items }) => items),
            rejected: pages.flatMap(({ rejected }) => rejected),
          })),
          borrowRead({ items: [], rejected: [] })
        );
    })
  );
}
