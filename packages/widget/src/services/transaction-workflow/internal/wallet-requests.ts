import {
  Cause,
  type DateTime,
  Deferred,
  Effect,
  Exit,
  Fiber,
  FiberSet,
  HashMap,
  Option,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";

import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
  walletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  type ExecutedProposal,
  isConnectorWithProposals,
  isRawExternalProvider,
} from "../../wallet/wallet-connectors.ts";
import {
  mayStillBeSent,
  type WalletOutcomeUnknownError,
  type WalletOwnerMismatchError,
  type WalletProposalPendingError,
  type WalletRequestUnsupportedError,
  type WalletRuntimeInvariantError,
} from "../../wallet/wallet-errors.ts";
import { requireWalletOwner } from "../../wallet/wallet-owner-check.ts";
import { WalletService } from "../../wallet/wallet-service.ts";
import type {
  DirectTransactionLedger,
  TransactionSignError,
  TransactionSignWalletOperationCause,
  TransactionSubmissionError,
} from "../transaction-workflow-model.ts";
import type { HeldHashRegistration } from "./held-hash-registration.ts";
import type {
  TransactionWorkflowSource,
  TransactionWorkflowSubmission,
  WalletAnswer,
} from "./state.ts";

export type WalletRequestFailure =
  | TransactionSignWalletOperationCause
  | WalletOutcomeUnknownError
  | WalletOwnerMismatchError
  | WalletProposalPendingError
  | WalletRequestUnsupportedError
  | WalletRuntimeInvariantError;

/** What the wallet is asked to sign. */
type WalletRequestOperation = WalletOwnerMismatchError["operation"];

/** An Execution that needs the wallet's answer for a transaction. */
export type WalletRequester = Readonly<{
  /** The Execution as the wallet knows it, the same on its every Retry. */
  execution: symbol;
  /** The workflow's Wallet Scope Owner; the wallet signs only for it. */
  expectedOwner: WalletScopeOwner;
  /** What a Direct Transaction is recorded in, and told apart by. */
  ledger: DirectTransactionLedger;
  operation: WalletRequestOperation;
  /** When this Execution's action was previewed here; null if it was not. */
  previewedAt: DateTime.Utc | null;
  /**
   * Runs once the wallet was asked, so never while the request is prepared:
   * from then on it may send the transaction, whoever leaves.
   */
  onAsked: Effect.Effect<void>;
  source: TransactionWorkflowSource;
}>;

/** What an API or a node said to a wallet's answer. */
export type Delivered =
  | { readonly _tag: "Registered" }
  | {
      readonly _tag: "Submitted";
      readonly submission: TransactionWorkflowSubmission;
    };

/** One attempt to deliver a request's answer, for everyone who holds it. */
type Delivery = {
  fiber: Fiber.Fiber<unknown, unknown> | null;
  readonly result: Deferred.Deferred<Delivered, TransactionSubmissionError>;
  /** The Executions told its result: only a Retry of theirs starts another. */
  readonly told: Set<Holder>;
};

/** An Execution, by the identity it keeps on its every Retry. */
type Holder = WalletRequester["execution"];

type WalletRequest = {
  answer: WalletAnswer | null;
  /** Whether the wallet was asked; false once the request ended before. */
  readonly asked: Deferred.Deferred<boolean>;
  delivery: Delivery | null;
  /**
   * Follows the proposal the wallet made, once it was last seen waiting for
   * its Safe's owners; null for any other request, or while it is followed.
   */
  follow: Send | null;
  /** The Executions waiting for the answer, or given it. */
  readonly holders: Set<Holder>;
  /** What asking, or last following its proposal, came to. */
  outcome: Deferred.Deferred<WalletAnswer, RequestFailure>;
  /** The Execution that opened it. */
  readonly requester: WalletRequester;
  /** Nothing is left to deliver: an API acknowledged it or can't take it. */
  settled: boolean;
  /**
   * Whether the API may hold the answer without `delivery` telling: everyone
   * left it answered, so the background may have delivered it, or its record
   * settled it. That record is read before the answer is sent again.
   */
  unattended: boolean;
};

/** An answer, and whether to read the API's record before sending it. */
export type JoinedAnswer = Readonly<{
  readonly answer: WalletAnswer;
  /** Nothing is left to deliver of it. */
  readonly settled: boolean;
  readonly unattended: boolean;
}>;

