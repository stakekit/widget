import { Option, Schema } from "effect";
import { Route } from "effect/ui";
import { describe, expect, it } from "vitest";

import { YieldId } from "../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import {
  borrowRoutes,
  yieldRoutes,
} from "../../../src/services/navigation/routes.ts";

// The registry alone, without a Layout's redirects: a path no route
// matches parses to nothing.
const yieldUnion = Route.union(yieldRoutes);
const borrowUnion = Route.union(borrowRoutes);

const integrationId = Schema.decodeSync(YieldId)("yield-1");

describe("The route registry", () => {
  it("round-trips params that need encoding", () => {
    const route = yieldUnion.PositionDetails({
      params: {
        balanceId: Schema.decodeSync(BalanceDataKey)("validator::a/b c?%"),
        integrationId: Schema.decodeSync(YieldId)("eth-lido#1"),
      },
    });
    const path = yieldUnion.print(route);

    expect(path).toBe("/positions/eth-lido%231/validator%3A%3Aa%2Fb%20c%3F%25");
    expect(yieldUnion.parse(path)).toEqual(Option.some(route));
  });

  it("does not match malformed encodings or ids that fail decoding", () => {
    expect(yieldUnion.parse("/positions/%E0/default")).toEqual(Option.none());
    expect(
      yieldUnion
        .parse(`/activity/${encodeURIComponent("")}`)
        .pipe(Option.map(({ _tag }) => _tag))
    ).not.toEqual(Option.some("ActivityAction"));
  });

  it("decodes a position balance key and rejects one outside its grammar", () => {
    expect(yieldUnion.parse("/positions/yield-1/validator::val-1:7")).toEqual(
      Option.some(
        yieldUnion.PositionDetails({
          params: {
            balanceId: Schema.decodeSync(BalanceDataKey)("validator::val-1:7"),
            integrationId,
          },
        })
      )
    );
    expect(yieldUnion.parse("/positions/yield-1/default")).toEqual(
      Option.some(
        yieldUnion.PositionDetails({
          params: {
            balanceId: Schema.decodeSync(BalanceDataKey)("default"),
            integrationId,
          },
        })
      )
    );
    for (const balanceId of ["balance-1", "validator::", "validator:val-1"]) {
      expect(yieldUnion.parse(`/positions/yield-1/${balanceId}`)).toEqual(
        Option.none()
      );
    }
  });

  it("matches a path with a trailing slash, and not a longer one", () => {
    const tag = (path: string) =>
      yieldUnion.parse(path).pipe(Option.map(({ _tag }) => _tag));

    expect(tag("/positions/")).toEqual(Option.some("Positions"));
    expect(tag("/positions/yield-1/balance-1")).toEqual(Option.none());
  });

  it("decodes a Borrow position action key and rejects an unknown one", () => {
    const action = (path: string) =>
      borrowUnion.parse(path).pipe(
        Option.filter(({ _tag }) => _tag === "BorrowPositionAction"),
        Option.map(({ params }) => params)
      );

    expect(action("/positions/borrow/market-1/action/repay-0xabc")).toEqual(
      Option.some({ actionId: "repay-0xabc", marketId: "market-1" })
    );
    expect(
      Option.isSome(action("/positions/borrow/market-1/action/withdraw"))
    ).toBe(true);
    expect(action("/positions/borrow/market-1/action/borrow-0xabc")).toEqual(
      Option.none()
    );
    expect(action("/positions/borrow/market-1/action/repay-")).toEqual(
      Option.none()
    );
  });
});
