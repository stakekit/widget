/**
 * External Requests at the Transaction Workflow seam: a host wallet accepts
 * an API-recorded Yield transaction before it broadcasts it. The workflow
 * registers the request's ID with Yield, retries only that registration,
 * awaits the host through the shared reconciliation, and reads the action
 * again before it asks the wallet for a next step.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import {
  DateTime,
  Deferred,
  Effect,
  Exit,
  Layer,
  Option,
  Schema,
  Scope,
  Stream,
} from "effect";
import {
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { TestClock } from "effect/testing";

import type {
  ActionTransaction,
  ActionTransactionReceipt,
  YieldAction,
} from "../../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../../src/domain/earn/external-request.ts";
import {
  SignedTransactionPayload,
  TransactionHash,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import type { YieldOperations } from "../../../src/services/api/operations.ts";
import {
  ApiRequestError,
  type YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import {
  type ExternalProgress,
  ExternalRequests,
} from "../../../src/services/external-requests/external-requests.ts";
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import type { TransactionWorkflowState } from "../../../src/services/transaction-workflow/internal/state.ts";
import {
  makeYieldTransactionWorkflowInput,
  YieldTransactionWorkflowInput,
} from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import {
  type TransactionWorkflowHandle,
  TransactionWorkflowService,
} from "../../../src/services/transaction-workflow/transaction-workflow-service.ts";
import type {
  WalletTransactionResult,
  YieldActionMeta,
} from "../../../src/services/wallet/wallet-transactions.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";
import { makeConnectedWalletState } from "../../fixtures/wallet-state.ts";
import type { TestWalletBehaviorOptions } from "../../support/services/wallet-service.ts";
import { makeTransactionWorkflowTestKit } from "../../support/transaction-workflow-test-kit.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const yieldId = Schema.decodeSync(YieldId)("yield-1");
const walletScope = new WalletScopeKey({ address, network: "ethereum" });
const actionId = "yield-action-1";
const externalId = "host-request-1";
const pending = ExternalRequest.cases.Pending.make({ id: externalId });
const broadcast = ExternalRequest.cases.Broadcast.make({ id: externalId });
const signedPayload = SignedTransactionPayload.make("0xsigned-payload");
const transactionHash = TransactionHash.make(
  "0x1111111111111111111111111111111111111111111111111111111111111111"
);
const actionMeta = {
  actionId,
  actionType: "stake",
  address,
  amount: "1",
  inputToken: undefined,
  providersDetails: [],
  yieldId,
} as unknown as YieldActionMeta;

const transaction = (
  id: string,
  stepIndex: number,
  overrides: Partial<ActionTransaction> = {}
) =>
  yieldApiTransactionFixture({
    id,
    network: "ethereum",
    status: "CREATED",
    stepIndex,
    unsignedTransaction: "unsigned-payload",
    ...overrides,
  });

const input = (transactions: ReadonlyArray<ActionTransaction>) =>
  new YieldTransactionWorkflowInput({
    actionMeta,
    transactions,
    walletScope,
    yieldId,
  });

/** The action as Yield returns it when read again before its next step. */
const readAction = (
  transactions: ReadonlyArray<ActionTransaction>,
  overrides: { readonly address?: string } = {}
): YieldAction =>
  yieldApiActionFixture({
    address,
    id: actionId,
    status: "WAITING_FOR_NEXT",
    transactions,
    ...overrides,
  });

const receipt = (fields: Partial<ActionTransactionReceipt>) =>
  ({
    error: null,
    explorerUrl: null,
    external: null,
    hash: null,
    status: "WAITING_FOR_SIGNATURE",
    ...fields,
  }) as ActionTransactionReceipt;

const registeredReceipt = receipt({ external: pending });

const registrationRequest = HttpClientRequest.put(
  "https://api.test/v1/transactions/tx-1/external"
);
const registrationRefusal = (status: number) =>
  new ApiRequestError({
    cause: new HttpClientError.HttpClientError({
      reason: new HttpClientError.StatusCodeError({
        request: registrationRequest,
        response: HttpClientResponse.fromWeb(
          registrationRequest,
          new Response(null, { status })
        ),
      }),
    }),
    failure: { _tag: "ErrorStatus", body: null, status },
    operation: "yield-transaction-external",
  } as never);
