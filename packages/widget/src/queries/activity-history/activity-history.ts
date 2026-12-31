import { DateTime, Effect, Option, Schema } from "effect";
import { Query } from "effect/ui";

import { isActivityActionOwnedByScope } from "../../domain/activity/action-capabilities.ts";
import { ActivityActionsQuery } from "../../domain/activity/query.ts";
import { ActionId as BorrowActionId } from "../../domain/borrow/ids.ts";
import { BorrowNetwork, isBorrowNetwork } from "../../domain/borrow/network.ts";
import { BorrowActivityAction as BorrowAction } from "../../domain/borrow/responses.ts";
import { YieldAction } from "../../domain/earn/action-models.ts";
import { ActionId } from "../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  WalletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope.ts";
import {
  BorrowResourceSource,
  YieldResourceSource,
} from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { getNextPageOffset } from "../../shared/pagination.ts";
import {
  ApiReadError,
  WalletScopeOwnerArgs,
  walletScopeOwnerArgs,
} from "../conventions.ts";

const PAGE_SIZE = 50;
const COUNT_PAGE_SIZE = 1;

/** How long Activity stays fresh. */
const staleTime = "1 minute";

/** A finished Transaction Workflow invalidates its owner's Activity. */
const reactivityKeys = ({ owner }: { readonly owner: WalletScopeOwnerArgs }) =>
  resourceInvalidationKeys.activity(new WalletScopeOwnerKey(owner));

const ActionStatus = ActivityActionsQuery.fields.statuses.schema.value;
type ActionStatus = typeof ActionStatus.Type;
const YieldType = ActivityActionsQuery.fields.yieldTypes.schema.value;
type YieldType = typeof YieldType.Type;

/** One Activity feed's args, as `ActivityHistory` reads them. */
export const ActivityHistoryArgs = Schema.Struct({
  includeBorrow: Schema.Boolean,
  includeExternalCancellations: Schema.Boolean,
  includeYield: Schema.Boolean,
  owner: WalletScopeOwnerArgs,
  statuses: Schema.Array(ActionStatus),
  yieldTypes: Schema.Array(YieldType),
});
type ActivityHistoryArgs = typeof ActivityHistoryArgs.Type;

/**
 * One Activity feed's args: Yield actions (optionally of some Yield types),
 * Borrow actions on the wallet's network, or both; the caller decides
 * whether Borrow is on. Normalized so equivalent feeds share one entry:
 * one per Wallet Scope Owner, statuses and Yield types sorted, each once.
 */
export const activityHistoryArgs = (input: {
  readonly includeBorrow: boolean;
  readonly includeExternalCancellations?: boolean;
  readonly includeYield: boolean;
  readonly scope: Pick<WalletScopeKey, "address" | "network">;
  readonly statuses: ReadonlyArray<ActionStatus>;
  readonly yieldTypes?: ReadonlyArray<YieldType>;
}): ActivityHistoryArgs => ({
  includeBorrow: input.includeBorrow,
  includeExternalCancellations:
    input.includeYield && input.includeExternalCancellations === true,
  includeYield: input.includeYield,
  owner: walletScopeOwnerArgs(input.scope),
  statuses: [...new Set(input.statuses)].sort(),
  yieldTypes: [...new Set(input.yieldTypes ?? [])].sort(),
});

const YieldEntry = Schema.Struct({
  _tag: Schema.Literal("yield"),
  action: Schema.toType(YieldAction),
});
const BorrowEntry = Schema.Struct({
  _tag: Schema.Literal("borrow"),
  action: Schema.toType(BorrowAction),
  network: BorrowNetwork,
});
type BorrowEntry = typeof BorrowEntry.Type;

/** One Activity feed row, tagged by the API that owns it. */
const ActivityHistoryEntry = Schema.Union([YieldEntry, BorrowEntry]);
type ActivityHistoryEntry = typeof ActivityHistoryEntry.Type;

/**
 * Where one source of a feed goes on: the rows it read but the feed has not
 * shown yet, the offset of its next page (null once read to the end or not
 * read), and how many rows it holds for the wallet.
 */
