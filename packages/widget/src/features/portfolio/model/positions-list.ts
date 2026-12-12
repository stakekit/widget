import { Schema } from "effect";

import type { MarketPosition } from "../../../domain/borrow/market-position.ts";
import type { YieldCategory } from "../../../domain/earn/contract.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getYieldCategory } from "../../../domain/earn/yield.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import {
  isBorrowPositionAtRisk,
  type PositionItem,
  positionNeedsAction,
  toBorrowManageOrder,
} from "./positions.ts";

/** The place in Manage to come back to, even if earlier rows change size. */
export const PositionsAnchor = Schema.NullOr(
  Schema.Struct({ key: Schema.String, offset: Schema.Number })
);
export type PositionsAnchor = typeof PositionsAnchor.Type;

type UnifiedPositionItem =
  | { readonly kind: "borrow"; readonly position: MarketPosition }
  | { readonly kind: "earn"; readonly position: PositionItem };

export type PositionsListRow =
  | {
      readonly category: YieldCategory | "borrow";
      readonly count: number;
      readonly kind: "section";
    }
  | { readonly item: UnifiedPositionItem; readonly kind: "position" };

/**
 * How many positions ask for the user's attention: Earn positions with an
 * action or rewards to claim, and borrow positions in the caution or danger
 * risk band.
 */
export const pendingActionsCount = (
  earn: ReadonlyArray<PositionItem>,
  borrow: ReadonlyArray<Pick<MarketPosition, "risk">>
): number =>
  earn.filter(positionNeedsAction).length +
  borrow.filter(isBorrowPositionAtRisk).length;

const earnRow = (position: PositionItem): PositionsListRow => ({
  item: { kind: "earn", position },
  kind: "position",
});

const borrowRow = (position: MarketPosition): PositionsListRow => ({
  item: { kind: "borrow", position },
  kind: "position",
});

/**
 * The Dashboard list's rows: the Earn positions, grouped by Yield category
 * when configured (`yields` names each position's category; a position
 * without one follows the groups), then the wallet's
 * Borrow positions in Manage order.
 */
export const positionsListRows = ({
  borrow,
  earn,
  grouping,
  yields,
}: {
  readonly borrow: ReadonlyArray<MarketPosition>;
  readonly earn: ReadonlyArray<PositionItem>;
  readonly grouping: {
    readonly yieldGrouping: string;
    readonly yieldCategoryOrder: ReadonlyArray<YieldCategory>;
  };
  readonly yields: ReadonlyMap<YieldId, EarnYieldWithProvider>;
}): ReadonlyArray<PositionsListRow> => {
  const borrowPositions = toBorrowManageOrder(borrow);

  if (grouping.yieldGrouping !== "category") {
    return [...earn.map(earnRow), ...borrowPositions.map(borrowRow)];
  }

  const grouped = new Map<YieldCategory, PositionItem[]>();
  const ungrouped: PositionItem[] = [];

  for (const item of earn) {
    const yieldModel = yields.get(item.integrationId);
    const category = yieldModel ? getYieldCategory(yieldModel) : null;

    if (category) {
      const existing = grouped.get(category);
      if (existing) existing.push(item);
      else grouped.set(category, [item]);
    } else {
      ungrouped.push(item);
    }
  }

  const rows: PositionsListRow[] = [];
  for (const category of grouping.yieldCategoryOrder) {
    const items = grouped.get(category);
    if (!items?.length) continue;

    rows.push({ category, count: items.length, kind: "section" });
    rows.push(...items.map(earnRow));
  }

  rows.push(...ungrouped.map(earnRow));

  if (borrowPositions.length > 0) {
    rows.push({
      category: "borrow",
      count: borrowPositions.length,
      kind: "section",
    });
    rows.push(...borrowPositions.map(borrowRow));
  }

  return rows;
};

/** A list row's key, unique across the Dashboard list. */
export const positionsListRowKey = (row: PositionsListRow) => {
  if (row.kind === "section") return `section:${row.category}`;
  return row.item.kind === "borrow"
    ? `borrow:${row.item.position.id}`
    : `earn:${row.item.position.integrationId}:${row.item.position.balanceId}`;
};
