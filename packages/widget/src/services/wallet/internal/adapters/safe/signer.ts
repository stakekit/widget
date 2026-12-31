import { TransactionStatus } from "@safe-global/safe-apps-sdk";
import {
  DateTime,
  Duration,
  Effect,
  identity,
  Predicate,
  Schedule,
  Schema,
  Stream,
} from "effect";
import type { Address, Hex } from "viem";
import { createWalletClient, custom } from "viem";

import { TransactionHash } from "../../../../../domain/identity/identifiers.ts";
import type { WalletScopeOwner } from "../../../../../domain/wallet/wallet-scope.ts";
import { pageStorage } from "../../../../persistence/page-storage.ts";
import type {
  ConnectorWithProposals,
  ExecutedProposal,
} from "../../../wallet-connectors.ts";
import {
  WalletBroadcastError,
  WalletDecodeError,
  WalletProposalPendingError,
  WalletSigningError,
} from "../../../wallet-errors.ts";
import { decodeWalletSignature } from "../../../wallet-transactions.ts";
import {
  decodeAndPrepareBorrowEvmTransaction,
  decodeAndPrepareEvmTransaction,
  requireEvmAccount,
} from "../evm/transaction.ts";
import {
  broadcastResult,
  requestWallet,
  signFailure,
} from "../transaction-signing.ts";
import { asWalletRejection } from "../wallet-decline.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import {
  type OpenYieldProposal,
  openYieldProposals,
  type StoredProposal,
  storedProposal,
  yieldTransactionKey,
} from "./stored-proposals.ts";

/** What the Safe app's frame answers when the user closes its dialog. */
const asSafeRejection = asWalletRejection(
  ({ message }) => message === "Transaction was rejected"
);

type SafeTransaction = Readonly<{ data: string; to: string; value: string }>;

/** What the widget proposed to the Safe for one transaction. */
type Proposal = Readonly<{
  /** The Execution that made it; null for one read from storage. */
  execution: symbol | null;
  safeTxHash: Promise<string>;
}>;

/** A transaction an Execution needs proposed, unless it already was. */
type Proposing = Readonly<{
  execution: symbol;
  key: string;
  /** What storage keeps of its proposal; null for a Direct Transaction. */
  stored: StoredProposal | null;
  transaction: SafeTransaction;
}>;

/** The Safe's answer to a proposal; without a hash nothing can follow it. */
const decodeProposal = Schema.decodeUnknownPromise(
  Schema.Struct({ safeTxHash: Schema.NonEmptyString })
);

const SafeStatus = Schema.Struct({
  txStatus: Schema.Enum(TransactionStatus),
  // Absent until the Safe's owners execute the transaction.
  txHash: Schema.optional(Schema.NullOr(TransactionHash)),
});

/** What became of a proposal, as far as the Safe's answers can be trusted. */
type ProposalOutcome =
  | { readonly _tag: "Executed"; readonly hash: TransactionHash }
  | { readonly _tag: "Failed"; readonly status: typeof SafeStatus.Type }
  | { readonly _tag: "Waiting" };

/**
 * How long a proposal must read `CANCELLED` to count as rejected. The Safe
 * says so of any transaction whose nonce was used, also of one just executed
 * until its indexer saw that, which takes seconds.
 */
const indexingLag = Duration.minutes(2);

/** How often proposals no Execution may be following are looked at. */
const lookInterval = Duration.minutes(5);

/** What the signer calls on the Safe Apps SDK's `txs`. */
export type SafeTransactions = {
  readonly getBySafeTxHash: (safeTxHash: string) => Promise<unknown>;
  readonly send: (input: { txs: Array<SafeTransaction> }) => Promise<unknown>;
};

