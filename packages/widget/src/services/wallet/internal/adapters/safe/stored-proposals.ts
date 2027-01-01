/**
 * The proposals made to each Safe for the transactions an API records, kept
 * across page loads: Activity can ask for the same transaction again, and
 * must then follow its proposal instead of making another.
 */
import { DateTime, Duration, Option, Schema } from "effect";

import { TransactionId } from "../../../../../domain/identity/identifiers.ts";
import {
  type WalletScopeOwner,
  walletScopeOwnerId,
} from "../../../../../domain/wallet/wallet-scope.ts";
import { config } from "../../../../../shared/config/widget-defaults.ts";

const StoredProposals = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      /** The transaction it was proposed for. */
      transaction: Schema.String,
      safeTxHash: Schema.NonEmptyString,
      /** When the widget last saw it executed; null while it never did. */
      executedAt: Schema.NullOr(Schema.DateTimeUtcFromMillis),
    })
  )
);
type StoredProposals = typeof StoredProposals.Type;

const decode = Schema.decodeOption(StoredProposals);
const encode = Schema.encodeSync(StoredProposals);

// An executed one is needed only until its API records the hash.
const executedAge = Duration.days(7);
const limit = 100;

/**
 * `proposals`, oldest first, without those executed long ago and at most
 * `limit` of them. One not seen executed has no age limit, as its owners can
 * approve it at any time, and is dropped only once no executed one is left.
 */
const bounded = (
  proposals: StoredProposals,
  now: DateTime.Utc
): StoredProposals => {
  const kept = proposals.filter(
    ({ executedAt }) =>
      executedAt === null ||
      Duration.isLessThan(DateTime.distance(executedAt, now), executedAge)
  );
  const dropped = new Set(
    [
      ...kept.filter(({ executedAt }) => executedAt !== null),
      ...kept.filter(({ executedAt }) => executedAt === null),
    ].slice(0, Math.max(0, kept.length - limit))
  );
  return kept.filter((proposal) => !dropped.has(proposal));
};

/** What storage keeps of one transaction's proposal. */
export type StoredProposal = Readonly<{
  /** The proposal's `safeTxHash`; null without one. */
  find: () => string | null;
  /** Keeps `safeTxHash` in place of an earlier proposal's. */
  keep: (
    proposal: Readonly<{
      executed: boolean;
      now: DateTime.Utc;
      safeTxHash: string;
    }>
  ) => void;
  /** Drops `safeTxHash`, never a proposal made since. */
  drop: (safeTxHash: string) => void;
}>;

/** What `storage` keeps of the proposals made to `owner`'s Safe. */
const proposalsOf = (storage: () => Storage, owner: WalletScopeOwner) => {
  const key = `${config.appPrefix}@1//safeProposals/${walletScopeOwnerId(owner)}`;
  const read = (): StoredProposals =>
    Option.getOrElse(decode(storage().getItem(key) ?? "[]"), () => []);
  const write = (proposals: StoredProposals) => {
    try {
      storage().setItem(key, encode(proposals));
    } catch {
      // A full storage: the signer remembers its own until it is gone.
    }
  };
  return { read, write } as const;
};

const yieldPrefix = "yield:";

/** What a transaction Yield records is kept under. */
export const yieldTransactionKey = (id: string) => `${yieldPrefix}${id}`;

/** A Yield transaction's proposal the widget never saw executed. */
export type OpenYieldProposal = Readonly<{
  safeTxHash: string;
  transactionId: TransactionId;
}>;

/** What `storage` keeps of `owner`'s open Yield proposals. */
export const openYieldProposals = (
  storage: () => Storage,
  owner: WalletScopeOwner
): ReadonlyArray<OpenYieldProposal> =>
  proposalsOf(storage, owner)
    .read()
    .flatMap(({ executedAt, safeTxHash, transaction }) =>
      executedAt === null && transaction.startsWith(yieldPrefix)
        ? [
            {
              safeTxHash,
              transactionId: TransactionId.make(
                transaction.slice(yieldPrefix.length)
              ),
            },
          ]
        : []
    );

/** What `storage` keeps of the proposal for `transaction` of `owner`'s Safe. */
export const storedProposal = (
  storage: () => Storage,
  owner: WalletScopeOwner,
  transaction: string
): StoredProposal => {
  const { read, write } = proposalsOf(storage, owner);

  return {
    find: () =>
      read().find((stored) => stored.transaction === transaction)?.safeTxHash ??
      null,
    keep: ({ executed, now, safeTxHash }) =>
      write(
        bounded(
          [
            ...read().filter((stored) => stored.transaction !== transaction),
            { transaction, safeTxHash, executedAt: executed ? now : null },
          ],
          now
        )
      ),
    drop: (safeTxHash) =>
      write(read().filter((stored) => stored.safeTxHash !== safeTxHash)),
  };
};
