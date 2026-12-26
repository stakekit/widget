import { Data } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  type BorrowPositions,
  emptyBorrowPositions,
} from "../../../../domain/borrow/borrow-positions.ts";
import type { MarketId } from "../../../../domain/borrow/ids.ts";
import type { MarketPosition } from "../../../../domain/borrow/market-position.ts";
import type { BorrowOwner } from "../../../../queries/borrow-positions/borrow-positions.ts";
import type { BorrowReadError } from "../../../../queries/borrow-resource-error.ts";

/**
 * The positions a page shows: none without a Borrow owner, else the
 * owner's positions as `borrowPositionsOf` combines them.
 */
export const currentBorrowPositions = (
  owner: BorrowOwner | undefined,
  positions: AsyncResult.AsyncResult<BorrowPositions, BorrowReadError>
): AsyncResult.AsyncResult<BorrowPositions, BorrowReadError> =>
  owner === undefined ? AsyncResult.success(emptyBorrowPositions) : positions;

/**
 * The market can't be read, or its integration never was, so its position is
 * unknown.
 */
export class BorrowPositionUnknown extends Data.TaggedError(
  "BorrowPositionUnknown"
) {}

/**
 * One market's position from the owner's positions, keeping their refetch
 * state and last value. A market with no balances has no position: after a
 * full withdrawal or repayment that is an outcome, not a failure. One that
 * couldn't be read, or whose integration couldn't, is a failure, not a missing
 * position.
 */
export const borrowPositionOf = (
  positions: AsyncResult.AsyncResult<BorrowPositions, BorrowReadError>,
  marketId: MarketId
): AsyncResult.AsyncResult<
  MarketPosition | null,
  BorrowReadError | BorrowPositionUnknown
> => {
  const position = AsyncResult.flatMap(
    positions,
    ({
      items,
      unknownMarketIds,
    }): AsyncResult.AsyncResult<MarketPosition | null, BorrowPositionUnknown> =>
      unknownMarketIds.has(marketId)
        ? AsyncResult.fail(new BorrowPositionUnknown())
        : AsyncResult.success(
            items.find((candidate) => candidate.id === marketId) ?? null
          )
  );
  return positions.waiting ? AsyncResult.waiting(position) : position;
};