const rejectedRegistration = registrationRefusal(400);
const unreachable = (operation: string) =>
  new ApiRequestError({
    cause: new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({
        request: registrationRequest,
      }),
    }),
    failure: { _tag: "Unreachable" },
    operation,
  } as never);

/** Answers `awaitOutcome` once the test settles the request. */
const makeExternalRequests = Effect.fn("test.makeExternalRequests")(
  function* () {
    const outcome = yield* Deferred.make<ActionTransactionReceipt>();
    const awaited = yield* Deferred.make<{
      readonly externalId: string;
      readonly onProgress: (progress: ExternalProgress) => Effect.Effect<void>;
      readonly txId: string;
    }>();
    const refreshed = yield* Deferred.make<void>();
    const service = ExternalRequests.of({
      awaitOutcome: (txId, id, onProgress) =>
        Deferred.succeed(awaited, { externalId: id, onProgress, txId }).pipe(
          Effect.andThen(Deferred.await(outcome))
        ),
      refresh: Deferred.succeed(refreshed, undefined).pipe(Effect.asVoid),
      snapshots: () => Stream.die("the workflow reads no snapshots"),
    });
    return { awaited, outcome, refreshed, service } as const;
  }
);

/** Every wallet answer in order; the last one repeats. */
const scriptedWallet = (answers: ReadonlyArray<WalletTransactionResult>) => {
  const signTransaction = vi.fn((_request: unknown) =>
    Effect.succeed(
      answers[
        Math.min(signTransaction.mock.calls.length, answers.length) - 1
      ] as WalletTransactionResult
    )
  );
  return signTransaction;
};

const startWorkflow = Effect.fn("test.startWorkflow")(function* ({
  externalRequests,
  key,
  signTransaction,
  yieldOperations = {},
  yieldResources,
}: {
  readonly externalRequests: ExternalRequests["Service"];
  readonly key: YieldTransactionWorkflowInput;
  readonly signTransaction?: TestWalletBehaviorOptions["signTransaction"];
  readonly yieldOperations?: Partial<YieldOperations["Service"]>;
  readonly yieldResources?: Partial<YieldResourceSource["Service"]>;
}) {
  const kit = yield* makeTransactionWorkflowTestKit({
    externalRequests,
    initialWalletState: makeConnectedWalletState(walletScope),
    wallet: signTransaction ? { signTransaction } : {},
    yieldOperations: {
      getTransactionStatus: () =>
        Effect.succeed(receipt({ status: "CONFIRMED" })),
      ...yieldOperations,
    },
    ...(yieldResources ? { yieldResources } : {}),
  });
  // The service lives in the test's Scope, as in the Widget Instance's; the
  // workflow in its own Execution Scope within it.
  const services = yield* Layer.build(kit.layer);
  const workflowScope = yield* Scope.fork(yield* Scope.Scope);
  const machine = yield* TransactionWorkflowService.use(({ make }) =>
    make(key)
  ).pipe(
    Effect.provide(services),
    Effect.provideService(Scope.Scope, workflowScope)
  );
  return {
    hostEvents: kit.hostEvents,
    leave: Scope.close(workflowScope, Exit.void),
    machine,
    tracked: Effect.map(kit.tracking.trackedEvents, (events) =>
      events.map(({ event }) => event)
    ),
  } as const;
});

const reach = (
  machine: TransactionWorkflowHandle,
  predicate: (state: TransactionWorkflowState) => boolean
) =>
  machine.states.pipe(
    Stream.filter(predicate),
    Stream.runHead,
    Effect.map(Option.getOrThrow)
  );

const tagged =
  (tag: TransactionWorkflowState["_tag"]) =>
  (state: TransactionWorkflowState) =>
    state._tag === tag;