/** Why a request got no answer, or could not be prepared. */
type RequestFailure = TransactionSignError | WalletRequestFailure;

/** Whether the host or the wallet took the transaction to broadcast it. */
const wasSent = (answer: WalletAnswer): boolean =>
  "externalId" in answer || answer.broadcasted;

/** Whether the wallet may have sent, or can still send, what it did not answer. */
const mayHaveSent = (exit: Exit.Exit<WalletAnswer, RequestFailure>): boolean =>
  Exit.isFailure(exit) &&
  Option.exists(Cause.findErrorOption(exit.cause), mayStillBeSent);

/**
 * What became of an account's latest requests to a Raw External Provider,
 * whether or not an Execution still waits for them: one is `Unanswered`, or
 * the last ones were answered and something was, or may have been, `Sent`, or
 * nothing was (`Unsent`). Another wallet's always read `Unsent`: a prompt the
 * user abandons there may never answer, and must not hold them back.
 */
export type WalletRequestStatus = "Unanswered" | "Sent" | "Unsent";

/** An account's unanswered requests, and whether one asked beside them went out. */
type AskedOfWallet = Readonly<{ unanswered: number; sent: boolean }>;

const nothingAsked: AskedOfWallet = { unanswered: 0, sent: false };

const requestStatusOf = ({
  unanswered,
  sent,
}: AskedOfWallet): WalletRequestStatus => {
  if (unanswered > 0) return "Unanswered";
  return sent ? "Sent" : "Unsent";
};

/**
 * Asks the wallet for the Execution given: the one that opened the request,
 * or the one that follows its proposal.
 */
type Send = (
  execution: symbol
) => Effect.Effect<WalletAnswer, WalletRequestFailure>;

/**
 * The one way to ask the wallet. A transaction has at most one request: an
 * Execution that needs one the wallet is already asking about joins it, and a
 * decline ends it for all of them. They share its answer too, which is sent to
 * its API or node once, for everyone.
 *
 * Requests run under the Widget Instance, not the workflow: a wallet can keep
 * signing after the user leaves the Transaction Flow. An answer that finds
 * every Execution gone is registered, if it is a hash or an External Request,
 * and dropped if the wallet only signed.
 *
 * An API records one submission per transaction, so an answer it took is kept
 * for good: an Execution that read the transaction before then would ask the
 * wallet to send it again, and is given that answer instead. So is a request
 * the wallet may have sent without an answer: whoever joins it is told the
 * same. One the wallet proposed to its Safe is kept too: whoever joins it, by
 * Retry or a new Execution, follows that proposal, whatever became of the
 * payload since. A Direct Transaction's answer is the Ledger's to keep.
 *
 * A Safe's owners may also execute a Yield proposal once nobody follows it, or
 * after the page was loaded again. While that Safe is connected, its hash is
 * then registered without an Execution.
 */
