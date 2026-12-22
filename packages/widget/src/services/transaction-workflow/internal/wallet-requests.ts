import { Deferred, Effect, Exit, FiberSet, Option, Ref } from "effect";

import type { WalletScopeOwner } from "../../../domain/wallet/wallet-scope.ts";
import type {
  WalletOwnerMismatchError,
  WalletRuntimeInvariantError,
} from "../../wallet/wallet-errors.ts";
import { requireWalletOwner } from "../../wallet/wallet-owner-check.ts";
import { WalletService } from "../../wallet/wallet-service.ts";
import type {
  DirectTransactionLedger,
  TransactionSignError,
  TransactionSignWalletOperationCause,
} from "../transaction-workflow-model.ts";
import type { HeldHashRegistration } from "./held-hash-registration.ts";
import type { TransactionWorkflowSource, WalletAnswer } from "./state.ts";

export type WalletRequestFailure =
  | TransactionSignWalletOperationCause
  | WalletOwnerMismatchError
  | WalletRuntimeInvariantError;

/** What the wallet is asked to sign. */
type WalletRequestOperation = WalletOwnerMismatchError["operation"];

/** An Execution that needs the wallet's answer for a transaction. */
export type WalletRequester = Readonly<{
  /**
   * The Execution as the wallet knows it, the same on its every Retry. One
   * that joins a request takes the identity it was asked with.
   */
  execution: Ref.Ref<symbol>;
  /** The workflow's Wallet Scope Owner; the wallet signs only for it. */
  expectedOwner: WalletScopeOwner;
  /** Names the Flow Session a Direct Transaction belongs to. */
  ledger: DirectTransactionLedger;
  operation: WalletRequestOperation;
  /** Records the wallet's answer in the workflow's state at once. */
  record: (answer: WalletAnswer) => Effect.Effect<void>;
  source: TransactionWorkflowSource;
}>;

type WalletRequest = {
  answer: WalletAnswer | null;
  readonly execution: symbol;
  /** The Executions waiting for the answer, or given it. */
  holders: number;
  readonly outcome: Deferred.Deferred<WalletAnswer, RequestFailure>;
};

/** Why a request got no answer, or could not be prepared. */
type RequestFailure = TransactionSignError | WalletRequestFailure;

/** Asks the wallet, under the Execution the request was opened with. */
type Send = (
  execution: symbol
) => Effect.Effect<WalletAnswer, WalletRequestFailure>;

type Restore = <A, E, R>(
  effect: Effect.Effect<A, E, R>
) => Effect.Effect<A, E, R>;

/**
 * The one way to ask the wallet. A transaction has at most one request: an
 * Execution that needs one the wallet is already asking about joins it, and a
 * decline ends it for all of them.
 *
 * Requests run under the Application Runtime Generation, not the workflow: a
 * wallet can keep signing after the user leaves the Transaction Flow. An
 * answer that finds every Execution gone is registered, if it is a hash or an
 * External Request, and dropped if the wallet only signed.
 */
