import { Duration, Effect, FiberMap, Match, Schedule } from "effect";

import type {
  ExternalRequestId,
  TransactionHash,
} from "../../../domain/identity/identifiers.ts";
import {
  type WalletScopeOwner,
  walletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  BorrowOperations,
  isTransientApiFailure,
  YieldOperations,
} from "../../api/operations.ts";
import { WidgetDomainEvents } from "../../events/widget-domain-events.ts";
import { ExternalRequests } from "../../external-requests/external-requests.ts";
import { HostEvents } from "../../host-events/host-events.ts";
import {
  getCurrentTransactionWorkflowTransaction,
  type TransactionWorkflowState,
  type TransactionWorkflowTransactionFor,
  type WalletAnswer,
} from "./state.ts";

/** Retries after the first attempt: five attempts in all, 1s, 2s, 4s, 8s apart. */
const registrationRetries = 4;
const registrationBackoff = Duration.seconds(1);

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

type YieldSource = TransactionWorkflowTransactionFor<"Yield">["source"];

/** A failed registration retries only while its failure is transient. */
const retryTransientRegistration = <
  A,
  E extends Parameters<typeof isTransientApiFailure>[0],
>(
  register: Effect.Effect<A, E>
) =>
  register.pipe(
    Effect.retry({
      schedule: Schedule.exponential(registrationBackoff),
      times: registrationRetries,
      while: isTransientApiFailure,
    })
  );

export const registerPendingRequest = (
  operations: YieldOperations["Service"],
  source: YieldSource,
  externalId: ExternalRequestId
) =>
  retryTransientRegistration(
    operations.reportExternalTransaction({
      transactionId: source.transaction.id,
      externalId,
      status: "PENDING",
    })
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
 * An External Request ID the host accepted is held the same way: until Yield
 * acknowledges it, nobody can resume the request, so it is registered with
 * the same ID — never by asking the wallet again — after the workflow ends.
 * The host still holds a request Yield refuses, so the host is told; a failure
 * that leaves open whether Yield registered it is only logged.
 */
export const makeHeldHashRegistration = Effect.gen(function* () {
  const [
    borrowOperations,
    yieldOperations,
    externalRequests,
    hostEvents,
    events,
  ] = yield* Effect.all([
    BorrowOperations,
    YieldOperations,
    ExternalRequests,
    HostEvents,
    WidgetDomainEvents,
  ]);
  const registrations = yield* FiberMap.make<string>();

  const registerHash = (
    source: ApiRecordedSource,
    hash: TransactionHash,
    owner: WalletScopeOwner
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

    return retryTransientRegistration(register).pipe(
      Effect.matchEffect({
        onFailure: (cause) =>
          Effect.logWarning("Held broadcast hash was not registered").pipe(
            Effect.annotateLogs({ ...annotations, cause })
          ),
        onSuccess: () =>
          Effect.logInfo("Held broadcast hash registered").pipe(
            Effect.annotateLogs(annotations),
            // Activity was last refreshed when the workflow ended, before
            // the API knew the transaction was sent.
            Effect.andThen(
              events.publish({
                _tag: "TransactionWorkflowResourcesChanged",
                owner: walletScopeOwnerKey(owner),
                workflowKind: source._tag,
              })
            )
          ),
      }),
      FiberMap.run(registrations, hash, { onlyIfMissing: true }),
      // A runtime that already ended has nothing left to own the registration.
      Effect.exit,
      Effect.asVoid
    );
  };

  /** Registers an External Request ID no Execution is left to register. */
  const registerExternalRequest = (
    source: YieldSource,
    externalId: ExternalRequestId
  ): Effect.Effect<void> => {
    const annotations = {
      event: "held_external_request_registration",
      externalId,
      transactionId: source.transaction.id,
    };

    return registerPendingRequest(yieldOperations, source, externalId).pipe(
      Effect.matchEffect({
        onFailure: (cause) =>
          Effect.logWarning("Held External Request was not registered").pipe(
            Effect.annotateLogs({ ...annotations, cause }),
            Effect.andThen(
              cause._tag === "ApiRequestError" &&
                cause.failure._tag === "ErrorStatus" &&
                refusedRegistrationStatuses.has(cause.failure.status)
                ? hostEvents.dispatch("yield-external-request-untracked", {
                    externalId,
                    transactionId: source.transaction.id,
                    status: cause.failure.status,
                  })
                : Effect.void
            )
          ),
        // Reconciliation tracks it from now on, as for any request it finds.
        onSuccess: () =>
          Effect.logInfo("Held External Request registered").pipe(
            Effect.annotateLogs(annotations),
            Effect.andThen(externalRequests.refresh)
          ),
      }),
      FiberMap.run(registrations, `external:${externalId}`, {
        onlyIfMissing: true,
      }),
      Effect.exit,
      Effect.asVoid
    );
  };

  /**
   * Registers what a wallet answered once no workflow was left to use it: a
   * hash or a request ID. A payload it only signed is dropped.
   */
  const registerLateAnswer = (
    source: ApiRecordedSource,
    answer: WalletAnswer,
    owner: WalletScopeOwner
  ): Effect.Effect<void> => {
    if ("externalId" in answer) {
      return source._tag === "Yield"
        ? registerExternalRequest(source, answer.externalId)
        : Effect.void;
    }
    return answer.broadcasted
      ? registerHash(source, answer.signedTx, owner)
      : Effect.void;
  };

  /** Registers the hash or External Request a closed workflow still held. */
  const registerHeldState = (
    state: TransactionWorkflowState,
    owner: WalletScopeOwner
  ): Effect.Effect<void> => {
    const current = getCurrentTransactionWorkflowTransaction(state.context);
    if (!current) return Effect.void;
    const { source, state: held } = current;
    switch (held._tag) {
      case "HostHeld":
        return source._tag === "Yield" && !held.registered
          ? registerExternalRequest(source, held.id)
          : Effect.void;
      case "Broadcast":
        // No API records a Direct transaction; its Ledger holds the hash.
        return held.submitted || source._tag === "Direct"
          ? Effect.void
          : registerHash(source, held.hash, owner);
      case "Unsigned":
      case "Signed":
      case "Confirmed":
      case "Skipped":
        return Effect.void;
    }
  };

  return { registerHeldState, registerLateAnswer } as const;
});

export type HeldHashRegistration = Effect.Success<
  typeof makeHeldHashRegistration
>;
