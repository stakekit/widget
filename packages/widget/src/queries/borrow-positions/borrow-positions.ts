import { Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { BorrowAccountSnapshot } from "../../domain/borrow/borrow-account-snapshot.ts";
import {
  type BorrowPositions,
  deriveBorrowPositions,
} from "../../domain/borrow/borrow-positions.ts";
import { IntegrationId } from "../../domain/borrow/ids.ts";
import { Integration } from "../../domain/borrow/integration.ts";
import {
  type BorrowNetwork,
  isBorrowNetwork,
} from "../../domain/borrow/network.ts";
import {
  type WalletScopeKey,
  WalletScopeOwnerKey,
  walletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope.ts";
import { BorrowResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { BorrowIntegrations } from "../borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../borrow-markets/borrow-markets.ts";
import { BorrowReadError } from "../borrow-resource-error.ts";
import { WalletScopeOwnerArgs } from "../conventions.ts";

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

const integration = Schema.toType(Integration);
const position = Schema.toType(BorrowAccountSnapshot);

/** What is known of an owner's account in one integration. */
const IntegrationAccount = Schema.TaggedUnion({
  /** As read now. */
  Read: { integration, position },
  /** Its read failed: as last read this session. */
  Kept: { integration, position },
  /** Not read, and never was; one listed unreadably has no name. */
  Unread: {
    integration: Schema.Struct({
      id: Schema.toType(IntegrationId),
      name: Schema.NullOr(Schema.String),
    }),
  },
});
type IntegrationAccount = typeof IntegrationAccount.Type;

/** Whether the account, as known, holds a supply or a debt. */
const holdsBalance = (account: IntegrationAccount) =>
  account._tag !== "Unread" &&
  (account.position.supplyBalances.length > 0 ||
    account.position.debtBalances.length > 0);

/** An account that couldn't be read again, `last` being what was known. */
const afterFailedRead = (last: IntegrationAccount): IntegrationAccount =>
  last._tag === "Read" ? { ...last, _tag: "Kept" } : last;

/**
 * A Wallet Scope Owner's account in each Borrow integration on its network,
 * read again every minute while shown and whenever its Borrow positions are
 * invalidated. None on a network without Borrow, or when Borrow is off.
 *
 * Each integration is read apart: one that fails keeps the account last read
 * this session, or is `Unread`, and never reads as an empty account. One that
 * is listed unreadably, or leaves the list with a supply or a debt in it,
 * counts as failed too.
 */
export class BorrowPositionData extends Query.Service<BorrowPositionData>()(
  "@stakekit/widget/queries/BorrowPositionData",
  {
    args: WalletScopeOwnerArgs,
    success: Schema.Array(IntegrationAccount),
    error: BorrowReadError,
    staleTime: "1 minute",
    refetchInterval: "1 minute",
    reactivityKeys: (owner) =>
      resourceInvalidationKeys.borrowPositions(new WalletScopeOwnerKey(owner)),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* BorrowResourceSource;
      // Per owner, for as long as the Widget Instance: the cache drops an
      // entry nothing watches after a few minutes.
      const lastRead = new Map<string, ReadonlyArray<IntegrationAccount>>();
      return ({ address, network }) => {
        if (!isBorrowNetwork(network)) return Effect.succeed([]);
        const owner = `${network}:${address}`;
        const lastAccounts = () => lastRead.get(owner) ?? [];
        /** The accounts read, and those known or listed that weren't. */
        const withMissing = (
          accounts: ReadonlyArray<IntegrationAccount>,
          rejected: ReadonlyArray<IntegrationId>
        ): ReadonlyArray<IntegrationAccount> => {
          const read = new Set(
            accounts.map((account) => account.integration.id)
          );
          const missing = lastAccounts().filter(
            (last) =>
              !read.has(last.integration.id) &&
              (rejected.includes(last.integration.id) || holdsBalance(last))
          );
          const known = new Set(missing.map((last) => last.integration.id));
          return [
            ...accounts,
            ...missing.map(afterFailedRead),
            ...rejected
              .filter((id) => !read.has(id) && !known.has(id))
              .map((id): IntegrationAccount => ({
                _tag: "Unread",
                integration: { id, name: null },
              })),
          ];
        };
        const readAccount = (integration: Integration) =>
          source
            .getPositionData({
              address,
              integrationId: integration.id,
              network,
            })
            .pipe(
              Effect.map((position): IntegrationAccount => ({
                _tag: "Read",
                integration,
                position,
              })),
              Effect.catch(() =>
                Effect.sync((): IntegrationAccount => {
                  const last = lastAccounts().find(
                    (known) => known.integration.id === integration.id
                  );
                  return last === undefined || last._tag === "Unread"
                    ? { _tag: "Unread", integration }
                    : { _tag: "Kept", integration, position: last.position };
                })
              )
            );
        return BorrowIntegrations.get({}).pipe(
          Effect.flatMap(({ items, rejected }) =>
            Effect.forEach(
              items.filter((integration) =>
                integration.networks.includes(network)
              ),
              readAccount,
              { concurrency: 5 }
            ).pipe(
              Effect.map((accounts) =>
                withMissing(
                  accounts,
                  rejected.flatMap(({ id, networks }) =>
                    networks == null || networks.includes(network) ? [id] : []
                  )
                )
              )
            )
          ),
          // Without the list, the integrations known so far are unchecked.
          Effect.catch((error) =>
            Effect.suspend(() => {
              const last = lastAccounts();
              return last.length === 0
                ? Effect.fail(error)
                : Effect.succeed(last.map(afterFailedRead));
            })
          ),
          Effect.tap((accounts) =>
            Effect.sync(() => lastRead.set(owner, accounts))
          )
        );
      };
    })
  );
}

/**
 * The markets a Wallet Scope Owner's Borrow positions resolve against:
 * every market of its network, so a holding stays manageable when the host
 * lists only the project's enabled markets for new borrows.
 */
const positionMarketsArgs = (network: BorrowNetwork) => ({
  network,
  scope: "all" as const,
});

/**
 * Both resources of one owner's Borrow Positions. Keep a previous result
 * through a refetch, never across a switch of owner or network.
 */
export const borrowPositionsQueries = <I, M = never>(
  ownerOf: (input: I) => WalletScopeOwnerArgs | undefined,
  onChange?: () => M
) => ({
  positionData: {
    query: BorrowPositionData,
    args: (input: I) => {
      const owner = ownerOf(input);
      return owner && isBorrowNetwork(owner.network) ? owner : undefined;
    },
    dropPrevious: true,
    onChange,
  },
  positionMarkets: {
    query: BorrowMarkets,
    args: (input: I) => {
      const owner = ownerOf(input);
      return owner && isBorrowNetwork(owner.network)
        ? positionMarketsArgs(owner.network)
        : undefined;
    },
    dropPrevious: true,
    onChange,
  },
});

export type BorrowPositionsResults = Readonly<{
  positionData: Query.Result<typeof BorrowPositionData>;
  positionMarkets: Query.Result<typeof BorrowMarkets>;
}>;

/** The integrations read by the account can themselves have failed. */
export const retryBorrowPositions = (
  owner: WalletScopeOwnerArgs
): ReadonlyArray<Query.Target> =>
  isBorrowNetwork(owner.network)
    ? [
        BorrowIntegrations,
        BorrowPositionData.entry(owner),
        BorrowMarkets.entry(positionMarketsArgs(owner.network)),
      ]
    : [];

/** The owner's account in one integration, from the last read of them all. */
const accountIn = (
  positionData: BorrowPositionsResults["positionData"],
  integrationId: IntegrationId
) =>
  AsyncResult.getOrElse(positionData, () => []).find(
    ({ integration }) => integration.id === integrationId
  );

/**
 * Whether the reads one integration's positions need failed: its account or
 * the markets. Either read can fail while the other is still loading.
 */
export const borrowPositionsFailed = (
  { positionData, positionMarkets }: BorrowPositionsResults,
  integrationId: IntegrationId
) =>
  (!positionData.waiting &&
    (AsyncResult.isFailure(positionData) ||
      (AsyncResult.isSuccess(positionData) &&
        accountIn(positionData, integrationId)?._tag !== "Read"))) ||
  (AsyncResult.isFailure(positionMarkets) && !positionMarkets.waiting);

const positionsFrom = (
  accounts: Query.Success<typeof BorrowPositionData>,
  { items, rejected }: Query.Success<typeof BorrowMarkets>
) =>
  deriveBorrowPositions({
    integrationAccountSnapshots: accounts.flatMap((account) =>
      account._tag === "Unread"
        ? []
        : [
            {
              accountSnapshot: account.position,
              integration: account.integration,
            },
          ]
    ),
    markets: items,
    uncheckedIntegrations: accounts.flatMap(({ _tag, integration }) =>
      _tag === "Read" ? [] : [integration]
    ),
    unreadableMarketIds: rejected,
  });

/** A failed refetch keeps the last usable positions. */
export const borrowPositionsOf = ({
  positionData,
  positionMarkets,
}: BorrowPositionsResults): AsyncResult.AsyncResult<
  BorrowPositions,
  BorrowReadError
> =>
  AsyncResult.map(
    AsyncResult.all({ positionData, positionMarkets }),
    ({ positionData, positionMarkets }) =>
      positionsFrom(positionData, positionMarkets)
  );

/** The integration's account and the markets were read, with no read under way. */
export const borrowPositionsAreFresh = (
  { positionData, positionMarkets }: BorrowPositionsResults,
  integrationId: IntegrationId
) =>
  AsyncResult.isSuccess(positionData) &&
  !positionData.waiting &&
  accountIn(positionData, integrationId)?._tag === "Read" &&
  AsyncResult.isSuccess(positionMarkets) &&
  !positionMarkets.waiting;

/** The last positions read, through a refetch or a failed one, and markets. */
export const lastBorrowPositionsOf = (results: BorrowPositionsResults) =>
  Option.getOrNull(
    Option.all({
      positions: AsyncResult.value(borrowPositionsOf(results)),
      markets: AsyncResult.value(results.positionMarkets).pipe(
        Option.map(({ items }) => items)
      ),
    })
  );