export const makeWalletRequests = Effect.fn("makeWalletRequests")(function* (
  heldHashes: HeldHashRegistration
) {
  const wallet = yield* WalletService;
  const run = yield* FiberSet.makeRuntime();
  // By transaction; a Direct one's ID is unique only in its Ledger.
  const requests = new Map<
    DirectTransactionLedger | "Borrow" | "Yield",
    Map<string, WalletRequest>
  >();
  const askedRawHost = yield* SubscriptionRef.make(
    HashMap.empty<ReturnType<typeof walletScopeOwnerKey>, AskedOfWallet>()
  );
  const askedOf = (
    all: HashMap.HashMap<ReturnType<typeof walletScopeOwnerKey>, AskedOfWallet>,
    owner: WalletScopeOwner
  ) =>
    Option.getOrElse(
      HashMap.get(all, walletScopeOwnerKey(owner)),
      () => nothingAsked
    );
  const changeAsked = (
    owner: WalletScopeOwner,
    change: (current: AskedOfWallet) => AskedOfWallet
  ) =>
    SubscriptionRef.update(askedRawHost, (all) =>
      HashMap.set(all, walletScopeOwnerKey(owner), change(askedOf(all, owner)))
    );
  /** Asks a raw host, counting the request as unanswered until it answers. */
  const askRawHost = (
    owner: WalletScopeOwner,
    send: Effect.Effect<WalletAnswer, WalletRequestFailure>
  ) =>
    changeAsked(owner, ({ unanswered, sent }) => ({
      unanswered: unanswered + 1,
      sent: unanswered > 0 && sent,
    })).pipe(
      Effect.andThen(send),
      Effect.onExit((exit) =>
        changeAsked(owner, ({ unanswered, sent }) => ({
          unanswered: unanswered - 1,
          sent:
            sent ||
            (Exit.isSuccess(exit) ? wasSent(exit.value) : mayHaveSent(exit)),
        }))
      )
    );
  /** What each Execution holds, also once others can no longer join it. */
  const holding = new Map<Holder, WalletRequest>();
  const scopeOf = ({ ledger, source }: WalletRequester) =>
    source._tag === "Direct" ? ledger : source._tag;
  const find = (requester: WalletRequester) =>
    requests.get(scopeOf(requester))?.get(requester.source.transaction.id);
  const add = (requester: WalletRequester, request: WalletRequest) => {
    const scope = scopeOf(requester);
    const scoped = requests.get(scope) ?? new Map<string, WalletRequest>();
    requests.set(scope, scoped.set(requester.source.transaction.id, request));
  };
  /** Lets nobody join `request` anymore; whoever holds it still does. */
  const close = (request: WalletRequest) => {
    const { requester } = request;
    if (find(requester) !== request) return;
    const scope = scopeOf(requester);
    const scoped = requests.get(scope);
    scoped?.delete(requester.source.transaction.id);
    if (scoped?.size === 0) requests.delete(scope);
  };
  /** Nothing is left to deliver; whoever still asks is given its answer. */
  const settle = (request: WalletRequest) => {
    request.settled = true;
    if (request.requester.source._tag === "Direct") close(request);
  };
  /** The transaction is still to be sent: the next one to ask opens another. */
  const forget = (request: WalletRequest) => {
    request.settled = true;
    close(request);
  };

  /**
   * Leaves an answered request to the background once nobody holds it: a hash
   * or an External Request is registered, and a payload the wallet only
   * signed is dropped. The Direct Transaction Ledger keeps a Direct one's.
   */
  const leaveUnattended = (request: WalletRequest) =>
    Effect.suspend(() => {
      const { answer, holders, requester, settled } = request;
      if (answer === null || settled || holders.size > 0) return Effect.void;
      const { expectedOwner, source } = requester;
      if (source._tag === "Direct" || !wasSent(answer)) {
        close(request);
        return Effect.void;
      }
      request.unattended = true;
      return heldHashes.registerLateAnswer(
        source,
        answer,
        expectedOwner,
        Effect.sync(() => settle(request))
      );
    });

  /** Ends `holder`'s share in what it holds; the last one stops sending it. */
  const release = (holder: Holder): Effect.Effect<void> =>
    Effect.suspend(() => {
      const request = holding.get(holder);
      if (!request) return Effect.void;
      holding.delete(holder);
      request.holders.delete(holder);
      if (request.holders.size > 0) return Effect.void;
      const fiber = request.delivery?.fiber;
      // What a settled one was told still answers whoever joins it.
      if (!request.settled) request.delivery = null;
      return (fiber ? Fiber.interrupt(fiber) : Effect.void).pipe(
        Effect.andThen(leaveUnattended(request))
      );
    });

  const hold = (holder: Holder, request: WalletRequest) => {
    request.holders.add(holder);
    holding.set(holder, request);
  };

  /** The wallet refuses another account's request; so does joining one. */
  const checkOwner = ({ expectedOwner, operation }: WalletRequester) =>
    Effect.flatMap(wallet.state, ({ connection }) =>
      requireWalletOwner(operation, connection, expectedOwner)
    );

  /** Runs what `request` ends with, for everyone who waits for it. */
  const resolve = (
    request: WalletRequest,
    answering: Effect.Effect<WalletAnswer, RequestFailure>
  ) => {
    const { asked, outcome } = request;
    run(
      answering.pipe(
        Effect.onExit((exit) =>
          Effect.suspend(() => {
            if (Exit.isSuccess(exit)) request.answer = exit.value;
            else if (!mayHaveSent(exit)) forget(request);
            return leaveUnattended(request);
          }).pipe(
            Effect.andThen(Deferred.succeed(asked, false)),
            Effect.andThen(Deferred.done(outcome, exit))
          )
        )
      )
    );
  };

  /** Asks the wallet with `send`, which also follows what it proposed. */
  const askWallet = (request: WalletRequest, send: Send, execution: symbol) =>
    Deferred.succeed(request.asked, true).pipe(
      Effect.andThen(send(execution)),
      Effect.tapErrorTag("WalletProposalPendingError", () =>
        Effect.sync(() => {
          request.follow = send;
        })
      )
    );

  /** Looks at a proposal left waiting again, unless someone already does. */
  const followProposal = (request: WalletRequest, execution: symbol) => {
    const { follow } = request;
    if (!follow) return;
    request.follow = null;
    request.outcome = Deferred.makeUnsafe();
    resolve(request, askWallet(request, follow, execution));
  };

  /** What `request` comes to, telling `onAsked` once the wallet was asked. */
  const awaitOutcome = (
    { onAsked }: WalletRequester,
    { asked, outcome }: WalletRequest
  ): Effect.Effect<WalletAnswer, RequestFailure> =>
    Deferred.await(asked).pipe(
      Effect.flatMap((wasAsked) => (wasAsked ? onAsked : Effect.void)),
      Effect.andThen(Deferred.await(outcome))
    );

  const joinRequest = (
    requester: WalletRequester,
    request: WalletRequest
  ): Effect.Effect<JoinedAnswer, RequestFailure> => {
    const { execution } = requester;
    hold(execution, request);
    return checkOwner(requester).pipe(
      Effect.tapError(() => release(execution)),
      Effect.andThen(
        Effect.suspend(() => {
          followProposal(request, execution);
          return awaitOutcome(requester, request);
        })
      ),
      Effect.map((answer) => ({
        answer,
        settled: request.settled,
        unattended: request.unattended,
      }))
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
  const resume = (
    requester: WalletRequester
  ): Effect.Effect<JoinedAnswer, RequestFailure> | null => {
    const request = find(requester);
    if (request) return joinRequest(requester, request);
    const answer = findSent(requester);
    if (!answer) return null;
    // What it held was for an earlier transaction.
    holding.delete(requester.execution);
    return Effect.succeed({ answer, settled: false, unattended: false });
  };

  const open = (
    requester: WalletRequester,
    prepare: Effect.Effect<Send, TransactionSignError>
  ): Effect.Effect<JoinedAnswer, RequestFailure> => {
    const { execution } = requester;
    const request: WalletRequest = {
      answer: null,
      asked: Deferred.makeUnsafe(),
      delivery: null,
      follow: null,
      holders: new Set(),
      outcome: Deferred.makeUnsafe(),
      requester,
      settled: false,
      unattended: false,
    };
    add(requester, request);
    hold(execution, request);
    resolve(
      request,
      prepare.pipe(
        // Everyone may leave while it is prepared: then nobody asked.
        Effect.flatMap((send) => {
          if (request.holders.size > 0) {
            const asking = askWallet(request, send, execution);
            return Effect.flatMap(wallet.state, ({ connection }) =>
              isRawExternalProvider(connection.connector)
                ? askRawHost(requester.expectedOwner, asking)
                : asking
            );
          }
          forget(request);
          return Effect.interrupt;
        })
      )
    );
    return Effect.map(awaitOutcome(requester, request), (answer) => ({
      answer,
      settled: false,
      unattended: false,
    }));
  };

  /** Sends the answer everyone holds, once for all of them. */
  const startDelivery = (
    request: WalletRequest,
    send: Effect.Effect<Delivered, TransactionSubmissionError>
  ): Delivery => {
    const delivery: Delivery = {
      fiber: null,
      result: Deferred.makeUnsafe(),
      told: new Set(),
    };
    request.delivery = delivery;
    delivery.fiber = run(
      send.pipe(
        Effect.onExit((exit) => {
          if (Exit.isSuccess(exit)) {
            request.unattended = false;
            settle(request);
          }
          return Deferred.done(delivery.result, exit);
        })
      )
    );
    return delivery;
  };

  /** Registers the hash of a proposal, unless an Execution's request does. */
  const registerExecuted = (
    owner: WalletScopeOwner,
    { hash, onRegistered, transactionId }: ExecutedProposal
  ) =>
    Effect.suspend(() => {
      const request = requests.get("Yield")?.get(transactionId);
      if (request && !request.follow) return Effect.void;
      return heldHashes.registerLateAnswer(
        { _tag: "Yield", transaction: { id: transactionId } },
        { broadcasted: true, signedTx: hash },
        owner,
        onRegistered
      );
    });

  yield* wallet.states.pipe(
    Stream.map(({ connection }) =>
      connection.status === "connected" &&
      isConnectorWithProposals(connection.connector)
        ? {
            connector: connection.connector,
            owner: walletScopeOwnerKey(connection),
          }
        : null
    ),
    Stream.changesWith(
      (left, right) =>
        left === right ||
        (left !== null &&
          right !== null &&
          left.connector === right.connector &&
          sameWalletScopeOwner(left.owner, right.owner))
    ),
    Stream.switchMap((safe) =>
      safe === null
        ? Stream.empty
        : safe.connector
            .executedProposals(safe.owner)
            .pipe(
              Stream.mapEffect((executed) =>
                registerExecuted(safe.owner, executed)
              )
            )
    ),
    Stream.orDie,
    Stream.runDrain,
    Effect.forkScoped
  );

  // `ask` and `join` find and hold a request in one step, so nothing opens a
  // second one in between. A workflow must `release` what it holds as it ends.
  return {
    /**
     * Asks the wallet with what `prepare` makes, unless it was already asked.
     * The request is held while it is prepared, so nobody else opens one.
     */
    ask: (
      requester: WalletRequester,
      prepare: Effect.Effect<Send, TransactionSignError>
    ): Effect.Effect<JoinedAnswer, RequestFailure> =>
      Effect.suspend(() => resume(requester) ?? open(requester, prepare)),
    /**
     * Joins the transaction's request, open or answered by sending it;
     * `None` when it has none.
     */
    join: (
      requester: WalletRequester
    ): Effect.Effect<Option.Option<JoinedAnswer>, RequestFailure> =>
      Effect.suspend(() => {
        const answer = resume(requester);
        return answer ? Effect.asSome(answer) : Effect.succeedNone;
      }),
    /**
     * Delivers the answer `holder` holds with `send`, or shares the attempt
     * under way. One whose result it was already told is tried again.
     */
    deliver: (
      holder: Holder,
      send: Effect.Effect<Delivered, TransactionSubmissionError>
    ): Effect.Effect<Delivered, TransactionSubmissionError> =>
      Effect.suspend(() => {
        const request = holding.get(holder);
        // The Ledger's hash is held by no request, and is already sent.
        if (!request) return send;
        const delivery =
          request.delivery && !request.delivery.told.has(holder)
            ? request.delivery
            : startDelivery(request, send);
        return Deferred.await(delivery.result).pipe(
          Effect.onExit(() => Effect.sync(() => delivery.told.add(holder)))
        );
      }),
    /**
     * Registers the External Request ID an Execution holds, telling the host
     * if Yield refuses it.
     */
    registerExternalRequest: heldHashes.registerCurrentRequest,
    release,
    /** What became of `owner`'s latest requests to a raw host, as it changes. */
    statusOf: (owner: WalletScopeOwner): Stream.Stream<WalletRequestStatus> =>
      SubscriptionRef.changes(askedRawHost).pipe(
        Stream.map((all) => requestStatusOf(askedOf(all, owner))),
        Stream.changes
      ),
    /** Who opened what `holder` holds, whose payload the wallet was shown. */
    openedBy: (holder: Holder): WalletRequester | undefined =>
      holding.get(holder)?.requester,
    /** The API's record says that what `holder` holds is over. */
    settle: (holder: Holder): Effect.Effect<void> =>
      Effect.sync(() => {
        const request = holding.get(holder);
        if (!request) return;
        request.delivery = null;
        request.unattended = true;
        settle(request);
      }),
    /** What `holder` holds can't be sent: the wallet may be asked again. */
    forget: (holder: Holder): Effect.Effect<void> =>
      Effect.sync(() => {
        const request = holding.get(holder);
        if (request) forget(request);
      }),
  } as const;
});

export type WalletRequests = Effect.Success<
  ReturnType<typeof makeWalletRequests>
>;
