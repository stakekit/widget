import { Effect, FiberMap, Match, Schedule } from "effect";

import type { Transaction as BorrowTransaction } from "../../../domain/borrow/transaction.ts";
import type { ActionTransaction } from "../../../domain/earn/action-models.ts";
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
import type { WalletAnswer } from "./state.ts";

const registrationBackoff = Schedule.exponential("1 second");
/** Five attempts in all, 1s, 2s, 4s and 8s apart. */
const limitedRetries = Schedule.upTo(registrationBackoff, { times: 4 });
/** At most a minute apart, for as long as the Widget Instance lives. */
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
export type ApiRecordedSource =
  | {
      readonly _tag: "Yield";
      readonly transaction: Pick<ActionTransaction, "id">;
    }
  | {
      readonly _tag: "Borrow";
      readonly transaction: Pick<BorrowTransaction, "id">;
    };

type YieldSource = Extract<ApiRecordedSource, { readonly _tag: "Yield" }>;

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

const requestKey = (source: YieldSource, externalId: ExternalRequestId) =>
  `external:${source.transaction.id}:${externalId}`;

/**
 * Registers Held Hashes. A wallet that broadcast a transaction returns its
 * hash; until the API acknowledges it, the transaction can land on-chain with
 * no record. Leaving the Transaction Flow must not drop that hash, so
 * registration is owned by the service's Scope — the Widget Instance's —
 * rather than the workflow's.
 *
 * This is an engine policy keyed by the hash, not a transport retry: one hash
 * registers once at a time, a bounded number of attempts, and only while the
 * failure is transient. It neither navigates nor presents errors.
 *
 * An External Request ID the host accepted is held the same way: until Yield
 * acknowledges it, nobody can resume the request, so it is registered with
 * the same ID — never by asking the wallet again — after the workflow ends.
 * The host may broadcast it at any later time, so its attempts don't run out
 * while the failure is transient. The host still holds a request Yield
 * refuses, so the host is told at the first refusal, whether or not an
 * Execution waits; a failure that leaves open whether Yield registered it is
 * only logged.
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
  /** The External Requests Yield refused, each told to the host once. */
  const refused = new Set<string>();

  const registerHash = (
    source: ApiRecordedSource,
    hash: TransactionHash,
    owner: WalletScopeOwner,
    onRegistered: Effect.Effect<void>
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
            Effect.annotateLogs(annotations),
            Effect.andThen(onRegistered),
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

  const registerPendingRequest = (
    source: YieldSource,
    externalId: ExternalRequestId,
    retries: Schedule.Schedule<unknown>
  ) =>
    retryTransientRegistration(
      yieldOperations.reportExternalTransaction({
        transactionId: source.transaction.id,
        externalId,
        status: "PENDING",
      }),
      retries
    ).pipe(
      Effect.tapError((cause) => {
        const key = requestKey(source, externalId);
        if (
          cause._tag !== "ApiRequestError" ||
          cause.failure._tag !== "ErrorStatus" ||
          !refusedRegistrationStatuses.has(cause.failure.status) ||
          refused.has(key)
        ) {
          return Effect.void;
        }
        refused.add(key);
        return hostEvents.dispatch("yield-external-request-untracked", {
          externalId,
          transactionId: source.transaction.id,
          status: cause.failure.status,
        });
      })
    );

  /** Registers the ID an Execution holds, which offers Retry once it fails. */
  const registerCurrentRequest = (
    source: YieldSource,
    externalId: ExternalRequestId
  ) => registerPendingRequest(source, externalId, limitedRetries);

  /** Registers an External Request ID no Execution is left to register. */
  const registerExternalRequest = (
    source: YieldSource,
    externalId: ExternalRequestId,
    onRegistered: Effect.Effect<void>
  ): Effect.Effect<void> => {
    const key = requestKey(source, externalId);
    if (refused.has(key)) return Effect.void;
    const annotations = {
      event: "held_external_request_registration",
      externalId,
      transactionId: source.transaction.id,
    };

    return registerPendingRequest(source, externalId, endlessRetries).pipe(
      Effect.matchEffect({
        onFailure: (cause) =>
          Effect.logWarning("Held External Request was not registered").pipe(
            Effect.annotateLogs({ ...annotations, cause })
          ),
        // Reconciliation tracks it from now on, as for any request it finds.
        onSuccess: () =>
          Effect.logInfo("Held External Request registered").pipe(
            Effect.annotateLogs(annotations),
            Effect.andThen(onRegistered),
            Effect.andThen(externalRequests.refresh)
          ),
      }),
      FiberMap.run(registrations, key, { onlyIfMissing: true }),
      Effect.exit,
      Effect.asVoid
    );
  };

  /**
   * Registers the hash or request ID a wallet answered, once no workflow is
   * left to use it, and runs `onRegistered` when its API acknowledged it.
   */
  const registerLateAnswer = (
    source: ApiRecordedSource,
    answer: WalletAnswer,
    owner: WalletScopeOwner,
    onRegistered: Effect.Effect<void>
  ): Effect.Effect<void> => {
    if ("externalId" in answer) {
      return source._tag === "Yield"
        ? registerExternalRequest(source, answer.externalId, onRegistered)
        : Effect.void;
    }
    return answer.broadcasted
      ? registerHash(source, answer.signedTx, owner, onRegistered)
      : Effect.void;
  };

  return { registerCurrentRequest, registerLateAnswer } as const;
});

export type HeldHashRegistration = Effect.Success<
  typeof makeHeldHashRegistration
>;
