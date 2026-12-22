import { Schema } from "effect";

import type { UnmanagedBalance } from "../../../domain/borrow/borrow-positions.ts";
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

/** Only identities and a place: balances, risk and categories always come from live data. */
export const PositionsVisit = Schema.Struct({
  anchor: Schema.NullOr(
    Schema.Struct({ key: Schema.String, offset: Schema.Number })
  ),
  order: Schema.Array(Schema.String),
});
export type PositionsVisit = typeof PositionsVisit.Type;

export const earnPositionKey = (position: PositionItem) =>
  `earn:${position.integrationId}:${position.balanceId}`;

const borrowPositionKey = (position: MarketPosition) => `borrow:${position.id}`;

const unmanagedBalanceKey = ({ balance, side }: UnmanagedBalance) =>
  `borrow-unmanaged:${balance.marketId}:${side}:${balance.tokenAddress}`;

/** What the list shows of Borrow: a position, or a closed market's balance. */
export type BorrowListItem = UnmanagedBalance | MarketPosition;

const isUnmanagedBalance = (item: BorrowListItem): item is UnmanagedBalance =>
  "_tag" in item;

/** The Borrow positions listed, without balances the widget has no market of. */
export const managedBorrowPositions = (
  items: ReadonlyArray<BorrowListItem>
): ReadonlyArray<MarketPosition> =>
  items.flatMap((item) => (isUnmanagedBalance(item) ? [] : [item]));

/** Keep surviving positions in view order, then new ones in live Manage order.
 * Applied before grouping so a category change never restores stale sections. */
export const inVisitOrder = <A>(
  items: ReadonlyArray<A>,
  order: ReadonlyArray<string> | undefined,
  keyOf: (item: A) => string
): ReadonlyArray<A> => {
  if (!order?.length || items.length < 2) return items;
  const remaining = new Map<string, A>();
  for (const item of items) remaining.set(keyOf(item), item);
  const restored: A[] = [];
  for (const key of order) {
    const item = remaining.get(key);
    if (item === undefined) continue;
    restored.push(item);
    remaining.delete(key);
  }
  for (const item of remaining.values()) restored.push(item);
  return restored;
};

type UnifiedPositionItem =
  | { readonly kind: "borrow"; readonly position: MarketPosition }
  | { readonly kind: "unmanaged"; readonly position: UnmanagedBalance }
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

const unmanagedBalanceRow = (position: UnmanagedBalance): PositionsListRow => ({
  item: { kind: "unmanaged", position },
  kind: "position",
});

/**
 * The Dashboard list's rows: the Earn positions, grouped by Yield category
 * when configured (`yields` names each position's category; a position
 * without one follows the groups), then the wallet's
 * Borrow positions in Manage order and its balances in closed markets.
 */
export const positionsListRows = ({
  borrow,
  earn,
  grouping,
  order,
  yields,
}: {
  readonly order?: ReadonlyArray<string> | undefined;
  readonly borrow: ReadonlyArray<BorrowListItem>;
  readonly earn: ReadonlyArray<PositionItem>;
  readonly grouping: {
    readonly yieldGrouping: string;
    readonly yieldCategoryOrder: ReadonlyArray<YieldCategory>;
  };
  readonly yields: ReadonlyMap<YieldId, EarnYieldWithProvider>;
}): ReadonlyArray<PositionsListRow> => {
  const earnPositions = inVisitOrder(earn, order, earnPositionKey);
  const borrowRows = [
    ...inVisitOrder(
      toBorrowManageOrder(managedBorrowPositions(borrow)),
      order,
      borrowPositionKey
    ).map(borrowRow),
    ...borrow.filter(isUnmanagedBalance).map(unmanagedBalanceRow),
  ];

  if (grouping.yieldGrouping !== "category") {
    return [...earnPositions.map(earnRow), ...borrowRows];
  }

  const grouped = new Map<YieldCategory, PositionItem[]>();
  const ungrouped: PositionItem[] = [];

  for (const item of earnPositions) {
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

  if (borrowRows.length > 0) {
    rows.push({
      category: "borrow",
      count: borrowRows.length,
      kind: "section",
    });
    rows.push(...borrowRows);
  }

  return rows;
};

/** A list row's key, unique across the Dashboard list. */
export const positionsListRowKey = (row: PositionsListRow) => {
  if (row.kind === "section") return `section:${row.category}`;
  switch (row.item.kind) {
    case "borrow":
      return borrowPositionKey(row.item.position);
    case "unmanaged":
      return unmanagedBalanceKey(row.item.position);
    case "earn":
      return earnPositionKey(row.item.position);
  }
};
