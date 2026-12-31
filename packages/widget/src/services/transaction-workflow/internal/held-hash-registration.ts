import {
  Effect,
  Exit,
  Fiber,
  FiberMap,
  FiberSet,
  Match,
  Schedule,
} from "effect";

import type {
  ExternalRequestId,
  TransactionHash,
  TransactionId,
} from "../../../domain/identity/identifiers";
import {
  type WalletScopeOwner,
  walletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope";
import { compositeKey } from "../../../shared/lib/composite-key";
import {
  BorrowOperations,
  isTransientApiFailure,
  YieldOperations,
} from "../../api/operations";
import { ExternalRequests } from "../../external-requests/external-requests";
import type {
  WalletExternalRequestResult,
  WalletTransactionResult,
} from "../../wallet/wallet-transactions";
import {
  getCurrentTransactionWorkflowTransaction,
  type TransactionWorkflowState,
  type TransactionWorkflowTransactionFor,
} from "../transaction-workflow-model";

const registrationBackoff = Schedule.exponential("1 second");
/** Five attempts in all, 1s, 2s, 4s and 8s apart. */
const limitedRetries = Schedule.upTo(registrationBackoff, { times: 4 });
/** At most a minute apart, for as long as the widget lives. */
const endlessRetries = Schedule.min([
  registrationBackoff,
  Schedule.spaced("1 minute"),
]);

/**
 * What Yield answers once it checked the ID and refused it: another ID or
 * transaction has the mapping, or the transaction takes no request. Any other
 * failure, a lost answer or an expired key included, may follow a success.
 */
const refusedRegistrationStatuses: ReadonlySet<number> = new Set([409, 412]);

/** A transaction whose broadcast hash an API records; Direct ones it does not. */
export type ApiRecordedSource = TransactionWorkflowTransactionFor<
  "Borrow" | "Yield"
>["source"];

/** A failed registration retries only while its failure is transient. */
const retryTransientRegistration = <
  A,
  E extends Parameters<typeof isTransientApiFailure>[0],
>(
  register: Effect.Effect<A, E>,
  retries: Schedule.Schedule<unknown>
) =>
  register.pipe(
    Effect.retry({ schedule: retries, while: isTransientApiFailure })
  );

/**
 * Registers Held Hashes. A wallet that broadcast a transaction returns its
 * hash; until the API acknowledges it, the transaction can land on-chain with
 * no record. Leaving the Transaction Flow must not drop that hash, so
 * registration is owned by the service's Scope — the Application Runtime
 * Generation — rather than the workflow's.
 *
 * This is an engine policy keyed by the hash, not a transport retry: one hash
 * registers once at a time, a bounded number of attempts, and only while the
 * failure is transient. It neither navigates nor presents errors.
 *
 * An External Request the host accepted is held the same way: until Yield
 * acknowledges it, nobody can resume the request, so it is registered with
 * the same ID after the workflow ends. The host may broadcast it at any later
 * time, so its attempts don't run out while the failure is transient. It stays
 * held after any other failure but a refusal, and a workflow that opens its
 * transaction again registers it instead of asking the wallet. The host still
 * holds a request Yield refuses, so the wallet that accepted it is told at the
 * first refusal, whether or not an Execution waits; a failure that leaves open
 * whether Yield registered it is only logged.
 */
export const makeHeldHashRegistration = Effect.gen(function* () {
  const [borrowOperations, yieldOperations, externalRequests] =
    yield* Effect.all([BorrowOperations, YieldOperations, ExternalRequests]);
  const registrations = yield* FiberMap.make<string>();
  const walletRequests = yield* FiberSet.make();
  /** The External Requests hosts accepted and Yield has yet to acknowledge. */
  const accepted = new Map<string, WalletExternalRequestResult>();
  /** The External Requests Yield refused, each told to its wallet once. */
  const refused = new Set<string>();
  const acceptedKey = (
    owner: WalletScopeOwner,
    transactionId: ApiRecordedSource["transaction"]["id"]
  ) => {
    const { address, network } = walletScopeOwnerKey(owner);
    return compositeKey([network, address, transactionId]);
  };

  /** The External Request the owner's wallet already accepted, if any. */
  const acceptedRequest = (
    owner: WalletScopeOwner,
    transactionId: ApiRecordedSource["transaction"]["id"]
  ) => accepted.get(acceptedKey(owner, transactionId)) ?? null;

  const registerHash = (
    source: ApiRecordedSource,
    hash: TransactionHash
  ): Effect.Effect<void> => {
    const register = Match.value(source).pipe(
      Match.tag("Yield", (source) =>
        yieldOperations.submitTransactionHashInBackground({
          payload: { hash },
          transactionId: source.transaction.id,
        })
      ),
      Match.tag("Borrow", (source) =>
        borrowOperations.submitTransactionInBackground({
          command: { transactionHash: hash },
          transactionId: source.transaction.id,
        })
      ),
      Match.exhaustive
    );
    const annotations = {
      event: "held_broadcast_hash_registration",
      hash,
      transactionId: source.transaction.id,
      workflowKind: source._tag,
    };

    return retryTransientRegistration(register, limitedRetries).pipe(
      Effect.matchEffect({
        onFailure: (cause) =>
          Effect.logWarning("Held broadcast hash was not registered").pipe(
            Effect.annotateLogs({ ...annotations, cause })
          ),
        onSuccess: () =>
          Effect.logInfo("Held broadcast hash registered").pipe(
            Effect.annotateLogs(annotations)
          ),
      }),
      FiberMap.run(registrations, hash, { onlyIfMissing: true }),
      // A runtime that already ended has nothing left to own the registration.
      Effect.exit,
      Effect.asVoid
    );
  };

  /**
   * Tells the wallet that accepted the request, once, that Yield refused it.
   * Nothing waits for the host's callback, which may take its time.
   */
  const reportRefused = (key: string, status: number) =>
    Effect.suspend(() => {
      const request = accepted.get(key);
      if (!request) return Effect.void;
      accepted.delete(key);
      const refusal = compositeKey([key, request.externalId]);
      if (refused.has(refusal)) return Effect.void;
      refused.add(refusal);
      return request
        .reportUntracked(status)
        .pipe(FiberSet.run(walletRequests), Effect.asVoid);
    });

  const registerRequest = (
    key: string,
    transactionId: TransactionId,
    externalId: ExternalRequestId,
    retries: Schedule.Schedule<unknown>
  ) =>
    retryTransientRegistration(
      yieldOperations.reportExternalTransaction({
        transactionId,
        externalId,
        status: "PENDING",
      }),
      retries
    ).pipe(
      Effect.tap(() => Effect.sync(() => accepted.delete(key))),
      Effect.tapError((cause) =>
        cause._tag === "ApiRequestError" &&
        cause.failure._tag === "ErrorStatus" &&
        refusedRegistrationStatuses.has(cause.failure.status)
          ? reportRefused(key, cause.failure.status)
          : Effect.void
      )
    );

  /**
   * Registers the request the current Execution holds, which takes over from
   * any attempt left running by an earlier one.
   */
  const registerCurrentRequest = (
    owner: WalletScopeOwner,
    transactionId: TransactionId,
    externalId: ExternalRequestId
  ) => {
    const key = acceptedKey(owner, transactionId);
    return FiberMap.remove(registrations, key).pipe(
      Effect.andThen(
        registerRequest(key, transactionId, externalId, limitedRetries)
      )
    );
  };

  /** Registers an accepted request no Execution is left to register. */
  const registerLeftRequest = (
    owner: WalletScopeOwner,
    transactionId: TransactionId
  ): Effect.Effect<void> => {
    const key = acceptedKey(owner, transactionId);
    const request = accepted.get(key);
    if (!request) return Effect.void;
    const { externalId } = request;
    const annotations = {
      event: "held_external_request_registration",
      externalId,
      transactionId,
    };

    return registerRequest(key, transactionId, externalId, endlessRetries).pipe(
      Effect.matchEffect({
        onFailure: (cause) =>
          Effect.logWarning("Held External Request was not registered").pipe(
            Effect.annotateLogs({ ...annotations, cause })
          ),
        // Reconciliation tracks it from now on, as for any request it finds.
        onSuccess: () =>
          Effect.logInfo("Held External Request registered").pipe(
            Effect.annotateLogs(annotations),
            Effect.andThen(externalRequests.refresh)
          ),
      }),
      FiberMap.run(registrations, key, { onlyIfMissing: true }),
      Effect.exit,
      Effect.asVoid
    );
  };

  /** Registers what a late wallet answer holds: a hash or a request ID. */
  const registerLateAnswer = (
    owner: WalletScopeOwner,
    source: ApiRecordedSource,
    answer: WalletTransactionResult
  ): Effect.Effect<void> => {
    if ("externalId" in answer) {
      return source._tag === "Yield"
        ? registerLeftRequest(owner, source.transaction.id)
        : Effect.void;
    }
    return answer.broadcasted
      ? registerHash(source, answer.signedTx)
      : Effect.void;
  };

  /** Registers the hash or External Request a closed workflow still held. */
  const registerHeldState = (
    owner: WalletScopeOwner,
    state: TransactionWorkflowState
  ): Effect.Effect<void> => {
    const current = getCurrentTransactionWorkflowTransaction(state.context);
    if (!current) return Effect.void;
    const { source, state: held } = current;
    switch (held._tag) {
      case "HostHeld":
        return source._tag === "Yield" && !held.registered
          ? registerLeftRequest(owner, source.transaction.id)
          : Effect.void;
      case "Broadcast":
        // No API records a Direct transaction; its Ledger holds the hash.
        return held.submitted || source._tag === "Direct"
          ? Effect.void
          : registerHash(source, held.hash);
      case "Unsigned":
      case "Signed":
      case "Confirmed":
      case "Skipped":
        return Effect.void;
    }
  };

  /**
   * Runs a wallet request under the Application Runtime Generation and awaits
   * it. A wallet can keep signing after the user leaves the Transaction Flow;
   * if the workflow ends first, a hash the wallet still broadcasts is
   * registered as a Held Hash, and an External Request the host accepts is
   * registered by its ID. A payload it only signed is dropped. A wallet that
   * already accepted the transaction is not asked again.
   *
   * `record` hands the answer to the workflow's state before the workflow can
   * be interrupted again, so a workflow ending right after it still holds the
   * hash for `registerHeldState`.
   */
  const runWalletRequest = <E>(
    owner: WalletScopeOwner,
    source: ApiRecordedSource,
    request: Effect.Effect<WalletTransactionResult, E>,
    record: (result: WalletTransactionResult) => Effect.Effect<void>
  ) => {
    const answer = Effect.suspend(
      (): Effect.Effect<WalletTransactionResult, E> => {
        const key = acceptedKey(owner, source.transaction.id);
        const held = accepted.get(key);
        return held
          ? Effect.succeed(held)
          : Effect.tap(request, (result) =>
              Effect.sync(() => {
                if ("externalId" in result) accepted.set(key, result);
              })
            );
      }
    );
    // The hand-off is attached before the workflow can be interrupted, so no
    // request is forked without it.
    return Effect.uninterruptibleMask((restore) =>
      FiberSet.run(walletRequests, answer).pipe(
        Effect.flatMap((pending) =>
          restore(Fiber.join(pending)).pipe(
            Effect.onInterrupt(() =>
              Fiber.await(pending).pipe(
                Effect.flatMap((exit) =>
                  Exit.isSuccess(exit)
                    ? registerLateAnswer(owner, source, exit.value)
                    : Effect.void
                ),
                FiberSet.run(walletRequests),
                Effect.asVoid
              )
            ),
            Effect.tap(record)
          )
        )
      )
    );
  };

  return {
    acceptedRequest,
    registerCurrentRequest,
    registerHeldState,
    runWalletRequest,
  } as const;
});

export type HeldHashRegistration = Effect.Success<
  typeof makeHeldHashRegistration
>;
