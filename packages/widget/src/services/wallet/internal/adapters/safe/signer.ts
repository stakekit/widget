import { TransactionStatus } from "@safe-global/safe-apps-sdk";
import { DateTime, Effect, identity, Schedule, Schema } from "effect";
import type { Address, Hex } from "viem";
import { createWalletClient, custom } from "viem";

import type { WalletScopeOwner } from "../../../../../domain/wallet/wallet-scope.ts";
import { pageStorage } from "../../../../persistence/page-storage.ts";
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
import { type StoredProposal, storedProposal } from "./stored-proposals.ts";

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
  txHash: Schema.optional(Schema.NullOr(Schema.NonEmptyString)),
});

const hasFailed = ({ txStatus }: typeof SafeStatus.Type): boolean =>
  txStatus === TransactionStatus.FAILED ||
  txStatus === TransactionStatus.CANCELLED;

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
}): WalletSigner => {
  const proposals = new Map<string, Proposal>();

  /** The proposal's status; null while the Safe answers none we can read. */
  const readStatus = (safeTxHash: string) =>
    requestWallet(
      "safe-transaction-status",
      () => transactions.getBySafeTxHash(safeTxHash),
      identity
    ).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(SafeStatus)),
      Effect.orElseSucceed(() => null)
    );

  /**
   * Waits until the Safe's owners approve and execute the proposal, failing
   * with a `WalletProposalPendingError` if they have not by the last read.
   */
  const confirmed = (safeTxHash: string, stored: StoredProposal | null) =>
    Effect.gen(function* () {
      const status = yield* readStatus(safeTxHash);

      if (status?.txHash && status.txStatus === TransactionStatus.SUCCESS) {
        stored?.keep({
          executed: true,
          now: yield* DateTime.now,
          safeTxHash,
        });
        return status.txHash;
      }

      if (status && hasFailed(status)) {
        stored?.drop(safeTxHash);
        return yield* new WalletBroadcastError({
          cause: status,
          customMessage: null,
        });
      }

      return yield* new WalletProposalPendingError();
    }).pipe(
      Effect.retry({
        schedule: confirmationSchedule,
        times: confirmationRetries,
        while: ({ _tag }) => _tag === "WalletProposalPendingError",
      })
    );

  const awaitHash = ({ safeTxHash }: Proposal) =>
    requestWallet("safe-send-transactions", () => safeTxHash, asSafeRejection);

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
  const latest = ({ key, stored }: Proposing): Proposal | undefined => {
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
    const status = yield* readStatus(safeTxHash);
    if (!status || !hasFailed(status)) return existing;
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

  return {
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
      const key = (
        isDirect
          ? ["direct", to, data, value]
          : [input.family, input.txMeta.txId]
      ).join(":");
      // Such a key can't outlive the page: one executed since would stand in
      // for the same transaction needed again.
      const stored = isDirect ? null : storedProposal(storage, owner, key);

      return yield* broadcastResult(
        proposalFor({ execution, key, stored, transaction }).pipe(
          Effect.flatMap(awaitHash),
          Effect.flatMap((safeTxHash) => confirmed(safeTxHash, stored)),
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
