import { Deferred, Effect, Exit, FiberSet, Option, Ref } from "effect";

import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  WalletOwnerMismatchError,
  type WalletRuntimeInvariantError,
} from "../../wallet/wallet-errors.ts";
import { WalletService } from "../../wallet/wallet-service.ts";
import type {
  DirectTransactionLedger,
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
  readonly outcome: Deferred.Deferred<WalletAnswer, WalletRequestFailure>;
};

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
    outcome: Effect.Effect<WalletAnswer, WalletRequestFailure>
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
  const checkOwner = Effect.fnUntraced(function* ({
    expectedOwner,
    operation,
  }: WalletRequester) {
    const { connection } = yield* wallet.state;
    const refuse = (reason: WalletOwnerMismatchError["reason"]) =>
      new WalletOwnerMismatchError({ operation, reason });
    if (connection.status !== "connected") return yield* refuse("disconnected");
    if (connection.network !== expectedOwner.network) {
      return yield* refuse("network-changed");
    }
    if (!sameWalletScopeOwner(connection, expectedOwner)) {
      return yield* refuse("account-changed");
    }
  });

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

  const open = (requester: WalletRequester, send: Send, restore: Restore) => {
    const execution = Ref.getUnsafe(requester.execution);
    const request: WalletRequest = {
      answer: null,
      execution,
      holders: 1,
      outcome: Deferred.makeUnsafe(),
    };
    add(requester, request);
    return send(execution).pipe(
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
    /** Asks the wallet through `send`, unless it was already asked. */
    ask: (
      requester: WalletRequester,
      send: Send
    ): Effect.Effect<WalletAnswer, WalletRequestFailure> =>
      Effect.uninterruptibleMask((restore) => {
        const request = find(requester);
        return request
          ? awaitOpen(requester, request, restore)
          : open(requester, send, restore);
      }),
    /**
     * Joins the transaction's request, open or answered by sending it;
     * `None` when it has none.
     */
    join: (
      requester: WalletRequester
    ): Effect.Effect<Option.Option<WalletAnswer>, WalletRequestFailure> =>
      Effect.uninterruptibleMask((restore) => {
        const request = find(requester);
        return request
          ? Effect.asSome(awaitOpen(requester, request, restore))
          : Effect.succeedNone;
      }),
  } as const;
});

export type WalletRequests = Effect.Success<
  ReturnType<typeof makeWalletRequests>
>;
