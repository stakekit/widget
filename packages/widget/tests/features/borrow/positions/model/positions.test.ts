import { describe, expect, it } from "@effect/vitest";
import { Cause, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  deriveBorrowPositions,
  emptyBorrowPositions,
} from "../../../../../src/domain/borrow/borrow-positions.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../../../src/domain/wallet/wallet-scope.ts";
import {
  borrowPositionOf,
  currentBorrowPositions,
} from "../../../../../src/features/borrow/positions/model/positions.ts";
import { borrowOwnerOf } from "../../../../../src/queries/borrow-positions/borrow-positions.ts";
import { ApiRequestError } from "../../../../../src/services/api/resource-sources.ts";
import {
  borrowWalletAddress,
  makeBorrowAccountSnapshot,
  makeBorrowIntegration,
  makeBorrowMarket,
} from "../../../../fixtures/borrow.ts";

const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);
const scope = new WalletScopeKey({ address, network: "ethereum" });

const market = makeBorrowMarket();
const positions = deriveBorrowPositions({
  integrationAccountSnapshots: [
    {
      accountSnapshot: makeBorrowAccountSnapshot(),
      integration: makeBorrowIntegration(),
    },
  ],
  markets: [market],
});

describe("Borrow owner", () => {
  it("reads a wallet's positions on a Borrow network while Borrow is on", () => {
    expect(borrowOwnerOf({ borrowEnabled: true, scope })).toEqual({
      address: address.toLowerCase(),
      network: "ethereum",
    });
    expect(borrowOwnerOf({ borrowEnabled: false, scope })).toBeUndefined();
    expect(borrowOwnerOf({ borrowEnabled: true, scope: null })).toBeUndefined();
    expect(
      borrowOwnerOf({
        borrowEnabled: true,
        scope: new WalletScopeKey({ address, network: "solana" }),
      })
    ).toBeUndefined();
  });

  it("is one owner when only unused additional addresses differ", () => {
    const withAdditionalAddress = new WalletScopeKey({
      additionalAddresses: { binanceBeaconAddress: "bnb-address" },
      address,
      network: "ethereum",
    });

    expect(
      borrowOwnerOf({ borrowEnabled: true, scope: withAdditionalAddress })
    ).toEqual(borrowOwnerOf({ borrowEnabled: true, scope }));
  });

  it("shows no positions without an owner, whatever was read", () => {
    const failed = AsyncResult.fail(
      new ApiRequestError({
        cause: new Error("offline"),
        failure: { _tag: "Unreachable" },
        operation: "borrow-positions",
      })
    );

    expect(
      AsyncResult.getOrThrow(currentBorrowPositions(undefined, failed))
    ).toBe(emptyBorrowPositions);
    expect(
      currentBorrowPositions(
        borrowOwnerOf({ borrowEnabled: true, scope }),
        failed
      )
    ).toBe(failed);
  });
});

describe("One market's position", () => {
  it("finds the market's position among the owner's", () => {
    const detail = borrowPositionOf(AsyncResult.success(positions), market.id);

    expect(AsyncResult.getOrThrow(detail)?.id).toBe(market.id);
  });

  it("keeps the last position and the error while positions refetch or fail", () => {
    const waiting = borrowPositionOf(
      AsyncResult.waiting(AsyncResult.success(positions)),
      market.id
    );

    expect(waiting.waiting).toBe(true);
    expect(AsyncResult.getOrThrow(waiting)?.id).toBe(market.id);

    const error = new ApiRequestError({
      cause: new Error("refresh failed"),
      failure: { _tag: "Unreachable" },
      operation: "borrow-positions",
    });
    const failure = borrowPositionOf(
      AsyncResult.failWithPrevious(error, {
        previous: Option.some(AsyncResult.success(positions)),
        waiting: false,
      }),
      market.id
    );

    expect(AsyncResult.isFailure(failure)).toBe(true);
    expect(Option.getOrThrow(AsyncResult.value(failure))?.id).toBe(market.id);
    if (!AsyncResult.isFailure(failure)) throw new Error("Expected failure");
    expect(Option.getOrThrow(Cause.findErrorOption(failure.cause))).toBe(error);
  });

  it("reads a market without balances as no position, not a failure", () => {
    const absent = borrowPositionOf(
      AsyncResult.success(emptyBorrowPositions),
      market.id
    );

    expect(AsyncResult.isSuccess(absent)).toBe(true);
    expect(AsyncResult.getOrThrow(absent)).toBeNull();
  });
});