const SourceCursor = Schema.Struct({
  buffered: Schema.Array(ActivityHistoryEntry),
  nextOffset: Schema.NullOr(Schema.Number),
  total: Schema.Number,
});
type SourceCursor = typeof SourceCursor.Type;

const ActivityHistoryCursor = Schema.Struct({
  yield: SourceCursor,
  borrow: SourceCursor,
  /** A Borrow page failed to load, so the feed goes on without Borrow. */
  borrowUnavailable: Schema.Boolean,
});
type ActivityHistoryCursor = typeof ActivityHistoryCursor.Type;

/** A batch of rows newest first, and where the feed goes on after it. */
const ActivityHistoryPage = Schema.Struct({
  actions: Schema.Array(ActivityHistoryEntry),
  /** Rows both sources hold for the wallet. */
  total: Schema.Number,
  /** Borrow actions failed to load: this batch or an earlier one lacks them. */
  borrowUnavailable: Schema.Boolean,
  /** The cursor of the batch after this one, null on the last batch. */
  next: Schema.NullOr(ActivityHistoryCursor),
});

/** The only gate on Borrow requests: an opted-in feed on a Borrow network. */
const borrowNetworkOf = (args: ActivityHistoryArgs): BorrowNetwork | null =>
  args.includeBorrow && isBorrowNetwork(args.owner.network)
    ? args.owner.network
    : null;

/** Where Borrow is off or not configured, it has no actions to miss. */
const isBorrowOff = ({ _tag }: Readonly<{ _tag: string }>) =>
  _tag === "BorrowFeatureDisabled" || _tag === "MissingBorrowApiConfig";

const needsPage = (cursor: SourceCursor) =>
  cursor.buffered.length === 0 && cursor.nextOffset !== null;

const entryCreatedAt = (entry: ActivityHistoryEntry) =>
  DateTime.toEpochMillis(entry.action.createdAt);

/**
 * Emits only rows no unread page can precede: everything at or after the
 * oldest buffered row of each source that still has pages.
 */
const takeMergedBatch = (cursor: ActivityHistoryCursor) => {
  const cutoff = Math.max(
    Number.NEGATIVE_INFINITY,
    ...[cursor.yield, cursor.borrow].flatMap((source) =>
      source.nextOffset === null
        ? []
        : [Math.min(...source.buffered.map(entryCreatedAt))]
    )
  );
  const isEmitted = (entry: ActivityHistoryEntry) =>
    entryCreatedAt(entry) >= cutoff;
  const split = (source: SourceCursor) => ({
    emitted: source.buffered.filter(isEmitted),
    next: {
      ...source,
      buffered: source.buffered.filter((entry) => !isEmitted(entry)),
    },
  });
  const yieldSplit = split(cursor.yield);
  const borrowSplit = split(cursor.borrow);
  const { borrowUnavailable } = cursor;
  const next = {
    yield: yieldSplit.next,
    borrow: borrowSplit.next,
    borrowUnavailable,
  };
  const hasNext = [next.yield, next.borrow].some(
    (source) => source.buffered.length > 0 || source.nextOffset !== null
  );

  return {
    actions: [...yieldSplit.emitted, ...borrowSplit.emitted].sort(
      (first, second) => entryCreatedAt(second) - entryCreatedAt(first)
    ),
    total: next.yield.total + next.borrow.total,
    borrowUnavailable,
    next: hasNext ? next : null,
  };
};

/**
 * One Activity feed of a Wallet Scope Owner (make its args with
 * `activityHistoryArgs`), Yield and Borrow actions merged newest first, a
 * batch at a time. Each source pages on its own; a batch holds only rows no
 * unread page can precede. Borrow is optional: unconfigured, the feed stays
 * Yield-only. A Borrow page that fails keeps its rows as last read this
 * session, if it was, and the batches say that Borrow failed.
 */