describe("External Request execution", () => {
  it.effect(
    "registers an accepted request once, shows its approvals, then confirms its broadcast and signs the still-valid next step",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([
          { externalId },
          { broadcasted: false, signedTx: signedPayload },
        ]);
        const report = vi.fn(() => Effect.succeed(registeredReceipt));
        const submitSigned = vi.fn(() =>
          Effect.succeed(receipt({ status: "BROADCASTED" }))
        );
        const getActivityAction = vi.fn(() =>
          Effect.succeed(
            Option.some(
              readAction([
                transaction("tx-1", 0, {
                  external: broadcast,
                  hash: transactionHash,
                  status: "CONFIRMED",
                }),
                transaction("tx-2", 1),
              ])
            )
          )
        );
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0), transaction("tx-2", 1)]),
          signTransaction,
          yieldOperations: {
            reportExternalTransaction: report,
            submitSignedTransaction: submitSigned,
          },
          yieldResources: { getActivityAction },
        });

        const awaiting = projectTransactionExecution(
          yield* reach(machine, tagged("AwaitingExternal"))
        );
        expect(signTransaction).toHaveBeenCalledWith(
          expect.objectContaining({ externalRequest: true })
        );
        expect(report).toHaveBeenCalledExactlyOnceWith({
          externalId,
          status: "PENDING",
          transactionId: "tx-1",
        });
        // Yield holds the request: leaving now loses nothing.
        expect(awaiting.leaveGuarded).toBe(false);
        expect(awaiting.sent).toBe(true);
        expect(awaiting.current).toEqual({
          id: "tx-1",
          inFlight: false,
          acceptsExternalRequest: true,
        });
        expect(awaiting.transactions[0]?.external).toEqual({
          progress: null,
          registered: true,
        });

        const { onProgress, txId } = yield* Deferred.await(requests.awaited);
        expect(txId).toBe("tx-1");
        const approvals = { received: 1, required: 2 };
        yield* onProgress({ approved: false, approvals });
        const progressed = projectTransactionExecution(
          yield* reach(
            machine,
            (state) =>
              state._tag === "AwaitingExternal" &&
              projectTransactionExecution(state).transactions[0]?.external
                ?.progress !== null
          )
        );
        expect(progressed.transactions[0]?.external?.progress).toEqual({
          approved: false,
          approvals,
        });

        yield* Deferred.succeed(
          requests.outcome,
          receipt({
            explorerUrl: "https://explorer.test/tx-1",
            external: broadcast,
            hash: transactionHash,
            status: "BROADCASTED",
          })
        );
        const completed = projectTransactionExecution(
          yield* reach(machine, tagged("Completed"))
        );

        expect(completed.transactions.map(({ hash }) => hash)).toEqual([
          transactionHash,
          null,
        ]);
        expect(completed.transactions[0]?.explorerUrl).toBe(
          "https://explorer.test/tx-1"
        );
        // The host sent the first step; the wallet signed only the second.
        expect(signTransaction).toHaveBeenCalledTimes(2);
        expect(getActivityAction).toHaveBeenCalledExactlyOnceWith(actionId);
        expect(submitSigned).toHaveBeenCalledExactlyOnceWith({
          payload: { signedTransaction: signedPayload },
          transactionId: "tx-2",
        });
      })
  );

  it.effect.each([false, true])(
    "retries a failed registration with the same ID, never the wallet (after immediate step: %s)",
    (afterImmediate) =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([{ externalId }]);
        const report = vi
          .fn<YieldOperations["Service"]["reportExternalTransaction"]>()
          .mockReturnValueOnce(Effect.fail(rejectedRegistration))
          .mockReturnValue(Effect.succeed(registeredReceipt));
        const transactions = afterImmediate
          ? [
              transaction("approval", 0, { status: "CONFIRMED" }),
              transaction("tx-1", 1),
            ]
          : [transaction("tx-1", 0)];
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input(transactions),
          signTransaction,
          yieldOperations: { reportExternalTransaction: report },
          yieldResources: {
            getActivityAction: () =>
              Effect.succeed(Option.some(readAction(transactions))),
          },
        });

        const failed = projectTransactionExecution(
          yield* reach(machine, tagged("SubmissionFailed"))
        );
        expect(failed.failure).toEqual({ _tag: "NotRegistered" });
        expect(failed.retryable).toBe(true);
        // Only Yield's record lets anyone resume the request.
        expect(failed.leaveGuarded).toBe(true);
        expect(failed.sent).toBe(true);
        expect(failed.transactions.at(-1)?.external?.registered).toBe(false);

        yield* machine.dispatch({ _tag: "Retry" });
        yield* reach(machine, tagged("AwaitingExternal"));

        expect(signTransaction).toHaveBeenCalledOnce();
        expect(report).toHaveBeenCalledTimes(2);
        expect(report).toHaveBeenNthCalledWith(2, {
          externalId,
          status: "PENDING",
          transactionId: "tx-1",
        });
      })
  );

  it.effect.each(["REJECTED", "CANCELLED", "EXPIRED", "FAILED"] as const)(
    "ends the action without a retry when the host reports %s",
    (outcome) =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([{ externalId }]);
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0)]),
          signTransaction,
          yieldOperations: {
            reportExternalTransaction: () => Effect.succeed(registeredReceipt),
          },
        });

        yield* Deferred.succeed(
          requests.outcome,
          receipt({
            external: ExternalRequest.cases.Ended.make({
              id: externalId,
              outcome,
            }),
            status: "FAILED",
          })
        );
        const ended = projectTransactionExecution(
          yield* reach(machine, tagged("ExternalEnded"))
        );

        expect(ended.failure).toEqual({
          _tag: "ExternalRequestEnded",
          outcome,
        });
        expect(ended.retryable).toBe(false);
        expect(ended.leaveGuarded).toBe(false);
        expect(ended.transactions[0]?.external).toBeNull();
        expect(signTransaction).toHaveBeenCalledOnce();
      })
  );

  it.effect.each([
    ["broadcast it", receipt({ external: broadcast, hash: transactionHash })],
    [
      "rejected it",
      receipt({
        external: ExternalRequest.cases.Ended.make({
          id: externalId,
          outcome: "REJECTED",
        }),
        status: "FAILED",
      }),
    ],
  ] as const)(
    "tracks a request as signed and submitted only once the host %s",
    ([, outcome]) =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const { machine, tracked } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0)]),
          signTransaction: scriptedWallet([{ externalId }]),
          yieldOperations: {
            reportExternalTransaction: () => Effect.succeed(registeredReceipt),
          },
        });
        yield* reach(machine, tagged("AwaitingExternal"));
        expect(yield* tracked).toEqual([]);

        yield* Deferred.succeed(requests.outcome, outcome);
        yield* reach(
          machine,
          tagged(outcome.hash === null ? "ExternalEnded" : "Completed")
        );
        expect(yield* tracked).toEqual(
          outcome.hash === null
            ? []
            : ["Transaction signed", "Transaction submitted"]
        );
      })
  );

  it.effect(
    "awaits a request Yield already holds instead of asking the wallet",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([
          { broadcasted: false, signedTx: signedPayload },
        ]);
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0, { external: pending })]),
          signTransaction,
        });

        const awaiting = yield* reach(machine, tagged("AwaitingExternal"));
        expect((yield* Deferred.await(requests.awaited)).externalId).toBe(
          externalId
        );
        expect(projectTransactionExecution(awaiting).leaveGuarded).toBe(false);
        expect(signTransaction).not.toHaveBeenCalled();
      })
  );

  it.effect(
    "after an immediate broadcast, awaits the next request registered on another device",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([
          { broadcasted: true, signedTx: transactionHash },
        ]);
        const approval = transaction("approval", 0);
        const deposit = transaction("deposit", 1);
        const confirmed = {
          ...approval,
          status: "CONFIRMED",
          hash: transactionHash,
        } as const;
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([approval, deposit]),
          signTransaction,
          yieldOperations: {
            submitTransactionHash: () =>
              Effect.succeed({ ...confirmed, status: "BROADCASTED" as const }),
            getTransactionStatus: () => Effect.succeed(confirmed),
          },
          yieldResources: {
            getActivityAction: () =>
              Effect.succeed(
                Option.some(
                  readAction([confirmed, { ...deposit, external: pending }])
                )
              ),
          },
        });

        expect(yield* Deferred.await(requests.awaited)).toMatchObject({
          txId: deposit.id,
          externalId,
        });
        const waiting = projectTransactionExecution(
          yield* reach(machine, tagged("AwaitingExternal"))
        );
        expect(waiting.transactions[0]?.done).toBe(true);
        expect(signTransaction).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            txMeta: expect.objectContaining({ txId: approval.id }),
          })
        );
      })
  );

  it.effect("starts ended when Yield holds the host's rejection", () =>
    Effect.gen(function* () {
      const requests = yield* makeExternalRequests();
      const signTransaction = scriptedWallet([
        { broadcasted: false, signedTx: signedPayload },
      ]);
      const { machine } = yield* startWorkflow({
        externalRequests: requests.service,
        key: input([
          transaction("tx-1", 0, {
            external: ExternalRequest.cases.Ended.make({
              id: externalId,
              outcome: "REJECTED",
            }),
          }),
        ]),
        signTransaction,
      });

      const ended = projectTransactionExecution(
        yield* reach(machine, tagged("ExternalEnded"))
      );
      expect(ended.failure).toEqual({
        _tag: "ExternalRequestEnded",
        outcome: "REJECTED",
      });
      expect(signTransaction).not.toHaveBeenCalled();
    })
  );
});

