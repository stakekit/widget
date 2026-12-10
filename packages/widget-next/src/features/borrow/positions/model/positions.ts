import { AsyncResult } from "effect/reactivity";

import {
  type BorrowPositions,
  emptyBorrowPositions,
} from "../../../../domain/borrow/borrow-positions.ts";
import type { MarketId } from "../../../../domain/borrow/ids.ts";
import type { MarketPosition } from "../../../../domain/borrow/market-position.ts";
import {
  type BorrowNetwork,
  isBorrowNetwork,
} from "../../../../domain/borrow/network.ts";
import {
  type WalletScopeKey,
  walletScopeOwnerKey,
} from "../../../../domain/wallet/wallet-scope.ts";
import type { BorrowReadError } from "../../../../queries/borrow-resource-error.ts";

/** A Wallet Scope Owner on a Borrow network, as Borrow's query args. */
export type BorrowOwner = Readonly<{
  address: WalletScopeKey["address"];
  network: BorrowNetwork;
}>;

/**
 * Whose Borrow positions a page reads: the wallet's owner while Borrow is on
 * and the wallet is on a Borrow network; nobody's otherwise.
 */
export const borrowOwnerOf = ({
  borrowEnabled,
  scope,
}: {
  readonly borrowEnabled: boolean;
  readonly scope: Pick<WalletScopeKey, "address" | "network"> | null;
}): BorrowOwner | undefined => {
  if (!borrowEnabled || scope === null) return undefined;
  const { address, network } = walletScopeOwnerKey(scope);
  return isBorrowNetwork(network) ? { address, network } : undefined;
};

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
 * One market's position from the owner's positions, keeping their refetch
 * state and last value. A market with no balances has no position: after a
 * full withdrawal or repayment that is an outcome, not a failure.
 */
export const borrowPositionOf = (
  positions: AsyncResult.AsyncResult<BorrowPositions, BorrowReadError>,
  marketId: MarketId | null
): AsyncResult.AsyncResult<MarketPosition | null, BorrowReadError> => {
  const position = AsyncResult.map(
    positions,
    ({ items }) => items.find((candidate) => candidate.id === marketId) ?? null
  );
  return positions.waiting ? AsyncResult.waiting(position) : position;
};