export class ActivityHistory extends Query.InfiniteService<ActivityHistory>()(
  "@stakekit/widget/queries/ActivityHistory",
  {
    args: ActivityHistoryArgs,
    page: ActivityHistoryPage,
    items: (page) => page.actions,
    key: (entry) => `${entry._tag}:${entry.action.id}`,
    error: ApiReadError,
    cursor: ActivityHistoryCursor,
    next: (lastPage) => Option.fromNullishOr(lastPage.next),
    // Read ahead: a function, so a failed prefetch is read again (conventions.ts).
    staleTime: () => staleTime,
    reactivityKeys,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const yieldSource = yield* YieldResourceSource;
      const borrowSource = yield* BorrowResourceSource;
      // Each Borrow page by what it was asked for, for as long as the Widget
      // Instance: a refresh starts from no rows.
      const lastRead = new Map<string, SourceCursor>();

      const readYieldPage = (args: ActivityHistoryArgs, offset: number) =>
        yieldSource
          .listActivity(activityRequest(args, { limit: PAGE_SIZE, offset }))
          .pipe(
            Effect.map((page) => ({
              buffered: (page.items ?? []).map((action) => ({
                _tag: "yield" as const,
                action,
              })),
              nextOffset: Option.getOrNull(getNextPageOffset(page)),
              total: page.total,
            }))
          );

      const readBorrowPage = (
        args: ActivityHistoryArgs,
        network: BorrowNetwork,
        cursor: SourceCursor & { readonly nextOffset: number }
      ) => {
        const { address } = args.owner;
        const asked = `${network}:${address}:${args.statuses.join()}:${cursor.nextOffset}`;
        return borrowSource
          .listActions({
            address,
            limit: PAGE_SIZE,
            network,
            offset: cursor.nextOffset,
            statuses: args.statuses,
          })
          .pipe(
            Effect.map((page) => {
              const borrow = {
                buffered: (page.items ?? []).map((action) => ({
                  _tag: "borrow" as const,
                  action,
                  network,
                })),
                nextOffset: Option.getOrNull(getNextPageOffset(page)),
                total: page.total,
              };
              lastRead.set(asked, borrow);
              return { borrow, borrowUnavailable: false };
            }),
            Effect.catch((error) =>
              Effect.sync(() => {
                const none = { ...cursor, nextOffset: null };
                return isBorrowOff(error)
                  ? { borrow: none, borrowUnavailable: false }
                  : {
                      borrow: lastRead.get(asked) ?? none,
                      borrowUnavailable: true,
                    };
              })
            )
          );
      };

      /** Reads until every source with more rows has buffered one. */
      const fill = (
        args: ActivityHistoryArgs,
        cursor: ActivityHistoryCursor
      ): Effect.Effect<ActivityHistoryCursor, ApiReadError> => {
        const network = borrowNetworkOf(args);
        const { yield: yieldCursor, borrow: borrowCursor } = cursor;
        if (!needsPage(yieldCursor) && !needsPage(borrowCursor)) {
          return Effect.succeed(cursor);
        }
        return Effect.all(
          [
            needsPage(yieldCursor) && yieldCursor.nextOffset !== null
              ? readYieldPage(args, yieldCursor.nextOffset)
              : Effect.succeed(yieldCursor),
            network !== null &&
            needsPage(borrowCursor) &&
            borrowCursor.nextOffset !== null
              ? readBorrowPage(args, network, {
                  ...borrowCursor,
                  nextOffset: borrowCursor.nextOffset,
                })
              : Effect.succeed({
                  borrow: borrowCursor,
                  borrowUnavailable: false,
                }),
          ],
          { concurrency: "unbounded" }
        ).pipe(
          Effect.flatMap(([yieldNext, { borrow, borrowUnavailable }]) =>
            fill(args, {
              yield: yieldNext,
              borrow,
              borrowUnavailable: cursor.borrowUnavailable || borrowUnavailable,
            })
          )
        );
      };

      return (args, cursor) =>
        fill(
          args,
          Option.getOrElse(cursor, () => ({
            yield: {
              buffered: [],
              nextOffset: args.includeYield ? 0 : null,
              total: 0,
            },
            borrow: {
              buffered: [],
              nextOffset: borrowNetworkOf(args) === null ? null : 0,
              total: 0,
            },
            borrowUnavailable: false,
          }))
        ).pipe(Effect.map(takeMergedBatch));
    })
  );
}