describe("a submission another session's External Request overtook", () => {
  it.effect(
    "awaits the request on Retry instead of submitting its payload again",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const submitSigned = vi.fn(() =>
          Effect.fail(
            new ApiRequestError({
              cause: new Error("externally executed"),
              failure: { _tag: "ErrorStatus", body: null, status: 412 },
              operation: "submit-signed-transaction",
            })
          )
        );
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0)]),
          signTransaction: scriptedWallet([
            { broadcasted: false, signedTx: signedPayload },
          ]),
          yieldOperations: {
            getTransactionStatus: () =>
              Effect.succeed(receipt({ external: pending, status: "CREATED" })),
            submitSignedTransaction: submitSigned,
          },
        });
        yield* reach(machine, tagged("SubmissionFailed"));
        yield* machine.dispatch({ _tag: "Retry" });
        yield* reach(machine, tagged("AwaitingExternal"));

        expect(yield* Deferred.await(requests.awaited)).toMatchObject({
          externalId,
          txId: "tx-1",
        });
        expect(submitSigned).toHaveBeenCalledOnce();
      })
  );
});

describe("External Request registration after leaving", () => {
  it.effect(
    "registers a request the wallet accepts after the user left, then refreshes reconciliation",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const requested = yield* Deferred.make<void>();
        const answer = yield* Deferred.make<WalletTransactionResult>();
        const registered = yield* Deferred.make<void>();
        const report = vi.fn(() =>
          Deferred.succeed(registered, undefined).pipe(
            Effect.as(registeredReceipt)
          )
        );
        const { leave } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0)]),
          signTransaction: () =>
            Deferred.succeed(requested, undefined).pipe(
              Effect.andThen(Deferred.await(answer))
            ),
          yieldOperations: { reportExternalTransaction: report },
        });

        yield* Deferred.await(requested);
        yield* leave;
        yield* Deferred.succeed(answer, { externalId });
        yield* Deferred.await(registered);
        yield* Deferred.await(requests.refreshed);

        expect(report).toHaveBeenCalledExactlyOnceWith({
          externalId,
          status: "PENDING",
          transactionId: "tx-1",
        });
      })
  );

  it.effect(
    "registers the request a workflow left before Yield acknowledged it",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([{ externalId }]);
        const registered = yield* Deferred.make<void>();
        const report = vi
          .fn<YieldOperations["Service"]["reportExternalTransaction"]>()
          .mockReturnValueOnce(Effect.fail(rejectedRegistration))
          .mockReturnValue(
            Deferred.succeed(registered, undefined).pipe(
              Effect.as(registeredReceipt)
            )
          );
        const { leave, machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0)]),
          signTransaction,
          yieldOperations: { reportExternalTransaction: report },
        });

        yield* reach(machine, tagged("SubmissionFailed"));
        yield* leave;
        yield* Deferred.await(registered);
        yield* Deferred.await(requests.refreshed);

        expect(report).toHaveBeenCalledTimes(2);
        expect(signTransaction).toHaveBeenCalledOnce();
      })
  );

  it.effect(
    "keeps registering a request left while offline, a minute apart, until Yield is reached",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([{ externalId }]);
        let online = false;
        let attempts = 0;
        const report = vi.fn((_command: unknown) =>
          Effect.suspend(() => {
            attempts += 1;
            return online
              ? Effect.succeed(registeredReceipt)
              : Effect.fail(unreachable("yield-transaction-external"));
          })
        );
        const { leave, machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0)]),
          signTransaction,
          yieldOperations: { reportExternalTransaction: report },
        });

        yield* reach(machine, tagged("Submitting"));
        yield* leave;
        yield* TestClock.adjust("1 hour");
        const anHourIn = attempts;
        yield* TestClock.adjust("10 minutes");
        expect(attempts).toBe(anHourIn + 10);

        online = true;
        yield* TestClock.adjust("1 minute");
        yield* Deferred.await(requests.refreshed);
        yield* TestClock.adjust("1 hour");
        expect(attempts).toBe(anHourIn + 11);
        expect(report).toHaveBeenLastCalledWith({
          externalId,
          status: "PENDING",
          transactionId: "tx-1",
        });
        expect(signTransaction).toHaveBeenCalledOnce();
      })
  );
});