export const makeWalletRequests = Effect.fn("makeWalletRequests")(function* (
  heldHashes: HeldHashRegistration
) {
  const wallet = yield* WalletService;
  const fibers = yield* FiberSet.make();
  // By transaction; a Direct one's ID is unique only in its Flow Session.
  const requests = new Map<
    DirectTransactionLedger | "Borrow" | "Yield",
    Map<string, WalletRequest>
  >();
  const scopeOf = ({ ledger, source }: WalletRequester) =>
    source._tag === "Direct" ? ledger : source._tag;
  const find = (requester: WalletRequester) =>
    requests.get(scopeOf(requester))?.get(requester.source.transaction.id);
  const add = (requester: WalletRequester, request: WalletRequest) => {
    const scope = scopeOf(requester);
    const scoped = requests.get(scope) ?? new Map<string, WalletRequest>();
    requests.set(scope, scoped.set(requester.source.transaction.id, request));
  };
  const remove = (requester: WalletRequester) => {
    const scope = scopeOf(requester);
    const scoped = requests.get(scope);
    scoped?.delete(requester.source.transaction.id);
    if (scoped?.size === 0) requests.delete(scope);
  };

  /**
   * Whether the wallet put a transaction an API records on its way. Its
   * request is kept: until the API holds the hash or the External Request,
   * only this answer says that asking again would send a second one. The
   * Direct Transaction Ledger says so for a Direct Transaction.
   */
  const isSent = (
    { source }: WalletRequester,
    { answer }: WalletRequest
  ): boolean =>
    source._tag !== "Direct" &&
    answer !== null &&
    ("externalId" in answer || answer.broadcasted);

  /** Registers an answer no Execution is left to use. */
  const registerUnheld = (
    { expectedOwner, source }: WalletRequester,
    { answer, holders }: WalletRequest
  ) =>
    answer !== null && holders === 0 && source._tag !== "Direct"
      ? heldHashes.registerLateAnswer(source, answer, expectedOwner)
      : Effect.void;

  /**
   * Awaits `outcome` for an Execution counted among the request's holders,
   * from an uninterruptible region. The answer is recorded before the
   * workflow can be interrupted again, so a workflow ending right after it
   * still holds it for `registerHeldState`.
   */
  const receive = (
    requester: WalletRequester,
    request: WalletRequest,
    outcome: Effect.Effect<WalletAnswer, RequestFailure>
  ) =>
    outcome.pipe(
      Effect.onError(() =>
        Effect.suspend(() => {
          request.holders -= 1;
          return registerUnheld(requester, request);
        })
      ),
      Effect.tap(requester.record)
    );

  /** The wallet refuses another account's request; so does joining one. */
  const checkOwner = ({ expectedOwner, operation }: WalletRequester) =>
    Effect.flatMap(wallet.state, ({ connection }) =>
      requireWalletOwner(operation, connection, expectedOwner)
    );

  const awaitOpen = (
    requester: WalletRequester,
    request: WalletRequest,
    restore: Restore
  ) => {
    request.holders += 1;
    return checkOwner(requester).pipe(
      Effect.andThen(Ref.set(requester.execution, request.execution)),
      Effect.andThen(Deferred.await(request.outcome)),
      restore,
      (outcome) => receive(requester, request, outcome)
    );
  };

  /**
   * The hash the Ledger holds for a Direct Transaction sent since the workflow
   * read it. A confirmed approval proves nothing about the allowance now.
   */
  const findSent = ({
    ledger,
    source,
  }: WalletRequester): WalletAnswer | null => {
    if (source._tag !== "Direct") return null;
    const { approval, id } = source.transaction;
    const sent = Ref.getUnsafe(ledger).get(id);
    return !sent || (sent._tag === "Confirmed" && approval)
      ? null
      : { broadcasted: true, signedTx: sent.hash };
  };

  /** The answer the transaction has or waits for; null when it has neither. */
  const resume = (requester: WalletRequester, restore: Restore) => {
    const request = find(requester);
    if (request) return awaitOpen(requester, request, restore);
    const sent = findSent(requester);
    return sent && Effect.as(requester.record(sent), sent);
  };

  const open = (
    requester: WalletRequester,
    prepare: Effect.Effect<Send, TransactionSignError>,
    restore: Restore
  ) => {
    const execution = Ref.getUnsafe(requester.execution);
    const request: WalletRequest = {
      answer: null,
      execution,
      holders: 1,
      outcome: Deferred.makeUnsafe(),
    };
    add(requester, request);
    return prepare.pipe(
      // Everyone may leave while it is prepared: then nobody asked.
      Effect.flatMap((send) =>
        request.holders === 0 ? Effect.interrupt : send(execution)
      ),
      Effect.onExit((exit) =>
        Effect.suspend(() => {
          if (Exit.isSuccess(exit)) request.answer = exit.value;
          if (!isSent(requester, request)) remove(requester);
          return registerUnheld(requester, request);
        }).pipe(Effect.andThen(Deferred.done(request.outcome, exit)))
      ),
      FiberSet.run(fibers),
      Effect.andThen(
        receive(requester, request, restore(Deferred.await(request.outcome)))
      )
    );
  };

  // Each finds and holds a request in one step, so nothing opens a second one
  // in between, and an interruption never leaves one nobody was counted for.
  return {
    /**
     * Asks the wallet with what `prepare` makes, unless it was already asked.
     * The request is held while it is prepared, so nobody else opens one.
     */
    ask: (
      requester: WalletRequester,
      prepare: Effect.Effect<Send, TransactionSignError>
    ): Effect.Effect<WalletAnswer, RequestFailure> =>
      Effect.uninterruptibleMask(
        (restore) =>
          resume(requester, restore) ?? open(requester, prepare, restore)
      ),
    /**
     * Joins the transaction's request, open or answered by sending it;
     * `None` when it has none.
     */
    join: (
      requester: WalletRequester
    ): Effect.Effect<Option.Option<WalletAnswer>, RequestFailure> =>
      Effect.uninterruptibleMask((restore) => {
        const answer = resume(requester, restore);
        return answer ? Effect.asSome(answer) : Effect.succeedNone;
      }),
  } as const;
});

export type WalletRequests = Effect.Success<
  ReturnType<typeof makeWalletRequests>
>;