export const makeSafeSigner = ({
  confirmationRetries = 120,
  confirmationSchedule = Schedule.spaced("7 seconds"),
  getProvider,
  storage = pageStorage,
  transactions,
}: {
  readonly confirmationRetries?: number;
  readonly confirmationSchedule?: ReturnType<typeof Schedule.spaced>;
  /** The Safe's EIP-1193 provider, for messages and typed data. */
  readonly getProvider: () => Promise<Parameters<typeof custom>[0]>;
  /** Where proposals are remembered across page loads. */
  readonly storage?: () => Storage;
  readonly transactions: SafeTransactions;
}): ConnectorWithProposals & WalletSigner => {
  const proposals = new Map<string, Proposal>();
  /** Since when each proposal has read `CANCELLED`, with no other answer. */
  const cancelledSince = new Map<string, DateTime.Utc>();

  /**
   * What became of the proposal. It still waits while the Safe gives no status
   * we can read, and while a cancelled one may only be an executed one the
   * Safe has not indexed yet.
   */
  const readOutcome = Effect.fnUntraced(function* (
    safeTxHash: string
  ): Effect.fn.Return<ProposalOutcome> {
    const status = yield* requestWallet(
      "safe-transaction-status",
      () => transactions.getBySafeTxHash(safeTxHash),
      identity
    ).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(SafeStatus)),
      Effect.orElseSucceed(() => null)
    );
    if (status?.txStatus === TransactionStatus.CANCELLED) {
      const now = yield* DateTime.now;
      const since = cancelledSince.get(safeTxHash) ?? now;
      cancelledSince.set(safeTxHash, since);
      return Duration.isLessThan(DateTime.distance(since, now), indexingLag)
        ? { _tag: "Waiting" }
        : { _tag: "Failed", status };
    }
    cancelledSince.delete(safeTxHash);
    if (status?.txStatus === TransactionStatus.FAILED) {
      return { _tag: "Failed", status };
    }
    return status?.txHash && status.txStatus === TransactionStatus.SUCCESS
      ? { _tag: "Executed", hash: status.txHash }
      : { _tag: "Waiting" };
  });

  /**
   * Waits until the Safe's owners approve and execute the proposal, failing
   * with a `WalletProposalPendingError` if they have not by the last read.
   */
  const confirmed = (safeTxHash: string, stored: StoredProposal | null) =>
    Effect.gen(function* () {
      const outcome = yield* readOutcome(safeTxHash);

      switch (outcome._tag) {
        case "Executed":
          stored?.keep({
            executed: true,
            now: yield* DateTime.now,
            safeTxHash,
          });
          return outcome.hash;
        case "Failed":
          stored?.drop(safeTxHash);
          return yield* new WalletBroadcastError({
            cause: outcome.status,
            customMessage: null,
          });
        case "Waiting":
          return yield* new WalletProposalPendingError();
      }
    }).pipe(
      Effect.retry({
        schedule: confirmationSchedule,
        times: confirmationRetries,
        while: ({ _tag }) => _tag === "WalletProposalPendingError",
      })
    );

  const awaitHash = ({ safeTxHash }: Proposal) =>
    requestWallet("safe-send-transactions", () => safeTxHash, asSafeRejection);

  /** Waits for what `proposal` comes to, once the Safe made it. */
  const follow = (proposal: Proposal, stored: StoredProposal | null) =>
    awaitHash(proposal).pipe(
      Effect.flatMap((safeTxHash) => confirmed(safeTxHash, stored))
    );

  const propose = (
    { execution, key, stored, transaction }: Proposing,
    now: DateTime.Utc
  ): Proposal => {
    // Kept from the request on: the Safe may answer after the user left.
    const safeTxHash = transactions
      .send({ txs: [transaction] })
      .then((sent) => decodeProposal(sent))
      .then(
        (decoded) => {
          stored?.keep({
            executed: false,
            now,
            safeTxHash: decoded.safeTxHash,
          });
          return decoded.safeTxHash;
        },
        (cause: unknown) => {
          proposals.delete(key);
          throw cause;
        }
      );
    const proposal = { execution, safeTxHash };
    proposals.set(key, proposal);
    return proposal;
  };

  /** The latest proposal, which another page or tab may have made. */
  const latest = ({
    key,
    stored,
  }: Pick<Proposing, "key" | "stored">): Proposal | undefined => {
    const safeTxHash = stored?.find();
    return safeTxHash
      ? { execution: null, safeTxHash: Promise.resolve(safeTxHash) }
      : proposals.get(key);
  };

  /**
   * The transaction's one proposal, made if there is none. One that failed is
   * replaced for any Execution but the one that made it, whose Retry repeats
   * the failure: the others only followed it, or are confirmed since.
   */
  const proposalFor = Effect.fn("safeProposalFor")(function* (
    proposing: Proposing
  ) {
    const now = yield* DateTime.now;
    const own = proposals.get(proposing.key);
    if (own?.execution === proposing.execution) return own;
    const existing = latest(proposing);
    if (!existing) return propose(proposing, now);

    const safeTxHash = yield* awaitHash(existing);
    const outcome = yield* readOutcome(safeTxHash);
    if (outcome._tag !== "Failed") return existing;
    proposing.stored?.drop(safeTxHash);
    return propose(proposing, now);
  });

  const sign = (
    operation: "message" | "typed-data",
    owner: WalletScopeOwner,
    request: (
      client: ReturnType<typeof createWalletClient>,
      account: Address
    ) => Promise<unknown>
  ) =>
    requireEvmAccount(owner.address).pipe(
      Effect.flatMap((account) =>
        requestWallet(
          `safe-${operation}`,
          () =>
            getProvider().then((provider) =>
              request(
                createWalletClient({ transport: custom(provider) }),
                account
              )
            ),
          asSafeRejection
        ).pipe(
          Effect.mapError(
            signFailure(
              operation,
              (cause) => new WalletSigningError({ cause, operation })
            )
          )
        )
      ),
      // The Safe's provider answers `0x` once it proposed to sign on-chain.
      Effect.flatMap((signature) =>
        signature === "0x"
          ? Effect.fail(
              new WalletSigningError({
                cause: "The Safe signs on-chain, not off-chain",
                operation,
              })
            )
          : decodeWalletSignature(signature, operation)
      )
    );

  /** What executing an open proposal came to; null while it was not. */
  const lookAt = Effect.fnUntraced(function* (
    owner: WalletScopeOwner,
    { safeTxHash, transactionId }: OpenYieldProposal
  ): Effect.fn.Return<ExecutedProposal | null> {
    const stored = storedProposal(
      storage,
      owner,
      yieldTransactionKey(transactionId)
    );
    const outcome = yield* readOutcome(safeTxHash);
    if (outcome._tag === "Failed") stored.drop(safeTxHash);
    if (outcome._tag !== "Executed") return null;
    return {
      hash: outcome.hash,
      onRegistered: Effect.map(DateTime.now, (now) =>
        stored.keep({ executed: true, now, safeTxHash })
      ),
      transactionId,
    };
  });

  return {
    executedProposals: (owner) =>
      Stream.tick(lookInterval).pipe(
        Stream.flatMap(() =>
          Stream.fromIterable(openYieldProposals(storage, owner))
        ),
        Stream.mapEffect((proposal) => lookAt(owner, proposal)),
        Stream.filter(Predicate.isNotNull)
      ),
    followProposal: (owner, transactionId) => {
      const key = yieldTransactionKey(transactionId);
      const stored = storedProposal(storage, owner, key);
      const proposal = latest({ key, stored });
      return proposal ? broadcastResult(follow(proposal, stored)) : null;
    },
    signTransaction: Effect.fn("signSafeTransaction")(function* ({
      execution,
      owner,
      ...input
    }) {
      const address = yield* requireEvmAccount(owner.address);
      const decode: Effect.Effect<
        {
          readonly data: Hex;
          readonly to: Address;
          readonly value?: Hex | undefined;
        },
        Schema.SchemaError
      > =
        input.family === "borrow"
          ? decodeAndPrepareBorrowEvmTransaction({ address, tx: input.tx })
          : decodeAndPrepareEvmTransaction({ address, tx: input.tx });
      const {
        data,
        to,
        value = "0",
      } = yield* decode.pipe(
        Effect.mapError((cause) => new WalletDecodeError({ cause }))
      );
      const transaction = { data, to, value };
      // Each Flow Session names a Direct Transaction anew, so what it does
      // finds the proposal an earlier one left open.
      const isDirect = input.family === "yield" && !input.externalRequest;
      const recordedKey =
        input.family === "yield"
          ? yieldTransactionKey(input.txMeta.txId)
          : `borrow:${input.txMeta.txId}`;
      const key = isDirect
        ? ["direct", to, data, value].join(":")
        : recordedKey;
      // Such a key can't outlive the page: one executed since would stand in
      // for the same transaction needed again.
      const stored = isDirect ? null : storedProposal(storage, owner, key);

      return yield* broadcastResult(
        proposalFor({ execution, key, stored, transaction }).pipe(
          Effect.flatMap((proposal) => follow(proposal, stored)),
          // The same Direct Transaction may be needed again later.
          Effect.tap(() =>
            Effect.sync(() => {
              if (isDirect) proposals.delete(key);
            })
          )
        )
      );
    }),
    signMessage: ({ message, owner }) =>
      sign("message", owner, (client, account) =>
        client.signMessage({ account, message })
      ),
    // No `signPermit`: Zama takes only the owner's own ECDSA signature, which
    // no signature of a Safe's owners is.
    signTypedData: ({ owner, typedData }) =>
      sign("typed-data", owner, (client, account) =>
        client.signTypedData({ ...typedData, account })
      ),
  };
};