describe("External Request Yield refuses to register", () => {
  const untracked = (status: number) => ({
    type: "yield-external-request-untracked",
    detail: { externalId, status, transactionId: "tx-1" },
  });
  const unreadable = new ApiRequestError({
    cause: new Error("unreadable"),
    failure: { _tag: "UnreadableResponse", status: 200 },
    operation: "yield-transaction-external",
  } as never);
  it.effect.each([
    ["an unreadable answer", unreadable],
    ["an expired key", registrationRefusal(401)],
  ] as const)("tells the host nothing after %s", ([, failure]) =>
    Effect.gen(function* () {
      const requests = yield* makeExternalRequests();
      const { hostEvents, leave, machine } = yield* startWorkflow({
        externalRequests: requests.service,
        key: input([transaction("tx-1", 0)]),
        signTransaction: scriptedWallet([{ externalId }]),
        yieldOperations: {
          reportExternalTransaction: () => Effect.fail(failure),
        },
      });

      yield* reach(machine, tagged("SubmissionFailed"));
      yield* leave;
      yield* TestClock.adjust("1 minute");

      expect(hostEvents()).toEqual([]);
    })
  );

  it.effect.each([409, 412])(
    "tells the host at the first refusal, and not again on Retry or after leaving (%d)",
    (status) =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([{ externalId }]);
        const report = vi.fn(() => Effect.fail(registrationRefusal(status)));
        const { hostEvents, leave, machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([transaction("tx-1", 0)]),
          signTransaction,
          yieldOperations: { reportExternalTransaction: report },
        });

        yield* reach(machine, tagged("SubmissionFailed"));
        expect(hostEvents()).toEqual([untracked(status)]);

        yield* machine.dispatch({ _tag: "Retry" });
        yield* reach(
          machine,
          (state) =>
            state._tag === "SubmissionFailed" && report.mock.calls.length === 2
        );
        yield* leave;
        yield* TestClock.adjust("1 minute");

        expect(hostEvents()).toEqual([untracked(status)]);
        expect(report).toHaveBeenCalledTimes(2);
        expect(signTransaction).toHaveBeenCalledOnce();
      })
  );

  it.effect("tells the host of a refusal first seen after the user left", () =>
    Effect.gen(function* () {
      const requests = yield* makeExternalRequests();
      const requested = yield* Deferred.make<void>();
      const answer = yield* Deferred.make<WalletTransactionResult>();
      const refused = yield* Deferred.make<void>();
      const { hostEvents, leave } = yield* startWorkflow({
        externalRequests: requests.service,
        key: input([transaction("tx-1", 0)]),
        signTransaction: () =>
          Deferred.succeed(requested, undefined).pipe(
            Effect.andThen(Deferred.await(answer))
          ),
        yieldOperations: {
          reportExternalTransaction: () =>
            Deferred.succeed(refused, undefined).pipe(
              Effect.andThen(Effect.fail(registrationRefusal(409)))
            ),
        },
      });

      yield* Deferred.await(requested);
      yield* leave;
      yield* Deferred.succeed(answer, { externalId });
      yield* Deferred.await(refused);
      yield* TestClock.adjust("1 minute");

      expect(hostEvents()).toEqual([untracked(409)]);
    })
  );
});