const activityRequest = (
  args: ActivityHistoryArgs,
  pagination: { readonly limit: number; readonly offset: number }
) => ({
  address: args.owner.address,
  limit: pagination.limit,
  network: args.owner.network,
  offset: pagination.offset,
  // Yield cancels an action only when its External Request ends without a broadcast.
  statuses: args.includeExternalCancellations
    ? [...args.statuses, "CANCELED" as const]
    : args.statuses,
  ...(args.yieldTypes.length > 0 ? { yieldTypes: args.yieldTypes } : {}),
});

/** How many rows a feed holds of each source. */
const ActivityCounts = Schema.Struct({
  yield: Schema.Number,
  /** Null when Borrow's count failed to load; zero where Borrow is off. */
  borrow: Schema.NullOr(Schema.Number),
});
export type ActivityCounts = typeof ActivityCounts.Type;

/** How many rows a feed holds, from one row of each source. */
export class ActivityCount extends Query.Service<ActivityCount>()(
  "@stakekit/widget/queries/ActivityCount",
  {
    args: ActivityHistoryArgs,
    success: ActivityCounts,
    error: ApiReadError,
    staleTime,
    reactivityKeys,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const yieldSource = yield* YieldResourceSource;
      const borrowSource = yield* BorrowResourceSource;
      return (args) => {
        const network = borrowNetworkOf(args);
        return Effect.all(
          {
            yield: args.includeYield
              ? yieldSource
                  .listActivity(
                    activityRequest(args, { limit: COUNT_PAGE_SIZE, offset: 0 })
                  )
                  .pipe(Effect.map((page) => page.total))
              : Effect.succeed(0),
            borrow:
              network === null
                ? Effect.succeed(0)
                : borrowSource
                    .listActions({
                      address: args.owner.address,
                      limit: COUNT_PAGE_SIZE,
                      network,
                      offset: 0,
                      statuses: args.statuses,
                    })
                    .pipe(
                      Effect.map((page) => page.total),
                      Effect.catch((error) =>
                        Effect.succeed(isBorrowOff(error) ? 0 : null)
                      )
                    ),
          },
          { concurrency: "unbounded" }
        );
      };
    })
  );
}

/** A Yield action of the Wallet Scope Owner by id; null when not its. */
export class ActivityAction extends Query.Service<ActivityAction>()(
  "@stakekit/widget/queries/ActivityAction",
  {
    args: { owner: WalletScopeOwnerArgs, actionId: ActionId },
    success: Schema.NullOr(Schema.toType(YieldAction)),
    error: ApiReadError,
    staleTime,
    reactivityKeys,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ owner, actionId }) =>
        source.getActivityAction(actionId).pipe(
          Effect.map((action) =>
            Option.getOrNull(
              Option.filter(action, (found) =>
                isActivityActionOwnedByScope({
                  action: found,
                  scope: owner,
                  yieldData: null,
                })
              )
            )
          )
        );
    })
  );
}

/**
 * A Borrow action of the Wallet Scope Owner by id, on its network: owned
 * when its address is the wallet's and every transaction is on that
 * network. Null when not its, or when Borrow is off or unconfigured.
 */
export class BorrowActivityAction extends Query.Service<BorrowActivityAction>()(
  "@stakekit/widget/queries/BorrowActivityAction",
  {
    args: { owner: WalletScopeOwnerArgs, actionId: BorrowActionId },
    success: Schema.NullOr(BorrowEntry),
    error: ApiReadError,
    staleTime,
    reactivityKeys,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* BorrowResourceSource;
      return ({ owner, actionId }) => {
        const network = owner.network;
        if (!isBorrowNetwork(network)) return Effect.succeed(null);
        return source.getAction(actionId).pipe(
          Effect.map((action) =>
            Option.getOrNull(
              Option.map(
                Option.filter(
                  action,
                  (found) =>
                    sameWalletScopeOwner(
                      { address: found.address, network },
                      owner
                    ) &&
                    found.transactions.every(
                      (transaction) => transaction.network === network
                    )
                ),
                (found): BorrowEntry => ({
                  _tag: "borrow",
                  action: found,
                  network,
                })
              )
            )
          ),
          Effect.catchTags({
            BorrowFeatureDisabled: () => Effect.succeed(null),
            MissingBorrowApiConfig: () => Effect.succeed(null),
          })
        );
      };
    })
  );
}
