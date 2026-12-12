import { assert } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { BorrowIntegrations } from "../../../src/queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../src/queries/borrow-markets/borrow-markets.ts";
import {
  BorrowPositionData,
  borrowPositionsOf,
  borrowPositionsQueries,
} from "../../../src/queries/borrow-positions/borrow-positions.ts";
import type { WalletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import { watch } from "../../support/queries.ts";

export const borrowQueries = Layer.mergeAll(
  BorrowIntegrations.layer,
  BorrowMarkets.layer,
  BorrowPositionData.layer.pipe(Layer.provide(BorrowIntegrations.layer))
);

const { positionData, positionMarkets } = borrowPositionsQueries(
  (owner: WalletScopeOwnerArgs) => owner
);

/** Watch the owner's bound queries over the instance cache as a page does. */
export const watchBorrowPositions = Effect.fnUntraced(function* (
  owner: WalletScopeOwnerArgs
) {
  const accountArgs = positionData.args(owner);
  const marketsArgs = positionMarkets.args(owner);
  assert.isDefined(accountArgs);
  assert.isDefined(marketsArgs);
  const account = yield* watch(positionData.query.changes(accountArgs));
  const markets = yield* watch(positionMarkets.query.changes(marketsArgs));
  return () =>
    borrowPositionsOf({
      positionData: account.latest(),
      positionMarkets: markets.latest(),
    });
});
