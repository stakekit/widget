import type { EarnPosition } from "../../src/domain/earn/balance.ts";
import type { YieldId } from "../../src/domain/identity/identifiers.ts";

/**
 * What a read of the wallet's positions gives: those read now and, for the
 * yields the API couldn't check, the positions kept from an earlier read.
 */
export const walletPositions = (
  items: ReadonlyArray<EarnPosition>,
  {
    kept = [],
    unseen = [],
  }: Readonly<{
    kept?: ReadonlyArray<EarnPosition>;
    /** Unchecked yields no earlier read had a position in. */
    unseen?: ReadonlyArray<YieldId>;
  }> = {}
) => ({
  items,
  kept,
  uncheckedYieldIds: [...kept.map(({ yieldId }) => yieldId), ...unseen],
});
