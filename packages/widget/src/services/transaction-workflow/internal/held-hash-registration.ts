import {
  Duration,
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
} from "../../../domain/identity/identifiers";
import {
  BorrowOperations,
  isTransientApiFailure,
  YieldOperations,
} from "../../api/operations";
import { WidgetConfigService } from "../../config/widget-config";
import { ExternalRequests } from "../../external-requests/external-requests";
import { ExternalProvider } from "../../wallet/external-provider";
import type { WalletTransactionResult } from "../../wallet/wallet-transactions";
import {
  getCurrentTransactionWorkflowTransaction,
  type TransactionWorkflowState,
  type TransactionWorkflowTransactionFor,
} from "../transaction-workflow-model";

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
  const [borrowOperations, yieldOperations, externalRequests, config] =
    yield* Effect.all([
      BorrowOperations,
      YieldOperations,
      ExternalRequests,
      WidgetConfigService,
    ]);
  const registrations = yield* FiberMap.make<string>();
  const walletRequests = yield* FiberSet.make();

  /** Tells the host wallet, as configured now, of a request it alone holds. */
  const reportUntracked = (
    request: Parameters<ExternalProvider["reportUntrackedRequest"]>[0]
  ) =>
    config.current.pipe(
      Effect.flatMap(({ externalProviders }) =>
        externalProviders
          ? new ExternalProvider({
              current: externalProviders,
            }).reportUntrackedRequest(request)
          : Effect.void
      )
    );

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

    return retryTransientRegistration(register).pipe(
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
                ? reportUntracked({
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

  /** Registers what a late wallet answer holds: a hash or a request ID. */
  const registerLateAnswer = (
    source: ApiRecordedSource,
    answer: WalletTransactionResult
  ): Effect.Effect<void> => {
    if ("externalId" in answer) {
      return source._tag === "Yield"
        ? registerExternalRequest(source, answer.externalId)
        : Effect.void;
    }
    return answer.broadcasted
      ? registerHash(source, answer.signedTx)
      : Effect.void;
  };

  /** Registers the hash or External Request a closed workflow still held. */
  const registerHeldState = (
    state: TransactionWorkflowState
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
   * registered by its ID. A payload it only signed is dropped.
   *
   * `record` hands the answer to the workflow's state before the workflow can
   * be interrupted again, so a workflow ending right after it still holds the
   * hash for `registerHeldState`.
   */
  const runWalletRequest = <E>(
    source: ApiRecordedSource,
    request: Effect.Effect<WalletTransactionResult, E>,
    record: (result: WalletTransactionResult) => Effect.Effect<void>
  ) =>
    // The hand-off is attached before the workflow can be interrupted, so no
    // request is forked without it.
    Effect.uninterruptibleMask((restore) =>
      FiberSet.run(walletRequests, request).pipe(
        Effect.flatMap((pending) =>
          restore(Fiber.join(pending)).pipe(
            Effect.onInterrupt(() =>
              Fiber.await(pending).pipe(
                Effect.flatMap((exit) =>
                  Exit.isSuccess(exit)
                    ? registerLateAnswer(source, exit.value)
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

  return { registerHeldState, runWalletRequest } as const;
});

export type HeldHashRegistration = Effect.Success<
  typeof makeHeldHashRegistration
>;