describe("next step after an External Request", () => {
  it.effect(
    "reads the action before a message that follows a request this workflow sent",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const getActivityAction = vi.fn(() => Effect.succeed(Option.none()));
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([
            transaction("tx-1", 0),
            transaction("message", 1, { isMessage: true }),
          ]),
          signTransaction: scriptedWallet([{ externalId }]),
          yieldOperations: {
            reportExternalTransaction: () => Effect.succeed(registeredReceipt),
          },
          yieldResources: { getActivityAction },
        });
        yield* Deferred.succeed(
          requests.outcome,
          receipt({ hash: transactionHash, status: "BROADCASTED" })
        );

        const failed = projectTransactionExecution(
          yield* reach(machine, tagged("SignFailed"))
        );
        expect(getActivityAction).toHaveBeenCalledExactlyOnceWith(actionId);
        expect(failed.failure).toEqual({ _tag: "NextStepInvalid" });
      })
  );

  const confirmedExternally = transaction("tx-1", 0, {
    external: broadcast,
    hash: transactionHash,
    status: "CONFIRMED",
  });
  const key = input([confirmedExternally, transaction("tx-2", 1)]);
  const readFailure = unreachable("yield-activity-action");

  it.effect(
    "reads the action again when it could not be read, and signs only once it can",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([
          { broadcasted: false, signedTx: signedPayload },
        ]);
        const getActivityAction = vi
          .fn<YieldResourceSource["Service"]["getActivityAction"]>()
          .mockReturnValueOnce(Effect.fail(readFailure))
          .mockReturnValue(
            Effect.succeed(
              Option.some(
                readAction([confirmedExternally, transaction("tx-2", 1)])
              )
            )
          );
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key,
          signTransaction,
          yieldOperations: {
            submitSignedTransaction: () =>
              Effect.succeed(receipt({ status: "BROADCASTED" })),
          },
          yieldResources: { getActivityAction },
        });

        const failed = projectTransactionExecution(
          yield* reach(machine, tagged("SignFailed"))
        );
        expect(failed.failure).toEqual({ _tag: "NextStepUnavailable" });
        expect(failed.retryable).toBe(true);
        expect(signTransaction).not.toHaveBeenCalled();

        yield* machine.dispatch({ _tag: "Retry" });
        yield* reach(machine, tagged("Completed"));
        expect(getActivityAction).toHaveBeenCalledTimes(2);
        expect(signTransaction).toHaveBeenCalledOnce();
      })
  );

  it.effect.each([
    {
      name: "its payload is gone",
      action: readAction([
        confirmedExternally,
        transaction("tx-2", 1, { unsignedTransaction: null }),
      ]),
    },
    {
      name: "its payload changed",
      action: readAction([
        confirmedExternally,
        transaction("tx-2", 1, { unsignedTransaction: "rebuilt-payload" }),
      ]),
    },
    {
      name: "the action ended",
      action: yieldApiActionFixture({
        address,
        id: actionId,
        status: "CANCELED",
        transactions: [confirmedExternally, transaction("tx-2", 1)],
      }),
    },
    {
      name: "it belongs to another wallet",
      action: readAction([confirmedExternally, transaction("tx-2", 1)], {
        address: "0x0000000000000000000000000000000000000009",
      }),
    },
    {
      name: "another step is next",
      action: readAction([
        confirmedExternally,
        transaction("tx-2", 1, { status: "SKIPPED" }),
        transaction("tx-3", 2),
      ]),
    },
  ])("asks for a fresh Review, never the wallet, when $name", ({ action }) =>
    Effect.gen(function* () {
      const requests = yield* makeExternalRequests();
      const signTransaction = scriptedWallet([
        { broadcasted: false, signedTx: signedPayload },
      ]);
      const { machine } = yield* startWorkflow({
        externalRequests: requests.service,
        key,
        signTransaction,
        yieldResources: {
          getActivityAction: () => Effect.succeed(Option.some(action)),
        },
      });

      const failed = projectTransactionExecution(
        yield* reach(machine, tagged("SignFailed"))
      );
      expect(failed.failure).toEqual({ _tag: "NextStepInvalid" });
      expect(failed.retryable).toBe(false);
      expect(signTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect(
    "ends with the host's reason when another session's request for the step was rejected",
    () =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([
          { broadcasted: false, signedTx: signedPayload },
        ]);
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key,
          signTransaction,
          yieldResources: {
            getActivityAction: () =>
              Effect.succeed(
                Option.some(
                  yieldApiActionFixture({
                    address,
                    id: actionId,
                    status: "CANCELED",
                    transactions: [
                      confirmedExternally,
                      transaction("tx-2", 1, {
                        external: ExternalRequest.cases.Ended.make({
                          id: "host-request-2",
                          outcome: "REJECTED",
                        }),
                        status: "FAILED",
                      }),
                    ],
                  })
                )
              ),
          },
        });

        const ended = projectTransactionExecution(
          yield* reach(machine, tagged("ExternalEnded"))
        );
        expect(ended.failure).toEqual({
          _tag: "ExternalRequestEnded",
          outcome: "REJECTED",
        });
        expect(ended.retryable).toBe(false);
        expect(signTransaction).not.toHaveBeenCalled();
      })
  );

  // The test clock starts at the epoch: both expiries have passed.
  it.effect.each([
    {
      name: "TRON payload's own expiry",
      expired: {
        unsignedTransaction: JSON.stringify({ raw_data: { expiration: 0 } }),
      },
    },
    {
      name: "calldata deadline Yield read",
      expired: {
        expiresAt: DateTime.makeUnsafe(0),
        unsignedTransaction: JSON.stringify({ data: "0x219f5d17", to: "0x1" }),
      },
    },
  ])(
    "asks for a fresh Review, never the wallet, when the $name passed while it waited",
    ({ expired }) =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([
          { broadcasted: false, signedTx: signedPayload },
        ]);
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: input([confirmedExternally, transaction("tx-2", 1, expired)]),
          signTransaction,
          yieldResources: {
            getActivityAction: () =>
              Effect.succeed(
                Option.some(
                  readAction([
                    confirmedExternally,
                    transaction("tx-2", 1, expired),
                  ])
                )
              ),
          },
        });

        const failed = projectTransactionExecution(
          yield* reach(machine, tagged("SignFailed"))
        );
        expect(failed.failure).toEqual({ _tag: "NextStepExpired" });
        expect(failed.retryable).toBe(false);
        expect(signTransaction).not.toHaveBeenCalled();
      })
  );

  it.effect("signs a structured payload Yield still offers unchanged", () =>
    Effect.gen(function* () {
      const requests = yield* makeExternalRequests();
      const payload = () =>
        ({
          data: "0xabcdef",
          to: "0x0000000000000000000000000000000000000002",
        }) as never;
      const signTransaction = scriptedWallet([
        { broadcasted: false, signedTx: signedPayload },
      ]);
      const { machine } = yield* startWorkflow({
        externalRequests: requests.service,
        key: input([
          confirmedExternally,
          transaction("tx-2", 1, { unsignedTransaction: payload() }),
        ]),
        signTransaction,
        yieldOperations: {
          submitSignedTransaction: () =>
            Effect.succeed(receipt({ status: "BROADCASTED" })),
        },
        yieldResources: {
          getActivityAction: () =>
            Effect.succeed(
              Option.some(
                readAction([
                  confirmedExternally,
                  transaction("tx-2", 1, { unsignedTransaction: payload() }),
                ])
              )
            ),
        },
      });

      yield* reach(machine, tagged("Completed"));
      expect(signTransaction).toHaveBeenCalledOnce();
    })
  );

  it.effect.each([
    { name: "external first step", previous: [confirmedExternally] },
    {
      name: "immediate first step",
      previous: [
        transaction("tx-1", 0, {
          hash: transactionHash,
          status: "CONFIRMED",
        }),
      ],
    },
    { name: "continuation without prior rows", previous: [] },
  ])(
    "awaits the next step another session handed to the host after $name",
    ({ previous }) =>
      Effect.gen(function* () {
        const requests = yield* makeExternalRequests();
        const signTransaction = scriptedWallet([
          { broadcasted: false, signedTx: signedPayload },
        ]);
        const { machine } = yield* startWorkflow({
          externalRequests: requests.service,
          key: makeYieldTransactionWorkflowInput({
            action: readAction([...previous, transaction("tx-2", 1)]),
            inputToken: undefined,
            previewedAt: null,
            providersDetails: [],
            walletScope,
          }),
          signTransaction,
          yieldResources: {
            getActivityAction: () =>
              Effect.succeed(
                Option.some(
                  readAction([
                    ...previous,
                    transaction("tx-2", 1, {
                      external: ExternalRequest.cases.Pending.make({
                        id: "host-request-2",
                      }),
                    }),
                  ])
                )
              ),
          },
        });

        yield* reach(machine, tagged("AwaitingExternal"));
        const awaited = yield* Deferred.await(requests.awaited);
        expect(awaited).toMatchObject({
          externalId: "host-request-2",
          txId: "tx-2",
        });
        expect(signTransaction).not.toHaveBeenCalled();
      })
  );
});
