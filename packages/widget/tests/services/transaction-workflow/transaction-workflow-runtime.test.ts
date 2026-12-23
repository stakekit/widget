import { describe, expect, it, vi } from "@effect/vitest";
import {
  DateTime,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Queue,
  Schema,
  Scope,
  Stream,
  Struct,
} from "effect";
import {
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { TestClock } from "effect/testing";

import { Action } from "../../../src/domain/borrow/action.ts";
import { Transaction } from "../../../src/domain/borrow/transaction.ts";
import type { ActionTransaction } from "../../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../../src/domain/earn/external-request.ts";
import {
  SignedTransactionPayload,
  TransactionHash,
  WalletAddress,
  WalletSignature,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  WalletScopeKey,
  walletScopeOwnerKey,
} from "../../../src/domain/wallet/wallet-scope.ts";
import { BorrowApiError } from "../../../src/generated/api/borrow-client.ts";
import { makeBorrowOperations } from "../../../src/services/api/internal/borrow-operations.ts";
import type {
  BorrowOperations,
  YieldOperations,
} from "../../../src/services/api/operations.ts";
import {
  ApiRequestError,
  type YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import type { TransactionWorkflowState } from "../../../src/services/transaction-workflow/internal/state.ts";
import {
  BorrowTransactionWorkflowInput,
  makeYieldTransactionWorkflowInput,
  YieldTransactionWorkflowInput,
} from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import {
  type TransactionWorkflowHandle,
  TransactionWorkflowService,
} from "../../../src/services/transaction-workflow/transaction-workflow-service.ts";
import {
  WalletOutcomeUnknownError,
  WalletOwnerMismatchError,
  WalletProposalPendingError,
  WalletRequestCancelledError,
  WalletSigningError,
} from "../../../src/services/wallet/wallet-errors.ts";
import type { NormalizedWalletState } from "../../../src/services/wallet/wallet-state.ts";
import type {
  WalletBroadcastResult,
  WalletSignedPayloadResult,
  WalletTransactionResult,
  YieldActionMeta,
} from "../../../src/services/wallet/wallet-transactions.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";
import { makeConnectedWalletState } from "../../fixtures/wallet-state.ts";
import type { TestWalletBehaviorOptions } from "../../support/services/wallet-service.ts";
import {
  makeTransactionWorkflowTestKit,
  type TransactionWorkflowTestKitOptions,
} from "../../support/transaction-workflow-test-kit.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const otherAddress = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000009"
);
const yieldId = Schema.decodeSync(YieldId)("yield-1");
const yieldWalletScope = new WalletScopeKey({
  address,
  network: "ethereum",
});
const borrowWalletScope = new WalletScopeKey({ address, network: "base" });
const signedPayload = SignedTransactionPayload.make("0xsigned-payload");
const messageSignature = WalletSignature.make("0xsigned-payload");
const transactionHash = TransactionHash.make(
  "0x1111111111111111111111111111111111111111111111111111111111111111"
);
const actionMeta = {
  actionId: "yield-action-1",
  actionType: "stake",
  address,
  amount: "1",
  inputToken: undefined,
  providersDetails: [],
  yieldId,
} as unknown as YieldActionMeta;

type WorkflowTestCapabilityOverrides = {
  readonly borrow?: Partial<BorrowOperations["Service"]>;
  readonly initialWalletState?: NormalizedWalletState;
  readonly wallet?: TestWalletBehaviorOptions;
  readonly yieldOperations?: Partial<YieldOperations["Service"]>;
  readonly yieldResources?: Partial<YieldResourceSource["Service"]>;
};

const yieldTransaction = (
  id: string,
  overrides: Partial<ActionTransaction> = {}
) =>
  yieldApiTransactionFixture({
    id,
    network: "ethereum",
    status: "CREATED",
    stepIndex: 0,
    unsignedTransaction: "unsigned-payload",
    ...overrides,
  });

const borrowTransaction = (
  id: string,
  overrides: Record<string, unknown> = {}
) =>
  Schema.decodeSync(Transaction)({
    address,
    chainId: "8453",
    id,
    network: "base",
    signablePayload: JSON.stringify({
      data: "0xabcdef",
      from: address,
      gasLimit: "21000",
      to: "0x0000000000000000000000000000000000000002",
      value: "0",
    }),
    signingFormat: "EVM_TRANSACTION",
    status: "WAITING_FOR_SIGNATURE",
    type: "BORROW",
    ...overrides,
  });

const borrowAction = ({
  currentStep = 1,
  hasNextStep = false,
  id = "borrow-action-1",
  status = "CREATED",
  totalSteps = 1,
  transactions = [borrowTransaction("borrow-1")],
}: {
  readonly currentStep?: number;
  readonly hasNextStep?: boolean;
  readonly id?: string;
  readonly status?: string;
  readonly totalSteps?: number;
  readonly transactions?: ReadonlyArray<Transaction>;
} = {}) => ({
  ...Schema.decodeUnknownSync(Action)({
    address,
    action: "borrow",
    createdAt: "2026-07-10T12:00:00.000Z",
    currentStep,
    hasNextStep,
    id,
    integrationId: "morpho-blue",
    rawArguments: {
      amount: "1",
      amountRaw: "1000000",
      marketId: "market-1",
    },
    status,
    totalSteps,
    transactions: [],
  }),
  transactions,
});

const makeCapabilities = (
  overrides: WorkflowTestCapabilityOverrides = {}
): TransactionWorkflowTestKitOptions => ({
  borrow: {
    getAction: () => Effect.succeed(null),
    submitTransaction: () =>
      Effect.succeed({
        link: "https://explorer.test/borrow",
        status: "BROADCASTED",
        transactionHash,
      }),
    ...overrides.borrow,
  },
  initialWalletState:
    overrides.initialWalletState ?? makeConnectedWalletState(yieldWalletScope),
  wallet: {
    signMessage: () => Effect.succeed(messageSignature),
    signTransaction: () =>
      Effect.succeed({ broadcasted: false as const, signedTx: signedPayload }),
    ...overrides.wallet,
  },
  yieldOperations: {
    getTransactionStatus: () =>
      Effect.succeed({
        explorerUrl: "https://explorer.test/tx",
        status: "CONFIRMED",
      } as never),
    previewAction: () => Effect.die("unexpected action preview"),
    submitSignedTransaction: () =>
      Effect.succeed({
        explorerUrl: null,
        hash: null,
        status: "BROADCASTED",
      } as never),
    submitTransactionHash: () =>
      Effect.succeed({
        explorerUrl: null,
        hash: transactionHash,
        status: "BROADCASTED",
      } as never),
    ...overrides.yieldOperations,
  },
  ...(overrides.yieldResources
    ? { yieldResources: overrides.yieldResources }
    : {}),
});

const makeWorkflowFromService = ({
  key,
  capabilities,
}: {
  readonly capabilities: TransactionWorkflowTestKitOptions;
  readonly key: YieldTransactionWorkflowInput | BorrowTransactionWorkflowInput;
}) =>
  makeTransactionWorkflowTestKit(capabilities).pipe(
    // Built in the caller's Scope: the service outlives the workflow, as the
    // Widget Instance does.
    Effect.flatMap((kit) => Layer.build(kit.layer)),
    Effect.flatMap((services) =>
      TransactionWorkflowService.use(({ make }) => make(key)).pipe(
        Effect.provide(services)
      )
    )
  );

const waitForState = (
  machine: TransactionWorkflowHandle,
  predicate: (state: TransactionWorkflowState) => boolean
) =>
  machine.states.pipe(
    Stream.filter(predicate),
    Stream.runHead,
    Effect.forkChild
  );

const runToCompletion = (
  key: YieldTransactionWorkflowInput | BorrowTransactionWorkflowInput,
  capabilities: TransactionWorkflowTestKitOptions
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const machine = yield* makeWorkflowFromService({ capabilities, key });
      const completed = yield* waitForState(
        machine,
        (state) => state._tag === "Completed"
      );
      const finalState = Option.getOrThrow(yield* Fiber.join(completed));
      return { finalState };
    })
  );

describe("transaction workflow runtime", () => {
  it.effect(
    "publishes owner-scoped lifecycle facts around a successful workflow",
    () =>
      Effect.gen(function* () {
        const key = new YieldTransactionWorkflowInput({
          actionMeta,
          transactions: [yieldTransaction("lifecycle-events")],
          walletScope: yieldWalletScope,
          yieldId,
        });
        const kit = yield* makeTransactionWorkflowTestKit(makeCapabilities());

        yield* Effect.scoped(
          Effect.gen(function* () {
            const workflowScope = yield* Scope.make();
            yield* TransactionWorkflowService.use(({ make }) => make(key)).pipe(
              Effect.provide(kit.layer),
              Effect.provideService(Scope.Scope, workflowScope)
            );

            expect(yield* kit.events.publishedEvents).toEqual([
              {
                _tag: "TransactionWorkflowStarted",
                owner: walletScopeOwnerKey(yieldWalletScope),
              },
            ]);

            yield* Scope.close(workflowScope, Exit.void);
            yield* Scope.close(workflowScope, Exit.void);
          })
        );

        expect(yield* kit.events.publishedEvents).toEqual([
          {
            _tag: "TransactionWorkflowStarted",
            owner: walletScopeOwnerKey(yieldWalletScope),
          },
          {
            _tag: "TransactionWorkflowEnded",
            owner: walletScopeOwnerKey(yieldWalletScope),
            workflowKind: "Yield",
          },
        ]);
      })
  );

  it.effect("closes its state Stream when the workflow Scope closes", () =>
    Effect.gen(function* () {
      const key = new YieldTransactionWorkflowInput({
        actionMeta,
        transactions: [yieldTransaction("scope-close")],
        walletScope: yieldWalletScope,
        yieldId,
      });

      const streamExit = yield* Effect.scoped(
        Effect.gen(function* () {
          const workflowScope = yield* Scope.make();
          const workflow = yield* makeWorkflowFromService({
            capabilities: makeCapabilities(),
            key,
          }).pipe(Effect.provideService(Scope.Scope, workflowScope));
          const stream = yield* workflow.states.pipe(
            Stream.runDrain,
            Effect.forkChild
          );
          yield* Effect.yieldNow;
          yield* Scope.close(workflowScope, Exit.void);
          return yield* Fiber.await(stream);
        })
      );

      expect(streamExit._tag).toBe("Success");
    })
  );

  it.effect(
    "auto-starts yield signed-payload and broadcast submission paths",
    () =>
      Effect.gen(function* () {
        const submitSigned = vi.fn(() =>
          Effect.succeed({
            explorerUrl: null,
            hash: null,
            status: "BROADCASTED",
          } as never)
        );
        yield* runToCompletion(
          new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("yield-signed")],
            walletScope: yieldWalletScope,
            yieldId,
          }),
          makeCapabilities({
            yieldOperations: { submitSignedTransaction: submitSigned },
          })
        );

        expect(submitSigned).toHaveBeenCalledWith({
          payload: { signedTransaction: signedPayload },
          transactionId: "yield-signed",
        });

        const submitHash = vi.fn(() =>
          Effect.succeed({
            explorerUrl: null,
            hash: transactionHash,
            status: "BROADCASTED",
          } as never)
        );
        yield* runToCompletion(
          new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("yield-broadcast")],
            walletScope: yieldWalletScope,
            yieldId,
          }),
          makeCapabilities({
            wallet: {
              signTransaction: () =>
                Effect.succeed({
                  broadcasted: true,
                  signedTx: transactionHash,
                }),
            },
            yieldOperations: { submitTransactionHash: submitHash },
          })
        );

        expect(submitHash).toHaveBeenCalledWith({
          payload: { hash: transactionHash },
          transactionId: "yield-broadcast",
        });
      })
  );

  it.effect(
    "uses one phase-accurate retry and ignores duplicate stale retries",
    () =>
      Effect.gen(function* () {
        let signAttempts = 0;
        let submitAttempts = 0;
        let reads = 0;
        const capabilities = makeCapabilities({
          wallet: {
            signTransaction: () =>
              Effect.suspend(() => {
                signAttempts += 1;
                return signAttempts === 1
                  ? Effect.fail(
                      new WalletSigningError({
                        cause: new Error("sign failed"),
                        operation: "transaction",
                      })
                    )
                  : Effect.succeed({
                      broadcasted: false as const,
                      signedTx: signedPayload,
                    });
              }),
          },
          yieldOperations: {
            // The API never got the first submission.
            getTransactionStatus: () =>
              Effect.sync(
                () =>
                  ({
                    explorerUrl: null,
                    hash: null,
                    status: ++reads === 1 ? "CREATED" : "CONFIRMED",
                  }) as never
              ),
            submitSignedTransaction: () =>
              Effect.suspend(() => {
                submitAttempts += 1;
                return submitAttempts === 1
                  ? Effect.fail(
                      new ApiRequestError({
                        cause: new Error("submit failed"),
                        failure: { _tag: "Unreachable" },
                        operation: "submitSignedTransaction",
                      })
                    )
                  : Effect.succeed({
                      explorerUrl: null,
                      hash: null,
                      status: "BROADCASTED",
                    } as never);
              }),
          },
        });

        yield* Effect.scoped(
          Effect.gen(function* () {
            const machine = yield* makeWorkflowFromService({
              capabilities,
              key: new YieldTransactionWorkflowInput({
                actionMeta,
                transactions: [yieldTransaction("retry")],
                walletScope: yieldWalletScope,
                yieldId,
              }),
            });
            const signFailed = yield* waitForState(
              machine,
              (state) => state._tag === "SignFailed"
            );
            yield* Fiber.join(signFailed);

            const submitFailed = yield* waitForState(
              machine,
              (state) => state._tag === "SubmissionFailed"
            );
            yield* machine.dispatch({ _tag: "Retry" });
            yield* machine.dispatch({ _tag: "Retry" });
            yield* Fiber.join(submitFailed);
            expect({ signAttempts, submitAttempts }).toEqual({
              signAttempts: 2,
              submitAttempts: 1,
            });

            const completed = yield* waitForState(
              machine,
              (state) => state._tag === "Completed"
            );
            yield* machine.dispatch({ _tag: "Retry" });
            yield* Fiber.join(completed);
          })
        );

        expect({ signAttempts, submitAttempts }).toEqual({
          signAttempts: 2,
          submitAttempts: 2,
        });
      })
  );

  it.effect(
    "names one Execution to the wallet for every Retry, and another for the next",
    () =>
      Effect.gen(function* () {
        const executions: Array<symbol> = [];
        const capabilities = makeCapabilities({
          wallet: {
            signTransaction: ({ execution }) => {
              executions.push(execution);
              return Effect.fail(
                new WalletSigningError({
                  cause: new Error("sign failed"),
                  operation: "transaction",
                })
              );
            },
          },
        });
        /** Confirms the same transaction and retries its failure once. */
        const confirmAndRetry = Effect.scoped(
          Effect.gen(function* () {
            const machine = yield* makeWorkflowFromService({
              capabilities,
              key: new YieldTransactionWorkflowInput({
                actionMeta,
                transactions: [yieldTransaction("executed-twice")],
                walletScope: yieldWalletScope,
                yieldId,
              }),
            });
            const failed = (attempts: number) =>
              waitForState(
                machine,
                (state) =>
                  state._tag === "SignFailed" && executions.length === attempts
              );
            const first = yield* failed(executions.length + 1);
            yield* Fiber.join(first);
            const second = yield* failed(executions.length + 1);
            yield* machine.dispatch({ _tag: "Retry" });
            yield* Fiber.join(second);
          })
        );

        yield* confirmAndRetry;
        yield* confirmAndRetry;

        const [first, retried, next, nextRetried] = executions;
        expect(executions).toHaveLength(4);
        expect(retried).toBe(first);
        expect(next).not.toBe(first);
        expect(nextRetried).toBe(next);
      })
  );

  it.effect(
    "maps wallet owner mismatches and validates borrow payloads before signing",
    () =>
      Effect.gen(function* () {
        const action = borrowAction();
        const key = new BorrowTransactionWorkflowInput({
          action,
          walletScope: borrowWalletScope,
        });
        for (const reason of ["account-changed", "network-changed"] as const) {
          const signTransaction = vi.fn(() =>
            Effect.fail(
              new WalletOwnerMismatchError({ operation: "transaction", reason })
            )
          );
          const mismatched = yield* Effect.scoped(
            Effect.gen(function* () {
              const machine = yield* makeWorkflowFromService({
                capabilities: makeCapabilities({
                  initialWalletState: makeConnectedWalletState(
                    new WalletScopeKey({
                      address: otherAddress,
                      network: "base",
                    })
                  ),
                  wallet: { signTransaction },
                }),
                key,
              });
              const failed = yield* waitForState(
                machine,
                (state) => state._tag === "SignFailed"
              );
              return Option.getOrThrow(yield* Fiber.join(failed));
            })
          );
          expect(mismatched).toMatchObject({
            _tag: "SignFailed",
            error: {
              _tag: "TransactionSignError",
              reason: { _tag: "WalletUnavailable", detail: reason },
              transactionId: "borrow-1",
            },
          });
          expect(signTransaction).toHaveBeenCalledWith(
            expect.objectContaining({ expectedOwner: borrowWalletScope })
          );
        }

        const invalidAction = borrowAction({
          id: "borrow-invalid",
          transactions: [
            borrowTransaction("invalid", { signablePayload: "not-json" }),
          ],
        });
        const invalidPayload = yield* Effect.scoped(
          Effect.gen(function* () {
            const machine = yield* makeWorkflowFromService({
              capabilities: makeCapabilities({
                initialWalletState: makeConnectedWalletState(borrowWalletScope),
              }),
              key: new BorrowTransactionWorkflowInput({
                action: invalidAction,
                walletScope: borrowWalletScope,
              }),
            });
            const failed = yield* waitForState(
              machine,
              (state) => state._tag === "SignFailed"
            );
            return Option.getOrThrow(yield* Fiber.join(failed));
          })
        );
        expect(invalidPayload).toMatchObject({
          _tag: "SignFailed",
          error: {
            _tag: "TransactionSignError",
            message: "The transaction payload could not be decoded.",
            reason: { _tag: "DecodeFailed" },
          },
        });

        const signTransaction = vi.fn(() =>
          Effect.fail(
            new WalletSigningError({
              cause: new Error("typed data reached transaction signing"),
              operation: "transaction",
            })
          )
        );
        const signTypedData = vi.fn(() =>
          Effect.fail(
            new WalletSigningError({
              cause: new Error("typed-data signing rejected"),
              operation: "typed-data",
            })
          )
        );
        const typedDataAction = borrowAction({
          id: "borrow-typed-data",
          transactions: [
            borrowTransaction("typed-data", {
              signablePayload: JSON.stringify({
                domain: {
                  chainId: "8453",
                  name: "Borrow Authorization",
                  verifyingContract:
                    "0x0000000000000000000000000000000000000002",
                  version: "1",
                },
                message: { owner: address },
                primaryType: "Authorization",
                types: {
                  Authorization: [{ name: "owner", type: "address" }],
                  EIP712Domain: [{ name: "name", type: "string" }],
                },
              }),
              signingFormat: "EIP712_TYPED_DATA",
            }),
          ],
        });
        const typedDataPayload = yield* Effect.scoped(
          Effect.gen(function* () {
            const machine = yield* makeWorkflowFromService({
              capabilities: makeCapabilities({
                initialWalletState: makeConnectedWalletState(borrowWalletScope),
                wallet: { signTransaction, signTypedData },
              }),
              key: new BorrowTransactionWorkflowInput({
                action: typedDataAction,
                walletScope: borrowWalletScope,
              }),
            });
            const failed = yield* waitForState(
              machine,
              (state) => state._tag === "SignFailed"
            );
            return Option.getOrThrow(yield* Fiber.join(failed));
          })
        );

        expect(typedDataPayload).toMatchObject({
          _tag: "SignFailed",
          error: {
            _tag: "TransactionSignError",
            reason: {
              _tag: "WalletOperationFailed",
              operation: "typed-data",
            },
            transactionId: "typed-data",
          },
        });
        expect(signTransaction).not.toHaveBeenCalled();
        expect(signTypedData).toHaveBeenCalledWith({
          expectedOwner: borrowWalletScope,
          txMeta: expect.objectContaining({
            actionType: "borrow",
            txId: "typed-data",
            txType: "BORROW",
          }),
          typedData: {
            domain: {
              chainId: 8453,
              name: "Borrow Authorization",
              verifyingContract: "0x0000000000000000000000000000000000000002",
              version: "1",
            },
            message: { owner: address },
            primaryType: "Authorization",
            types: {
              Authorization: [{ name: "owner", type: "address" }],
            },
          },
        });
      })
  );

  it.effect("normalizes borrow signed and broadcast submissions", () =>
    Effect.gen(function* () {
      const confirmed = (action: Action) =>
        borrowAction({
          id: action.id,
          status: "SUCCESS",
          transactions: action.transactions.map((transaction) =>
            borrowTransaction(transaction.id, { status: "CONFIRMED" })
          ),
        });

      for (const broadcasted of [false, true]) {
        const action = borrowAction({ id: `borrow-${broadcasted}` });
        const submit = vi.fn(() =>
          Effect.succeed({
            link: "https://explorer.test/borrow",
            status: "BROADCASTED" as const,
            transactionHash,
          })
        );
        const signTransaction = vi.fn(
          () =>
            Effect.succeed({
              broadcasted,
              signedTx: broadcasted ? transactionHash : signedPayload,
            }) as never
        );
        const result = yield* runToCompletion(
          new BorrowTransactionWorkflowInput({
            action,
            walletScope: borrowWalletScope,
          }),
          makeCapabilities({
            borrow: {
              getAction: () => Effect.succeed(confirmed(action)),
              submitTransaction: submit,
            },
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
            wallet: {
              signTransaction,
            },
          })
        );
        const submission = result.finalState.context.submissions[0];

        expect(signTransaction).toHaveBeenCalledWith(
          expect.objectContaining({
            family: "borrow",
            txMeta: {
              actionId: `borrow-${broadcasted}`,
              actionType: "borrow",
              address,
              integrationId: "morpho-blue",
              rawArguments: {
                amount: "1",
                amountRaw: "1000000",
                marketId: "market-1",
              },
              txId: "borrow-1",
              txType: "BORROW",
            },
          })
        );
        expect(submit).toHaveBeenCalledWith({
          command: broadcasted
            ? { transactionHash }
            : { signedPayload: signedPayload },
          transactionId: "borrow-1",
        });
        expect(submission).toMatchObject({
          hash: transactionHash,
          link: "https://explorer.test/borrow",
          signedPayload: broadcasted ? null : signedPayload,
        });
      }
    })
  );

  it.effect("polls on schedule and interrupts polling with its scope", () =>
    Effect.gen(function* () {
      let checks = 0;
      const firstCheck = yield* Deferred.make<void>();
      const capabilities = makeCapabilities({
        yieldOperations: {
          getTransactionStatus: () =>
            Effect.gen(function* () {
              checks += 1;
              yield* Deferred.succeed(firstCheck, undefined);
              return { explorerUrl: null, status: "PENDING" as const } as never;
            }),
        },
      });

      yield* Effect.gen(function* () {
        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* makeWorkflowFromService({
              capabilities,
              key: new YieldTransactionWorkflowInput({
                actionMeta,
                transactions: [yieldTransaction("pending")],
                walletScope: yieldWalletScope,
                yieldId,
              }),
            });
            yield* Deferred.await(firstCheck);
          })
        );

        yield* TestClock.adjust("1 minute");
        yield* Effect.yieldNow;
      }).pipe(Effect.provide(TestClock.layer()));

      expect(checks).toBe(1);
    })
  );

  it.effect("completes a live yield transaction when the API skips it", () =>
    Effect.gen(function* () {
      const getYieldStatus = vi.fn(() =>
        Effect.succeed({ explorerUrl: null, status: "SKIPPED" as const })
      );

      const result = yield* runToCompletion(
        new YieldTransactionWorkflowInput({
          actionMeta,
          transactions: [yieldTransaction("skipped-live")],
          walletScope: yieldWalletScope,
          yieldId,
        }),
        makeCapabilities({
          yieldOperations: { getTransactionStatus: getYieldStatus as never },
        })
      );

      expect(result.finalState._tag).toBe("Completed");
      expect(getYieldStatus).toHaveBeenCalledOnce();
    })
  );

  it.effect(
    "confirms a transaction the API reports broadcast, keeping the link it was created with",
    () =>
      Effect.gen(function* () {
        const signTransaction = vi.fn(() => Effect.die("asked to sign"));
        const { finalState } = yield* runToCompletion(
          new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [
              yieldTransaction("broadcast", {
                explorerUrl: "https://explorer.test/created",
                status: "BROADCASTED",
              }),
            ],
            walletScope: yieldWalletScope,
            yieldId,
          }),
          makeCapabilities({
            wallet: { signTransaction },
            yieldOperations: {
              getTransactionStatus: () =>
                Effect.succeed({
                  explorerUrl: null,
                  status: "CONFIRMED",
                } as never),
            },
          })
        );

        expect(signTransaction).not.toHaveBeenCalled();
        expect(
          projectTransactionExecution(finalState).transactions[0]
        ).toMatchObject({
          done: true,
          explorerUrl: "https://explorer.test/created",
          sent: true,
        });
      })
  );

  it.effect(
    "counts a signed payload the API accepted as sent though it returned no hash",
    () =>
      Effect.gen(function* () {
        const confirmed = yield* Deferred.make<void>();
        const machine = yield* makeWorkflowFromService({
          capabilities: makeCapabilities({
            yieldOperations: {
              getTransactionStatus: () =>
                Deferred.await(confirmed).pipe(
                  Effect.as({ explorerUrl: null, status: "CONFIRMED" } as never)
                ),
            },
          }),
          key: new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("no-hash")],
            walletScope: yieldWalletScope,
            yieldId,
          }),
        });
        const project = (tag: TransactionWorkflowState["_tag"]) =>
          waitForState(machine, ({ _tag }) => _tag === tag).pipe(
            Effect.flatMap(Fiber.join),
            Effect.map(Option.getOrThrow),
            Effect.map(projectTransactionExecution)
          );

        const confirming = yield* project("Confirming");
        yield* Deferred.succeed(confirmed, undefined);
        const completed = yield* project("Completed");

        expect(confirming.transactions[0]).toMatchObject({
          done: false,
          hash: null,
          sent: true,
        });
        expect(completed.transactions[0]).toMatchObject({
          done: true,
          hash: null,
          sent: true,
        });
      })
  );

  it.effect("confirms a borrow transaction that has nothing to sign", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(() => Effect.die("asked to sign"));
      const { finalState } = yield* runToCompletion(
        new BorrowTransactionWorkflowInput({
          action: borrowAction({
            transactions: [
              Struct.omit(borrowTransaction("borrow-1"), ["signablePayload"]),
            ],
          }),
          walletScope: borrowWalletScope,
        }),
        makeCapabilities({
          borrow: {
            getAction: () =>
              Effect.succeed(
                borrowAction({
                  status: "SUCCESS",
                  transactions: [
                    borrowTransaction("borrow-1", { status: "CONFIRMED" }),
                  ],
                })
              ),
          },
          initialWalletState: makeConnectedWalletState(borrowWalletScope),
          wallet: { signTransaction },
        })
      );

      expect(signTransaction).not.toHaveBeenCalled();
      const { borrowResult, transactions } =
        projectTransactionExecution(finalState);
      expect(transactions[0]?.done).toBe(true);
      expect(borrowResult?.transactions).toEqual([]);
    })
  );

  it.effect(
    "uses the yield confirmation interval and exhausts its attempt limit",
    () =>
      Effect.gen(function* () {
        let checks = 0;
        const firstCheck = yield* Deferred.make<void>();
        const failed = yield* Effect.scoped(
          Effect.gen(function* () {
            const machine = yield* makeWorkflowFromService({
              capabilities: makeCapabilities({
                yieldOperations: {
                  getTransactionStatus: () =>
                    Effect.gen(function* () {
                      checks += 1;
                      if (checks === 1) {
                        yield* Deferred.succeed(firstCheck, undefined);
                      }

                      return {
                        explorerUrl: null,
                        status: "PENDING" as const,
                      } as never;
                    }),
                },
              }),
              key: new YieldTransactionWorkflowInput({
                actionMeta,
                transactions: [yieldTransaction("exhausted")],
                walletScope: yieldWalletScope,
                yieldId,
              }),
            });
            const failedState = yield* waitForState(
              machine,
              (state) => state._tag === "ConfirmationFailed"
            );
            yield* Deferred.await(firstCheck);
            expect(checks).toBe(1);
            yield* TestClock.adjust("3999 millis");
            expect(checks).toBe(1);
            yield* TestClock.adjust("1 millis");
            expect(checks).toBe(2);
            yield* TestClock.adjust("5 minutes");

            return Option.getOrThrow(yield* Fiber.join(failedState));
          }).pipe(Effect.provide(TestClock.layer()))
        );

        expect(checks).toBe(75);
        expect(failed).toMatchObject({
          _tag: "ConfirmationFailed",
          error: {
            _tag: "TransactionConfirmationError",
            outcome: "Unconfirmed",
            reason: null,
          },
        });
      })
  );

  it.effect("waits for a borrow confirmation as long as for a yield one", () =>
    Effect.gen(function* () {
      let checks = 0;
      const firstCheck = yield* Deferred.make<void>();
      const failed = yield* Effect.scoped(
        Effect.gen(function* () {
          const machine = yield* makeWorkflowFromService({
            capabilities: makeCapabilities({
              borrow: {
                getAction: () =>
                  Effect.gen(function* () {
                    checks += 1;
                    yield* Deferred.succeed(firstCheck, undefined);
                    return borrowAction({
                      status: "PROCESSING",
                      transactions: [
                        borrowTransaction("borrow-1", { status: "PENDING" }),
                      ],
                    });
                  }),
              },
              initialWalletState: makeConnectedWalletState(borrowWalletScope),
            }),
            key: new BorrowTransactionWorkflowInput({
              action: borrowAction(),
              walletScope: borrowWalletScope,
            }),
          });
          const failedState = yield* waitForState(
            machine,
            (state) => state._tag === "ConfirmationFailed"
          );
          yield* Deferred.await(firstCheck);
          yield* TestClock.adjust("38 seconds");
          const checksAfter38Seconds = checks;
          yield* TestClock.adjust("2 seconds");
          expect(checks).toBe(checksAfter38Seconds + 1);

          // Yield's 75 checks, 4 seconds apart, end after 296 seconds.
          yield* TestClock.adjust("255 seconds");
          expect(failedState.pollUnsafe()).toBeUndefined();
          yield* TestClock.adjust("1 second");
          return Option.getOrThrow(yield* Fiber.join(failedState));
        }).pipe(Effect.provide(TestClock.layer()))
      );

      expect(failed).toMatchObject({
        _tag: "ConfirmationFailed",
        error: { outcome: "Unconfirmed", reason: null },
      });
    })
  );

  const runToConfirmationFailure = (
    key: YieldTransactionWorkflowInput | BorrowTransactionWorkflowInput,
    capabilities: TransactionWorkflowTestKitOptions
  ) =>
    Effect.scoped(
      Effect.gen(function* () {
        const machine = yield* makeWorkflowFromService({ capabilities, key });
        const failed = yield* waitForState(
          machine,
          (state) => state._tag === "ConfirmationFailed"
        );
        const state = Option.getOrThrow(yield* Fiber.join(failed));
        return state._tag === "ConfirmationFailed" ? state.error : null;
      })
    );

  const yieldConfirmationFailure = (
    getTransactionStatus: YieldOperations["Service"]["getTransactionStatus"]
  ) =>
    runToConfirmationFailure(
      new YieldTransactionWorkflowInput({
        actionMeta,
        transactions: [yieldTransaction("confirm-outcome")],
        walletScope: yieldWalletScope,
        yieldId,
      }),
      makeCapabilities({ yieldOperations: { getTransactionStatus } })
    );

  it.effect.each(["FAILED", "BLOCKED"] as const)(
    "reports a yield transaction the API marks %s as failed, with its reason",
    (status) =>
      Effect.gen(function* () {
        const error = yield* yieldConfirmationFailure(() =>
          Effect.succeed({
            error: "execution reverted: insufficient allowance",
            explorerUrl: null,
            external: null,
            hash: transactionHash,
            status,
          })
        );

        expect(error).toMatchObject({
          outcome: "Failed",
          reason: "execution reverted: insufficient allowance",
        });
      })
  );

  it.effect(
    "reports a yield transaction whose status the API refuses to give as unconfirmed at once",
    () =>
      Effect.gen(function* () {
        const error = yield* yieldConfirmationFailure(() =>
          Effect.fail(
            new ApiRequestError({
              cause: new Error("status failed"),
              failure: { _tag: "ErrorStatus", body: null, status: 404 },
              operation: "get-transaction-status",
            })
          )
        );

        expect(error).toMatchObject({ outcome: "Unconfirmed", reason: null });
      })
  );

  it.effect.each([
    ["the action failed", borrowAction({ status: "FAILED" }), "Failed"],
    [
      "its transaction failed",
      borrowAction({
        status: "PROCESSING",
        transactions: [borrowTransaction("borrow-1", { status: "FAILED" })],
      }),
      "Failed",
    ],
    [
      "its transaction was not found",
      borrowAction({
        status: "PROCESSING",
        transactions: [borrowTransaction("borrow-1", { status: "NOT_FOUND" })],
      }),
      "Unconfirmed",
    ],
    [
      "its transaction is missing from the action",
      borrowAction({ status: "PROCESSING", transactions: [] }),
      "Unconfirmed",
    ],
    ["the action is not found", null, "Unconfirmed"],
  ] as const)(
    "reports a borrow confirmation where %s",
    ([, checked, outcome]) =>
      Effect.gen(function* () {
        const error = yield* runToConfirmationFailure(
          new BorrowTransactionWorkflowInput({
            action: borrowAction(),
            walletScope: borrowWalletScope,
          }),
          makeCapabilities({
            borrow: { getAction: () => Effect.succeed(checked) },
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
          })
        );

        expect(error).toMatchObject({ outcome, reason: null });
      })
  );

  it.effect(
    "keeps checking a borrow transaction whose action went stale while it is broadcast",
    () =>
      Effect.gen(function* () {
        let checks = 0;
        const machine = yield* makeWorkflowFromService({
          capabilities: makeCapabilities({
            borrow: {
              getAction: () =>
                Effect.sync(() =>
                  ++checks < 3
                    ? borrowAction({
                        status: "STALE",
                        transactions: [
                          borrowTransaction("borrow-1", {
                            status: "BROADCASTED",
                          }),
                        ],
                      })
                    : borrowAction({
                        status: "SUCCESS",
                        transactions: [
                          borrowTransaction("borrow-1", {
                            status: "CONFIRMED",
                          }),
                        ],
                      })
                ),
            },
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
          }),
          key: new BorrowTransactionWorkflowInput({
            action: borrowAction(),
            walletScope: borrowWalletScope,
          }),
        });
        const settled = yield* waitForState(
          machine,
          ({ _tag }) => _tag === "Completed" || _tag === "ConfirmationFailed"
        );
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        yield* TestClock.adjust("4 seconds");

        expect(Option.getOrThrow(yield* Fiber.join(settled))._tag).toBe(
          "Completed"
        );
        expect(checks).toBe(3);
      })
  );

  it.effect("processes multiple borrow transactions in one batch", () =>
    Effect.gen(function* () {
      const first = borrowAction({
        transactions: [
          borrowTransaction("borrow-1"),
          borrowTransaction("borrow-2"),
        ],
      });
      const firstConfirmed = borrowAction({
        transactions: [
          borrowTransaction("borrow-1", { status: "CONFIRMED" }),
          borrowTransaction("borrow-2"),
        ],
      });
      const completed = borrowAction({
        status: "SUCCESS",
        transactions: [
          borrowTransaction("borrow-1", { status: "CONFIRMED" }),
          borrowTransaction("borrow-2", { status: "CONFIRMED" }),
        ],
      });
      let checks = 0;
      const result = yield* runToCompletion(
        new BorrowTransactionWorkflowInput({
          action: first,
          walletScope: borrowWalletScope,
        }),
        makeCapabilities({
          borrow: {
            getAction: () => {
              checks += 1;
              return Effect.succeed(checks === 1 ? firstConfirmed : completed);
            },
          },
          initialWalletState: makeConnectedWalletState(borrowWalletScope),
        })
      );

      expect(result.finalState.context.batches).toHaveLength(1);
      expect(result.finalState.context.submissions).toHaveLength(2);
      expect(
        projectTransactionExecution(result.finalState).transactions.map(
          ({ done }) => done
        )
      ).toEqual([true, true]);
    })
  );

  it.effect(
    "never signs a batch transaction the first poll reports finished",
    () =>
      Effect.gen(function* () {
        for (const [remoteStatus, sent] of [
          ["CONFIRMED", true],
          ["SKIPPED", false],
        ] as const) {
          const first = borrowAction({
            transactions: [
              borrowTransaction("borrow-1"),
              borrowTransaction("borrow-2"),
            ],
          });
          const polled = borrowAction({
            status: "PROCESSING",
            transactions: [
              borrowTransaction("borrow-1", { status: "CONFIRMED" }),
              borrowTransaction("borrow-2", { status: remoteStatus }),
            ],
          });
          const signTransaction = vi.fn(() =>
            Effect.succeed({
              broadcasted: false as const,
              signedTx: signedPayload,
            })
          );
          const submit = vi.fn(() =>
            Effect.succeed({
              link: "https://explorer.test/borrow",
              status: "BROADCASTED" as const,
              transactionHash,
            })
          );
          const result = yield* runToCompletion(
            new BorrowTransactionWorkflowInput({
              action: first,
              walletScope: borrowWalletScope,
            }),
            makeCapabilities({
              borrow: {
                getAction: () => Effect.succeed(polled),
                submitTransaction: submit,
              },
              initialWalletState: makeConnectedWalletState(borrowWalletScope),
              wallet: { signTransaction },
            })
          );
          const [, second] =
            result.finalState.context.batches[0]?.transactions ?? [];

          expect(signTransaction).toHaveBeenCalledTimes(1);
          expect(submit).toHaveBeenCalledTimes(1);
          expect(submit).toHaveBeenCalledWith(
            expect.objectContaining({ transactionId: "borrow-1" })
          );
          expect(
            projectTransactionExecution(result.finalState).transactions[1]
          ).toMatchObject({ done: true, explorerUrl: null, hash: null, sent });
          expect(
            second?.source._tag === "Borrow" && second.source.transaction.status
          ).toBe(remoteStatus);
        }
      })
  );

  it.effect.each(["BROADCASTED", "PENDING", "SIGNED"] as const)(
    "only confirms a batch transaction the first poll reports %s, its payload still there",
    (status) =>
      Effect.gen(function* () {
        const batch = (
          first: "CONFIRMED" | "WAITING_FOR_SIGNATURE",
          second: "CONFIRMED" | typeof status | "WAITING_FOR_SIGNATURE"
        ) => [
          borrowTransaction("borrow-1", { status: first }),
          borrowTransaction("borrow-2", { status: second }),
        ];
        const polls = [
          borrowAction({
            status: "PROCESSING",
            transactions: batch("CONFIRMED", status),
          }),
          borrowAction({
            status: "SUCCESS",
            transactions: batch("CONFIRMED", "CONFIRMED"),
          }),
        ];
        const signTransaction = vi.fn(() =>
          Effect.succeed({
            broadcasted: false as const,
            signedTx: signedPayload,
          })
        );
        const { finalState } = yield* runToCompletion(
          new BorrowTransactionWorkflowInput({
            action: borrowAction({
              transactions: batch(
                "WAITING_FOR_SIGNATURE",
                "WAITING_FOR_SIGNATURE"
              ),
            }),
            walletScope: borrowWalletScope,
          }),
          makeCapabilities({
            borrow: {
              getAction: () => Effect.sync(() => polls.shift() ?? null),
            },
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
            wallet: { signTransaction },
          })
        );

        expect(signTransaction).toHaveBeenCalledTimes(1);
        expect(
          projectTransactionExecution(finalState).transactions[1]
        ).toMatchObject({ done: true, sent: true });
      })
  );

  it.effect(
    "stops signing when the first poll reports the borrow action succeeded",
    () =>
      Effect.gen(function* () {
        const first = borrowAction({
          transactions: [
            borrowTransaction("borrow-1"),
            borrowTransaction("borrow-2"),
          ],
        });
        const succeeded = borrowAction({
          status: "SUCCESS",
          transactions: [
            borrowTransaction("borrow-1", { status: "CONFIRMED" }),
            borrowTransaction("borrow-2"),
          ],
        });
        const signTransaction = vi.fn(
          () =>
            Effect.succeed({
              broadcasted: true,
              signedTx: transactionHash,
            }) as never
        );
        const getAction = vi.fn(() => Effect.succeed(succeeded));
        const result = yield* runToCompletion(
          new BorrowTransactionWorkflowInput({
            action: first,
            walletScope: borrowWalletScope,
          }),
          makeCapabilities({
            borrow: { getAction },
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
            wallet: { signTransaction },
          })
        );
        const { context } = result.finalState;
        const [reconciled] = context.batches[0]?.transactions ?? [];

        expect(signTransaction).toHaveBeenCalledTimes(1);
        expect(getAction).toHaveBeenCalledTimes(1);
        expect(context.domain).toEqual({ _tag: "Borrow", action: succeeded });
        expect(reconciled?.source).toEqual({
          _tag: "Borrow",
          transaction: succeeded.transactions[0],
        });
        expect(
          projectTransactionExecution(result.finalState).transactions[0]
        ).toMatchObject({
          done: true,
          explorerUrl: "https://explorer.test/borrow",
          hash: transactionHash,
          sent: true,
        });
        expect(context.submissions[0]).toMatchObject({
          hash: transactionHash,
          signedPayload: null,
        });
      })
  );

  it.effect(
    "preserves history and event order across borrow transaction batches",
    () =>
      Effect.gen(function* () {
        const first = borrowAction({
          hasNextStep: true,
          totalSteps: 2,
          transactions: [borrowTransaction("borrow-1")],
        });
        const firstConfirmed = borrowAction({
          hasNextStep: true,
          totalSteps: 2,
          transactions: [
            borrowTransaction("borrow-1", { status: "CONFIRMED" }),
          ],
        });
        const second = borrowAction({
          currentStep: 2,
          id: first.id,
          totalSteps: 2,
          transactions: [borrowTransaction("borrow-2")],
        });
        const secondConfirmed = borrowAction({
          currentStep: 2,
          id: first.id,
          status: "SUCCESS",
          totalSteps: 2,
          transactions: [
            borrowTransaction("borrow-2", { status: "CONFIRMED" }),
          ],
        });
        let checks = 0;
        const result = yield* runToCompletion(
          new BorrowTransactionWorkflowInput({
            action: first,
            walletScope: borrowWalletScope,
          }),
          makeCapabilities({
            borrow: {
              getAction: () => {
                checks += 1;
                return Effect.succeed(
                  checks === 1 ? firstConfirmed : secondConfirmed
                );
              },
              stepAction: () => Effect.succeed(second),
            },
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
          })
        );

        expect(result.finalState.context.batches.map(({ id }) => id)).toEqual([
          "borrow-step-1",
          "borrow-step-2",
        ]);
        expect(result.finalState.context.submissions).toHaveLength(2);
      })
  );

  it.effect(
    "reconciles an ambiguous failed borrow advancement before retrying",
    () =>
      Effect.gen(function* () {
        const first = borrowAction({ hasNextStep: true, totalSteps: 2 });
        const firstConfirmed = borrowAction({
          hasNextStep: true,
          totalSteps: 2,
          transactions: [
            borrowTransaction("borrow-1", { status: "CONFIRMED" }),
          ],
        });
        const second = borrowAction({
          currentStep: 2,
          id: first.id,
          status: "SUCCESS",
          totalSteps: 2,
          transactions: [],
        });
        let statusChecks = 0;
        const step = vi.fn(() =>
          Effect.fail(
            new ApiRequestError({
              cause: new Error("response lost"),
              failure: { _tag: "Unreachable" },
              operation: "stepAction",
            })
          )
        );

        yield* Effect.scoped(
          Effect.gen(function* () {
            const machine = yield* makeWorkflowFromService({
              capabilities: makeCapabilities({
                borrow: {
                  getAction: () => {
                    statusChecks += 1;
                    return Effect.succeed(
                      statusChecks === 1 ? firstConfirmed : second
                    );
                  },
                  stepAction: step,
                },
                initialWalletState: makeConnectedWalletState(borrowWalletScope),
              }),
              key: new BorrowTransactionWorkflowInput({
                action: first,
                walletScope: borrowWalletScope,
              }),
            });
            const failed = yield* waitForState(
              machine,
              (state) => state._tag === "AdvanceFailed"
            );
            yield* Fiber.join(failed);
            const completed = yield* waitForState(
              machine,
              (state) => state._tag === "Completed"
            );
            yield* machine.dispatch({ _tag: "Retry" });
            yield* Fiber.join(completed);
          })
        );

        expect(step).toHaveBeenCalledTimes(1);
      })
  );

  it.effect(
    "uses a reconciled next batch without repeating an ambiguous borrow step",
    () =>
      Effect.gen(function* () {
        const first = borrowAction({ hasNextStep: true, totalSteps: 2 });
        const firstConfirmed = borrowAction({
          hasNextStep: true,
          totalSteps: 2,
          transactions: [
            borrowTransaction("borrow-1", { status: "CONFIRMED" }),
          ],
        });
        const second = borrowAction({
          currentStep: 2,
          id: first.id,
          totalSteps: 2,
          transactions: [borrowTransaction("borrow-2")],
        });
        const secondCompleted = borrowAction({
          currentStep: 2,
          id: first.id,
          status: "SUCCESS",
          totalSteps: 2,
          transactions: [
            borrowTransaction("borrow-2", { status: "CONFIRMED" }),
          ],
        });
        let statusChecks = 0;
        const step = vi.fn(() =>
          Effect.fail(
            new ApiRequestError({
              cause: new Error("response lost"),
              failure: { _tag: "Unreachable" },
              operation: "stepAction",
            })
          )
        );

        const result = yield* Effect.scoped(
          Effect.gen(function* () {
            const machine = yield* makeWorkflowFromService({
              capabilities: makeCapabilities({
                borrow: {
                  getAction: () => {
                    statusChecks += 1;
                    if (statusChecks === 1)
                      return Effect.succeed(firstConfirmed);
                    if (statusChecks === 2) return Effect.succeed(second);
                    return Effect.succeed(secondCompleted);
                  },
                  stepAction: step,
                },
                initialWalletState: makeConnectedWalletState(borrowWalletScope),
              }),
              key: new BorrowTransactionWorkflowInput({
                action: first,
                walletScope: borrowWalletScope,
              }),
            });
            const failed = yield* waitForState(
              machine,
              (state) => state._tag === "AdvanceFailed"
            );
            yield* Fiber.join(failed);
            const completed = yield* waitForState(
              machine,
              (state) => state._tag === "Completed"
            );
            yield* machine.dispatch({ _tag: "Retry" });

            return Option.getOrThrow(yield* Fiber.join(completed));
          })
        );

        expect(step).toHaveBeenCalledTimes(1);
        expect(result.context.batches.map(({ id }) => id)).toEqual([
          "borrow-step-1",
          "borrow-step-2",
        ]);
      })
  );
});

describe("confirmation while the API can't be read", () => {
  /** Reads fail as `unavailable` says, then report the transaction confirmed. */
  const confirmThrough = Effect.fn("test.confirmThrough")(function* (
    kind: "Borrow" | "Yield",
    unavailable: number
  ) {
    const foreground: Array<number> = [];
    let reads = 0;
    const read = <A>(
      confirmed: A,
      options?: { readonly background: boolean }
    ) =>
      Effect.suspend(() => {
        reads += 1;
        if (options?.background !== true) foreground.push(reads);
        return reads > unavailable
          ? Effect.succeed(confirmed)
          : Effect.fail(
              new ApiRequestError({
                cause: new Error("offline"),
                failure:
                  reads % 2 === 1
                    ? { _tag: "Unreachable" }
                    : { _tag: "ErrorStatus", body: null, status: 503 },
                operation: "status",
              })
            );
      });
    const machine = yield* makeWorkflowFromService({
      capabilities: makeCapabilities({
        borrow: {
          getAction: (_, options) =>
            read(
              borrowAction({
                status: "SUCCESS",
                transactions: [
                  borrowTransaction("borrow-1", { status: "CONFIRMED" }),
                ],
              }),
              options
            ),
        },
        initialWalletState: makeConnectedWalletState(
          kind === "Borrow" ? borrowWalletScope : yieldWalletScope
        ),
        yieldOperations: {
          getTransactionStatus: (_, options) =>
            read(
              {
                explorerUrl: null,
                external: null,
                hash: transactionHash,
                status: "CONFIRMED" as const,
              },
              options
            ),
        },
      }),
      key:
        kind === "Borrow"
          ? new BorrowTransactionWorkflowInput({
              action: borrowAction(),
              walletScope: borrowWalletScope,
            })
          : new YieldTransactionWorkflowInput({
              actionMeta,
              transactions: [yieldTransaction("unread")],
              walletScope: yieldWalletScope,
              yieldId,
            }),
    });
    const seen: Array<string> = [];
    yield* machine.states.pipe(
      Stream.runForEach(({ _tag }) => Effect.sync(() => seen.push(_tag))),
      Effect.forkScoped
    );
    yield* Effect.repeat(Effect.yieldNow, { times: 20 });
    return { foreground, seen } as const;
  });

  it.effect.each(["Yield", "Borrow"] as const)(
    "keeps checking a %s transaction, showing no error",
    (kind) =>
      Effect.gen(function* () {
        const { foreground, seen } = yield* confirmThrough(kind, 2);
        expect(seen.at(-1)).toBe("Confirming");
        yield* TestClock.adjust("8 seconds");

        expect(seen.at(-1)).toBe("Completed");
        expect(seen).not.toContain("ConfirmationFailed");
        expect(foreground).toEqual([]);
      })
  );

  it.effect.each(["Yield", "Borrow"] as const)(
    "gives up on a %s transaction only when the window ends",
    (kind) =>
      Effect.gen(function* () {
        const { foreground, seen } = yield* confirmThrough(kind, Infinity);
        yield* TestClock.adjust("295 seconds");
        expect(seen.at(-1)).toBe("Confirming");
        yield* TestClock.adjust("1 second");

        expect(seen.at(-1)).toBe("ConfirmationFailed");
        expect(foreground).toEqual([]);
      })
  );
});

describe("a Borrow step outside the workflow's wallet", () => {
  const evmPayload = (chainId?: number) =>
    JSON.stringify({
      ...(chainId === undefined ? {} : { chainId }),
      data: "0xabcdef",
      from: address,
      gasLimit: "21000",
      to: "0x0000000000000000000000000000000000000002",
    });
  const typedData = (chainId: number) => ({
    signablePayload: JSON.stringify({
      domain: { chainId, name: "Borrow Authorization" },
      message: { owner: address },
      primaryType: "Authorization",
      types: { Authorization: [{ name: "owner", type: "address" }] },
    }),
    signingFormat: "EIP712_TYPED_DATA",
  });

  /**
   * Runs `first`, then what the API makes of it: `polled` while the first
   * transaction confirms, `stepped` as the next step. Returns how it failed
   * and the transactions the wallet was asked for.
   */
  const runToFailure = Effect.fn("test.runToFailure")(function* ({
    first,
    polled,
    stepped,
  }: {
    readonly first: Action;
    readonly polled?: Action;
    readonly stepped?: Action;
  }) {
    const asked: Array<string> = [];
    const machine = yield* makeWorkflowFromService({
      capabilities: makeCapabilities({
        borrow: {
          getAction: () => Effect.succeed(polled ?? first),
          stepAction: () =>
            stepped ? Effect.succeed(stepped) : Effect.die("no next step"),
        },
        initialWalletState: makeConnectedWalletState(borrowWalletScope),
        wallet: {
          signTransaction: ({ txMeta }) =>
            Effect.sync(() => {
              asked.push(txMeta.txId);
              return { broadcasted: false, signedTx: signedPayload };
            }),
          signTypedData: ({ txMeta }) =>
            Effect.sync(() => {
              asked.push(txMeta.txId);
              return messageSignature;
            }),
        },
      }),
      key: new BorrowTransactionWorkflowInput({
        action: first,
        walletScope: borrowWalletScope,
      }),
    });
    const failed = yield* machine.states.pipe(
      Stream.filter(
        ({ _tag }) =>
          _tag === "SignFailed" ||
          _tag === "AdvanceFailed" ||
          _tag === "ConfirmationFailed"
      ),
      Stream.runHead,
      Effect.map(Option.getOrThrow)
    );
    return { asked, execution: projectTransactionExecution(failed) } as const;
  });

  const confirmedFirst = borrowTransaction("borrow-1", { status: "CONFIRMED" });
  const nextStep = (overrides: Record<string, unknown>) =>
    borrowAction({
      currentStep: 2,
      totalSteps: 2,
      transactions: [borrowTransaction("borrow-2", overrides)],
    });

  it.effect.each([
    ["for another owner", nextStep({ address: otherAddress }), "AdvanceFailed"],
    [
      "on another network",
      nextStep({ chainId: "1", network: "ethereum" }),
      "AdvanceFailed",
    ],
    [
      "of an action of another owner",
      { ...nextStep({}), address: otherAddress as never },
      "AdvanceFailed",
    ],
    [
      "whose payload names another chain",
      nextStep({ signablePayload: evmPayload(1) }),
      "Unsignable",
    ],
    [
      "listed for another chain than its network's",
      nextStep({ chainId: "1", signablePayload: evmPayload() }),
      "Unsignable",
    ],
    [
      "whose typed data names another chain",
      nextStep(typedData(1)),
      "Unsignable",
    ],
  ] as const)(
    "never reaches the wallet when the next one is %s",
    ([, stepped, failure]) =>
      Effect.gen(function* () {
        const { asked, execution } = yield* runToFailure({
          first: borrowAction({ hasNextStep: true, totalSteps: 2 }),
          polled: borrowAction({
            hasNextStep: true,
            totalSteps: 2,
            transactions: [confirmedFirst],
          }),
          stepped,
        });

        expect(execution.failure).toEqual({ _tag: failure });
        expect(asked).toEqual(["borrow-1"]);
      })
  );

  it.effect.each([
    [
      "a later step changed",
      borrowAction({
        status: "PROCESSING",
        transactions: [
          confirmedFirst,
          borrowTransaction("borrow-2", { address: otherAddress }),
        ],
      }),
    ],
    [
      "the finished action changed",
      {
        ...borrowAction({
          status: "SUCCESS",
          transactions: [confirmedFirst],
        }),
        address: otherAddress as never,
      },
    ],
  ] as const)(
    "never replaces the workflow's action while it confirms, when %s",
    ([, polled]) =>
      Effect.gen(function* () {
        const { asked, execution } = yield* runToFailure({
          first: borrowAction({
            transactions: [
              borrowTransaction("borrow-1"),
              borrowTransaction("borrow-2"),
            ],
          }),
          polled,
        });

        expect(execution.failure).toMatchObject({
          _tag: "ConfirmationFailed",
          outcome: "Unconfirmed",
        });
        expect(execution.transactions.map(({ done }) => done)).toEqual([
          false,
          false,
        ]);
        expect(asked).toEqual(["borrow-1"]);
      })
  );

  it.effect("never completes a step with an action of another account", () =>
    Effect.gen(function* () {
      const { execution } = yield* runToFailure({
        first: borrowAction({ hasNextStep: true, totalSteps: 2 }),
        polled: borrowAction({
          hasNextStep: true,
          totalSteps: 2,
          transactions: [confirmedFirst],
        }),
        stepped: {
          ...borrowAction({ currentStep: 2, status: "SUCCESS" }),
          address: otherAddress as never,
        },
      });

      expect(execution.failure).toEqual({ _tag: "AdvanceFailed" });
    })
  );
});

describe("a step after the first", () => {
  const actionOf = (
    transactions: ReadonlyArray<ActionTransaction>,
    status: "PROCESSING" | "WAITING_FOR_NEXT" = "WAITING_FOR_NEXT"
  ) =>
    yieldApiActionFixture({
      address,
      id: "yield-action-1",
      status,
      transactions,
      yieldId,
    });
  const deposit = (overrides: Partial<ActionTransaction> = {}) =>
    yieldTransaction("deposit", { stepIndex: 1, ...overrides });
  const approved = yieldTransaction("approval", { status: "CONFIRMED" });
  const continued = (transactions: ReadonlyArray<ActionTransaction>) =>
    makeYieldTransactionWorkflowInput({
      action: actionOf(transactions),
      inputToken: undefined,
      previewedAt: null,
      providersDetails: [],
      walletScope: yieldWalletScope,
    });

  it.effect.each(["BROADCASTED", "CONFIRMED"] as const)(
    "is confirmed, never signed, once sent elsewhere, and the next one follows: %s",
    (status) =>
      Effect.gen(function* () {
        const claim = yieldTransaction("claim", { stepIndex: 2 });
        const sent = { hash: transactionHash, status };
        const signed: Array<string> = [];
        let reads = 0;
        const { finalState } = yield* runToCompletion(
          continued([approved, deposit(), claim]),
          makeCapabilities({
            wallet: {
              signTransaction: ({ txMeta }) =>
                Effect.sync(() => {
                  signed.push(txMeta.txId);
                  return {
                    broadcasted: false as const,
                    signedTx: signedPayload,
                  };
                }),
            },
            yieldResources: {
              getActivityAction: () =>
                Effect.sync(() =>
                  Option.some(
                    ++reads === 1
                      ? actionOf([approved, deposit(sent), claim], "PROCESSING")
                      : actionOf([
                          approved,
                          deposit({ ...sent, status: "CONFIRMED" }),
                          claim,
                        ])
                  )
                ),
            },
          })
        );

        expect(signed).toEqual(["claim"]);
        expect(
          projectTransactionExecution(finalState).transactions[1]
        ).toMatchObject({ done: true, hash: transactionHash, id: "deposit" });
      })
  );

  it.effect.each([
    ["a transaction", {}],
    ["a message", { isMessage: true }],
  ] as const)(
    "is read before the wallet is asked in a running action, for %s",
    ([, step]) =>
      Effect.gen(function* () {
        const calls: Array<string> = [];
        const answer = <A>(call: string, value: A) =>
          Effect.sync(() => calls.push(call)).pipe(Effect.as(value));
        yield* runToCompletion(
          new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("approval"), deposit(step)],
            walletScope: yieldWalletScope,
            yieldId,
          }),
          makeCapabilities({
            wallet: {
              signMessage: () => answer("sign", messageSignature),
              signTransaction: () =>
                answer("sign", {
                  broadcasted: false as const,
                  signedTx: signedPayload,
                }),
            },
            yieldResources: {
              getActivityAction: () =>
                answer(
                  "read",
                  Option.some(actionOf([approved, deposit(step)]))
                ),
            },
          })
        );

        expect(calls).toEqual(["sign", "read", "sign"]);
      })
  );

  it.effect(
    "is not signed once the API says the action pays another address",
    () =>
      Effect.gen(function* () {
        const signTransaction = vi.fn(() => Effect.die("asked to sign"));
        const machine = yield* makeWorkflowFromService({
          capabilities: makeCapabilities({
            wallet: { signTransaction },
            yieldResources: {
              getActivityAction: () =>
                Effect.succeed(
                  Option.some({
                    ...actionOf([approved, deposit()]),
                    rawArguments: { receiverAddress: otherAddress } as never,
                  })
                ),
            },
          }),
          key: continued([approved, deposit()]),
        });
        const failed = yield* waitForState(
          machine,
          (state) => state._tag === "SignFailed"
        ).pipe(Effect.flatMap(Fiber.join), Effect.map(Option.getOrThrow));

        expect(projectTransactionExecution(failed).failure).toEqual({
          _tag: "NextStepInvalid",
        });
        expect(signTransaction).not.toHaveBeenCalled();
      })
  );

  it.effect(
    "is signed once when another Execution sends it while this one still reads it",
    () =>
      Effect.gen(function* () {
        const late = yield* Deferred.make<void>();
        let reads = 0;
        const signTransaction = vi.fn(() =>
          Effect.succeed({
            broadcasted: false as const,
            signedTx: signedPayload,
          })
        );
        let submissions = 0;
        const kit = yield* makeTransactionWorkflowTestKit(
          makeCapabilities({
            wallet: { signTransaction },
            yieldOperations: {
              submitSignedTransaction: () =>
                Effect.sync(() => {
                  submissions++;
                  return {
                    explorerUrl: null,
                    hash: transactionHash,
                    status: "BROADCASTED",
                  } as never;
                }),
            },
            yieldResources: {
              // Both reads left Yield before the step was sent.
              getActivityAction: () =>
                Effect.suspend(() =>
                  ++reads === 1 ? Deferred.await(late) : Effect.void
                ).pipe(Effect.as(Option.some(actionOf([approved, deposit()])))),
            },
          })
        );
        const services = yield* Layer.build(kit.layer);
        const start = TransactionWorkflowService.use(({ make }) =>
          make(continued([approved, deposit()]))
        ).pipe(Effect.provide(services));
        const completed = (machine: TransactionWorkflowHandle) =>
          waitForState(machine, ({ _tag }) => _tag === "Completed").pipe(
            Effect.flatMap(Fiber.join)
          );
        const slow = yield* start;
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        yield* completed(yield* start);

        yield* Deferred.succeed(late, undefined);
        yield* completed(slow);
        expect(reads).toBe(2);
        expect(signTransaction).toHaveBeenCalledOnce();
        expect(submissions).toBe(1);
      })
  );

  it.effect("waits for a Retry while the API can't be read", () =>
    Effect.gen(function* () {
      let reads = 0;
      const signTransaction = vi.fn(() =>
        Effect.succeed({
          broadcasted: false as const,
          signedTx: signedPayload,
        })
      );
      const machine = yield* makeWorkflowFromService({
        capabilities: makeCapabilities({
          wallet: { signTransaction },
          yieldResources: {
            getActivityAction: () =>
              ++reads === 1
                ? Effect.fail(
                    new ApiRequestError({
                      cause: new Error("offline"),
                      failure: { _tag: "Unreachable" },
                      operation: "activity-action",
                    })
                  )
                : Effect.succeed(Option.some(actionOf([approved, deposit()]))),
          },
        }),
        key: continued([approved, deposit()]),
      });
      const failed = yield* waitForState(
        machine,
        (state) => state._tag === "SignFailed"
      ).pipe(Effect.flatMap(Fiber.join), Effect.map(Option.getOrThrow));
      expect(projectTransactionExecution(failed)).toMatchObject({
        failure: { _tag: "NextStepUnavailable" },
        retryable: true,
      });
      expect(signTransaction).not.toHaveBeenCalled();

      yield* machine.dispatch({ _tag: "Retry" });
      yield* waitForState(machine, (state) => state._tag === "Completed").pipe(
        Effect.flatMap(Fiber.join)
      );
      expect(signTransaction).toHaveBeenCalledOnce();
    })
  );
});

describe("two Executions of one action", () => {
  const key = new YieldTransactionWorkflowInput({
    actionMeta,
    transactions: [yieldTransaction("shared")],
    walletScope: yieldWalletScope,
    yieldId,
  });
  type WalletReply = Effect.Effect<
    WalletTransactionResult,
    | WalletProposalPendingError
    | WalletRequestCancelledError
    | WalletSigningError
  >;
  const hashAnswer = {
    broadcasted: true,
    signedTx: transactionHash,
  } as const;

  /**
   * One Transaction Workflow service over a wallet that answers each request
   * once the test does, and the hashes submitted, in a flow or after it.
   */
  const sharedWallet = Effect.fn("test.sharedWallet")(function* (
    yieldOperations: Partial<YieldOperations["Service"]> = {},
    borrow?: Partial<BorrowOperations["Service"]>
  ) {
    const executions: Array<symbol> = [];
    const answers = yield* Queue.unbounded<WalletReply>();
    const submitted: Array<string> = [];
    const submitHash =
      (from: string): YieldOperations["Service"]["submitTransactionHash"] =>
      () =>
        Effect.sync(() => {
          submitted.push(from);
          return {
            error: undefined,
            explorerUrl: null,
            external: null,
            hash: transactionHash,
            status: "BROADCASTED",
          } as never;
        });
    const kit = yield* makeTransactionWorkflowTestKit(
      makeCapabilities({
        ...(borrow && {
          borrow,
          initialWalletState: makeConnectedWalletState(borrowWalletScope),
        }),
        wallet: {
          signTransaction: ({ execution }) =>
            Effect.suspend(() => {
              executions.push(execution);
              return Effect.flatten(Queue.take(answers));
            }),
        },
        yieldOperations: {
          submitTransactionHash: submitHash("flow"),
          submitTransactionHashInBackground: submitHash("background"),
          ...yieldOperations,
        },
      })
    );
    const services = yield* Layer.build(kit.layer);
    const testScope = yield* Scope.Scope;
    const start = Effect.gen(function* () {
      const scope = yield* Scope.fork(testScope);
      const machine = yield* TransactionWorkflowService.use(({ make }) =>
        make(
          borrow
            ? new BorrowTransactionWorkflowInput({
                action: borrowAction(),
                walletScope: borrowWalletScope,
              })
            : key
        )
      ).pipe(Effect.provide(services), Scope.provide(scope));
      const reach = (tag: TransactionWorkflowState["_tag"]) =>
        machine.states.pipe(
          Stream.filter((state) => state._tag === tag),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
          Effect.map(projectTransactionExecution)
        );
      yield* Effect.repeat(Effect.yieldNow, { times: 20 });
      return {
        leave: Scope.close(scope, Exit.void),
        reach,
        retry: machine.dispatch({ _tag: "Retry" }),
      } as const;
    });
    return {
      answer: (answer: WalletReply) => Queue.offer(answers, answer),
      events: kit.events.publishedEvents,
      executions,
      setWalletState: kit.wallet.setState,
      start,
      submitted,
      tracked: kit.tracking.trackedEvents,
    } as const;
  });

  it.effect("ask the wallet once and both confirm its answer", () =>
    Effect.gen(function* () {
      const wallet = yield* sharedWallet();
      const first = yield* wallet.start;
      const second = yield* wallet.start;
      yield* wallet.answer(Effect.succeed(hashAnswer));

      for (const execution of [first, second]) {
        const completed = yield* execution.reach("Completed");
        expect(completed.transactions[0]?.hash).toBe(transactionHash);
      }
      expect(wallet.executions).toHaveLength(1);
    })
  );

  it.effect(
    "hand a request left open to the one that needs it next, not to the background",
    () =>
      Effect.gen(function* () {
        const wallet = yield* sharedWallet();
        const first = yield* wallet.start;
        yield* first.leave;
        const second = yield* wallet.start;
        yield* wallet.answer(Effect.succeed(hashAnswer));
        yield* second.reach("Completed");

        expect(wallet.executions).toHaveLength(1);
        expect(wallet.submitted).toEqual(["flow"]);
      })
  );

  it.effect(
    "both end when the user declines, and only a Retry asks again",
    () =>
      Effect.gen(function* () {
        const wallet = yield* sharedWallet();
        const first = yield* wallet.start;
        const second = yield* wallet.start;
        yield* wallet.answer(
          Effect.fail(
            new WalletRequestCancelledError({ operation: "transaction" })
          )
        );
        for (const execution of [first, second]) {
          expect(yield* execution.reach("SignFailed")).toMatchObject({
            failure: { _tag: "Cancelled" },
            retryable: true,
          });
        }
        expect(wallet.executions).toHaveLength(1);

        yield* wallet.answer(Effect.succeed(hashAnswer));
        yield* second.retry;
        yield* second.reach("Completed");
        expect(wallet.executions).toHaveLength(2);
      })
  );

  it.effect(
    "stay two confirmations to the wallet once the second joined the first",
    () =>
      Effect.gen(function* () {
        const wallet = yield* sharedWallet();
        const first = yield* wallet.start;
        yield* first.leave;
        const second = yield* wallet.start;
        const failed = Effect.fail(
          new WalletSigningError({ cause: null, operation: "transaction" })
        );
        yield* wallet.answer(failed);
        yield* second.reach("SignFailed");
        yield* wallet.answer(Effect.succeed(hashAnswer));
        yield* second.retry;
        yield* second.reach("Completed");

        const [asked, retried] = wallet.executions;
        expect(wallet.executions).toHaveLength(2);
        expect(retried).not.toBe(asked);
      })
  );

  it.effect(
    "use a hash that is still being registered instead of asking again",
    () =>
      Effect.gen(function* () {
        let reads = 0;
        const wallet = yield* sharedWallet({
          getTransactionStatus: () =>
            Effect.suspend(() =>
              recordedAs(++reads === 1 ? "CREATED" : "CONFIRMED")
            ),
          submitTransactionHashInBackground: () => Effect.never,
        });
        const first = yield* wallet.start;
        yield* first.leave;
        yield* wallet.answer(Effect.succeed(hashAnswer));
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        const second = yield* wallet.start;
        yield* second.reach("Completed");

        expect(wallet.executions).toHaveLength(1);
        expect(wallet.submitted).toEqual(["flow"]);
      })
  );

  const settle = Effect.repeat(Effect.yieldNow, { times: 40 });
  const recordedAs = (status: string, overrides: object = {}) =>
    Effect.succeed({
      explorerUrl: null,
      external: null,
      hash: null,
      status,
      ...overrides,
    } as never);

  describe.each([
    ["a payload Yield submits", "Yield", false],
    ["a hash Yield records", "Yield", true],
    ["a payload Borrow submits", "Borrow", false],
  ] as const)("holding %s", (_, kind, broadcasts) => {
    const answer = Effect.succeed(
      broadcasts
        ? hashAnswer
        : ({ broadcasted: false, signedTx: signedPayload } as const)
    );

    /** Two Executions whose wallet answered; `respond` ends each submission. */
    const submitting = Effect.gen(function* () {
      const responses = yield* Queue.unbounded<"accepted" | "lost">();
      let submissions = 0;
      let recorded = false;
      const submit = () =>
        Effect.suspend(() => {
          submissions += 1;
          return Queue.take(responses);
        }).pipe(
          Effect.flatMap((response) =>
            response === "lost" || recorded
              ? Effect.fail(
                  new ApiRequestError({
                    cause: null,
                    failure:
                      response === "lost"
                        ? { _tag: "Unreachable" }
                        : { _tag: "ErrorStatus", body: null, status: 400 },
                    operation: "submit",
                  })
                )
              : Effect.sync(() => {
                  recorded = true;
                  return {
                    explorerUrl: null,
                    hash: transactionHash,
                    link: null,
                    status: "BROADCASTED",
                    transactionHash,
                  } as never;
                })
          )
        );
      const wallet = yield* sharedWallet(
        {
          getTransactionStatus: () =>
            Effect.suspend(() =>
              recordedAs(recorded ? "CONFIRMED" : "CREATED")
            ),
          submitSignedTransaction: submit,
          submitTransactionHash: submit,
        },
        kind === "Borrow"
          ? {
              getAction: () =>
                Effect.sync(() =>
                  borrowAction({
                    status: recorded ? "SUCCESS" : "CREATED",
                  })
                ),
              submitTransaction: submit,
            }
          : undefined
      );
      const first = yield* wallet.start;
      const second = yield* wallet.start;
      yield* wallet.answer(answer);
      yield* settle;
      return {
        first,
        respond: (response: "accepted" | "lost") =>
          Queue.offer(responses, response).pipe(Effect.andThen(settle)),
        second,
        submissions: () => submissions,
        wallet,
      } as const;
    });

    it.effect("submit it once, and both confirm it", () =>
      Effect.gen(function* () {
        const { first, respond, second, submissions } = yield* submitting;
        yield* respond("accepted");
        yield* respond("accepted");

        for (const execution of [first, second]) {
          yield* execution.reach("Completed");
        }
        expect(submissions()).toBe(1);
      })
    );

    it.effect("confirm it though the first left while it was submitted", () =>
      Effect.gen(function* () {
        const { first, respond, second, submissions } = yield* submitting;
        yield* first.leave;
        yield* respond("accepted");
        yield* respond("accepted");

        yield* second.reach("Completed");
        expect(submissions()).toBe(1);
      })
    );

    it.effect("both learn that it failed, and share the next attempt", () =>
      Effect.gen(function* () {
        const { first, respond, second, submissions, wallet } =
          yield* submitting;
        yield* respond("lost");
        for (const execution of [first, second]) {
          expect(yield* execution.reach("SubmissionFailed")).toMatchObject({
            retryable: true,
          });
        }
        expect(submissions()).toBe(1);

        yield* first.retry;
        yield* second.retry;
        yield* settle;
        yield* respond("accepted");
        yield* respond("accepted");
        for (const execution of [first, second]) {
          yield* execution.reach("Completed");
        }
        expect(submissions()).toBe(2);
        expect(wallet.executions).toHaveLength(1);
      })
    );
  });

  it.effect("give their answer to a later one once the API holds it", () =>
    Effect.gen(function* () {
      const wallet = yield* sharedWallet();
      const first = yield* wallet.start;
      yield* wallet.answer(Effect.succeed(hashAnswer));
      yield* first.reach("Completed");
      yield* first.leave;
      const later = yield* wallet.start;
      yield* later.reach("Completed");
      expect(wallet.executions).toHaveLength(1);
      expect(wallet.submitted).toEqual(["flow"]);
    })
  );

  it.effect("give a later one the hash the background registered", () =>
    Effect.gen(function* () {
      const wallet = yield* sharedWallet();
      yield* (yield* wallet.start).leave;
      yield* wallet.answer(Effect.succeed(hashAnswer));
      yield* settle;
      expect(wallet.submitted).toEqual(["background"]);
      yield* (yield* wallet.start).reach("Completed");
      expect(wallet.executions).toHaveLength(1);
      expect(wallet.submitted).toEqual(["background"]);
    })
  );

  /** An Execution over an answer left behind, that the background can't register. */
  const comeBack = Effect.fn("test.comeBack")(function* (
    answer: WalletTransactionResult,
    status: ReturnType<typeof recordedAs>
  ) {
    const wallet = yield* sharedWallet({
      getTransactionStatus: () => status,
      reportExternalTransaction: () => Effect.never,
      submitTransactionHashInBackground: () => Effect.never,
    });
    yield* (yield* wallet.start).leave;
    yield* wallet.answer(Effect.succeed(answer));
    yield* settle;
    return { execution: yield* wallet.start, wallet } as const;
  });

  it.effect("confirm a hash left behind that the API recorded meanwhile", () =>
    Effect.gen(function* () {
      const { execution, wallet } = yield* comeBack(
        hashAnswer,
        recordedAs("CONFIRMED", { hash: transactionHash })
      );
      yield* execution.reach("Completed");
      expect(wallet.executions).toHaveLength(1);
      expect(wallet.submitted).toEqual([]);
    })
  );

  it.effect("end with a hash left behind whose transaction the API ended", () =>
    Effect.gen(function* () {
      const { execution, wallet } = yield* comeBack(
        hashAnswer,
        recordedAs("FAILED", { error: "out of gas" })
      );
      expect(yield* execution.reach("SubmissionFailed")).toMatchObject({
        failure: { _tag: "SubmissionEnded" },
        retryable: false,
      });
      expect(wallet.executions).toHaveLength(1);
      expect(wallet.submitted).toEqual([]);
    })
  );

  it.effect("await a request left behind that Yield already holds", () =>
    Effect.gen(function* () {
      const { execution, wallet } = yield* comeBack(
        { externalId: "host-request" } as never,
        recordedAs("CREATED", {
          external: { _tag: "Pending", id: "host-request" },
        })
      );
      const { transactions } = yield* execution.reach("AwaitingExternal");
      expect(transactions[0]?.external?.registered).toBe(true);
      expect(wallet.executions).toHaveLength(1);
    })
  );

  it.effect(
    "register a request left behind while the background still tries to, never asking the wallet again",
    () =>
      Effect.gen(function* () {
        let reports = 0;
        let offline = true;
        const pending = { _tag: "Pending", id: "host-request" };
        const wallet = yield* sharedWallet({
          getTransactionStatus: () => recordedAs("CREATED"),
          reportExternalTransaction: () =>
            Effect.suspend(() => {
              reports += 1;
              return offline
                ? Effect.fail(
                    new ApiRequestError({
                      cause: null,
                      failure: { _tag: "Unreachable" },
                      operation: "report-external",
                    })
                  )
                : recordedAs("CREATED", { external: pending });
            }),
        });
        yield* (yield* wallet.start).leave;
        yield* wallet.answer(
          Effect.succeed({ externalId: "host-request" } as never)
        );
        yield* settle;
        yield* TestClock.adjust("1 minute");
        expect(reports).toBe(6);

        offline = false;
        const { transactions } = yield* (yield* wallet.start).reach(
          "AwaitingExternal"
        );
        expect(transactions[0]?.external?.registered).toBe(true);
        expect(reports).toBe(7);
        expect(wallet.executions).toHaveLength(1);
      })
  );

  it.effect("end with a request left behind that its host ended", () =>
    Effect.gen(function* () {
      const { execution, wallet } = yield* comeBack(
        { externalId: "host-request" } as never,
        recordedAs("CREATED", {
          external: {
            _tag: "Ended",
            id: "host-request",
            outcome: "REJECTED",
          },
        })
      );
      expect(yield* execution.reach("ExternalEnded")).toMatchObject({
        failure: { _tag: "ExternalRequestEnded", outcome: "REJECTED" },
        leaveGuarded: false,
        retryable: false,
      });
      expect(wallet.executions).toHaveLength(1);
    })
  );

  it.effect("refresh Activity once a hash left behind is registered", () =>
    Effect.gen(function* () {
      const registering = yield* Deferred.make<void>();
      const wallet = yield* sharedWallet({
        submitTransactionHashInBackground: () =>
          Deferred.await(registering).pipe(
            Effect.as({ hash: transactionHash } as never)
          ),
      });
      yield* (yield* wallet.start).leave;
      yield* wallet.answer(Effect.succeed(hashAnswer));
      yield* Effect.repeat(Effect.yieldNow, { times: 20 });
      const refreshed = {
        _tag: "TransactionWorkflowResourcesChanged",
        owner: walletScopeOwnerKey(yieldWalletScope),
        workflowKind: "Yield",
      };
      expect(yield* wallet.events).not.toContainEqual(refreshed);

      yield* Deferred.succeed(registering, undefined);
      yield* Effect.repeat(Effect.yieldNow, { times: 20 });
      expect((yield* wallet.events).at(-1)).toEqual(refreshed);
    })
  );

  it.effect("refuse to join for a wallet that is no longer the owner's", () =>
    Effect.gen(function* () {
      const wallet = yield* sharedWallet();
      yield* (yield* wallet.start).leave;
      yield* wallet.setWalletState(
        makeConnectedWalletState(
          new WalletScopeKey({ address: otherAddress, network: "ethereum" })
        )
      );
      const second = yield* wallet.start;

      expect((yield* second.reach("SignFailed")).failure).toEqual({
        _tag: "WalletUnavailable",
        detail: "account-changed",
      });
      expect(wallet.executions).toHaveLength(1);
    })
  );

  describe("with a proposal a Safe's owners have yet to approve", () => {
    const proposal = Effect.fail(new WalletProposalPendingError());
    const waiting = {
      failure: null,
      leaveGuarded: true,
      retryable: true,
      sent: true,
      walletRequest: "proposed",
    };
    /** An Execution whose wallet stopped looking while the owners decide. */
    const propose = Effect.gen(function* () {
      const wallet = yield* sharedWallet();
      const execution = yield* wallet.start;
      yield* wallet.answer(proposal);
      const stopped = yield* execution.reach("SignFailed");
      return { execution, stopped, wallet } as const;
    });

    it.effect("count it as sent, and follow it on Retry", () =>
      Effect.gen(function* () {
        const { execution, stopped, wallet } = yield* propose;
        expect(stopped).toMatchObject(waiting);
        // Nothing was signed, and no signature failed.
        expect(yield* wallet.tracked).toEqual([]);

        yield* execution.retry;
        yield* wallet.answer(Effect.succeed(hashAnswer));
        const { transactions } = yield* execution.reach("Completed");
        expect(transactions[0]?.hash).toBe(transactionHash);

        const [asked, followed] = wallet.executions;
        expect(wallet.executions).toHaveLength(2);
        expect(followed).toBe(asked);
      })
    );

    it.effect("follow it from the next one once the first left", () =>
      Effect.gen(function* () {
        const { execution, wallet } = yield* propose;
        yield* execution.leave;
        const next = yield* wallet.start;
        yield* wallet.answer(Effect.succeed(hashAnswer));
        yield* next.reach("Completed");

        expect(wallet.executions).toHaveLength(2);
      })
    );

    // A Safe proposes a rejected transaction again only for an Execution that
    // did not make the proposal.
    it.effect("ask as the next one once the owners rejected it", () =>
      Effect.gen(function* () {
        const { execution, wallet } = yield* propose;
        yield* execution.leave;
        const next = yield* wallet.start;
        yield* wallet.answer(
          Effect.fail(
            new WalletSigningError({ cause: null, operation: "transaction" })
          )
        );
        yield* settle;
        expect(yield* next.reach("SignFailed")).toMatchObject({
          failure: { _tag: "WalletFailed" },
          sent: false,
        });

        yield* next.retry;
        yield* wallet.answer(Effect.succeed(hashAnswer));
        yield* next.reach("Completed");

        const [proposed, followed, retried] = wallet.executions;
        expect(wallet.executions).toHaveLength(3);
        expect(followed).not.toBe(proposed);
        expect(retried).toBe(followed);
      })
    );

    it.effect("still count it as sent when the wallet is away on Retry", () =>
      Effect.gen(function* () {
        const { execution, wallet } = yield* propose;
        yield* wallet.setWalletState(
          makeConnectedWalletState(
            new WalletScopeKey({ address: otherAddress, network: "ethereum" })
          )
        );
        yield* execution.retry;
        yield* settle;

        expect(yield* execution.reach("SignFailed")).toMatchObject({
          ...waiting,
          failure: { _tag: "WalletUnavailable", detail: "account-changed" },
        });
        expect(wallet.executions).toHaveLength(1);
      })
    );

    it.effect("no longer count it as sent once the Safe refused it", () =>
      Effect.gen(function* () {
        const { execution, wallet } = yield* propose;
        yield* execution.retry;
        yield* wallet.answer(
          Effect.fail(
            new WalletSigningError({ cause: null, operation: "transaction" })
          )
        );
        yield* settle;

        expect(yield* execution.reach("SignFailed")).toMatchObject({
          failure: { _tag: "WalletFailed" },
          leaveGuarded: false,
          sent: false,
          walletRequest: null,
        });
      })
    );
  });

  it.effect("both await a transaction the host accepted for later", () =>
    Effect.gen(function* () {
      const registered: Array<string> = [];
      const wallet = yield* sharedWallet({
        reportExternalTransaction: ({ externalId }) =>
          Effect.sync(() => registered.push(externalId)).pipe(
            Effect.andThen(Effect.never)
          ),
      });
      const first = yield* wallet.start;
      const second = yield* wallet.start;
      yield* wallet.answer(Effect.succeed({ externalId: "host-request" }));

      for (const execution of [first, second]) {
        expect(
          (yield* execution.reach("Submitting")).transactions[0]?.external
        ).toEqual({ progress: null, registered: false });
      }
      expect(wallet.executions).toHaveLength(1);
      expect(new Set(registered)).toEqual(new Set(["host-request"]));
    })
  );
});

describe("Retry after a failed submission", () => {
  type Kind = "Borrow" | "Yield";
  /** What the API says of the transaction when it is read; null when it can't be. */
  type Recorded = ActionTransaction["status"] | null;
  const lost = new ApiRequestError({
    cause: new Error("response lost"),
    failure: { _tag: "Unreachable" },
    operation: "submit",
  });
  const refused = new ApiRequestError({
    cause: new Error("invalid payload"),
    failure: { _tag: "ErrorStatus", body: null, status: 400 },
    operation: "submit",
  });
  const unauthorized = new ApiRequestError({
    cause: new Error("bad key"),
    failure: { _tag: "ErrorStatus", body: null, status: 401 },
    operation: "submit",
  });

  /**
   * One transaction whose first submission ends in `failure`; every read
   * answers the next of `recorded`, and what the API accepted confirms.
   */
  const failSubmission = Effect.fn("test.failSubmission")(function* ({
    broadcasts = false,
    failure,
    kind,
    recorded,
  }: {
    readonly broadcasts?: boolean;
    readonly failure: ApiRequestError;
    readonly kind: Kind;
    readonly recorded: ReadonlyArray<Recorded>;
  }) {
    const submitted: Array<string> = [];
    const presented: Array<boolean> = [];
    const reads = [...recorded];
    let signed = 0;
    const submit = (value: string | undefined) =>
      Effect.suspend(() =>
        submitted.push(String(value)) === 1
          ? Effect.fail(failure)
          : Effect.succeed({
              explorerUrl: null,
              link: null,
              hash: null,
              transactionHash: null,
              status: "BROADCASTED",
            } as never)
      );
    const read = (options?: { readonly background: boolean }) =>
      Effect.suspend(() => {
        const status = reads.length > 0 ? reads.shift() : "CONFIRMED";
        presented.push(options?.background !== true);
        return status ? Effect.succeed(status) : Effect.fail(lost);
      });
    const machine = yield* makeWorkflowFromService({
      capabilities: makeCapabilities({
        borrow: {
          getAction: (_, options) =>
            read(options).pipe(
              Effect.map((status) =>
                borrowAction({
                  status: "PROCESSING",
                  transactions: [borrowTransaction("tx", { status })],
                })
              )
            ),
          submitTransaction: ({ command }) =>
            submit(command.signedPayload ?? command.transactionHash),
        },
        initialWalletState: makeConnectedWalletState(
          kind === "Borrow" ? borrowWalletScope : yieldWalletScope
        ),
        wallet: {
          signTransaction: () =>
            Effect.sync(() => {
              signed += 1;
              return broadcasts
                ? { broadcasted: true, signedTx: transactionHash }
                : {
                    broadcasted: false,
                    signedTx: SignedTransactionPayload.make(`0x0${signed}`),
                  };
            }),
        },
        yieldOperations: {
          getTransactionStatus: (_, options) =>
            read(options).pipe(
              Effect.map((status) => ({
                ...(status === "FAILED" ? { error: "out of gas" } : {}),
                explorerUrl: "https://explorer.test/tx",
                external: null,
                hash: status === "BROADCASTED" ? transactionHash : null,
                status,
              }))
            ),
          submitSignedTransaction: ({ payload }) =>
            submit(payload.signedTransaction),
          submitTransactionHash: ({ payload }) => submit(payload.hash),
        },
      }),
      key:
        kind === "Borrow"
          ? new BorrowTransactionWorkflowInput({
              action: borrowAction({ transactions: [borrowTransaction("tx")] }),
              walletScope: borrowWalletScope,
            })
          : new YieldTransactionWorkflowInput({
              actionMeta,
              transactions: [yieldTransaction("tx")],
              walletScope: yieldWalletScope,
              yieldId,
            }),
    });
    let last: TransactionWorkflowState | null = null;
    const next = (tag: "Completed" | "SubmissionFailed") =>
      machine.states.pipe(
        Stream.filter((state) => state._tag === tag && state !== last),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
        Effect.tap((state) => Effect.sync(() => (last = state))),
        Effect.map(projectTransactionExecution)
      );
    return {
      failed: next("SubmissionFailed"),
      completed: next("Completed"),
      presented,
      retry: machine.dispatch({ _tag: "Retry" }),
      signatures: () => signed,
      submitted,
    } as const;
  });

  const kinds = ["Yield", "Borrow"] as const;

  it.effect.each(
    kinds.flatMap((kind) =>
      (["BROADCASTED", "CONFIRMED", "SKIPPED"] as const).map(
        (status) => [kind, status] as const
      )
    )
  )("confirms a %s transaction the API recorded as %s", ([kind, status]) =>
    Effect.gen(function* () {
      const flow = yield* failSubmission({
        failure: lost,
        kind,
        recorded: [status],
      });
      const failed = yield* flow.failed;
      expect(failed).toMatchObject({
        failure: { _tag: "OutcomeUnknown" },
        retryable: true,
        // It may be on its way: leaving is no longer cancelling.
        sent: true,
      });

      yield* flow.retry;
      const completed = yield* flow.completed;
      expect(completed.transactions[0]?.sent).toBe(true);
      expect(flow.submitted).toEqual(["0x01"]);
      expect(flow.signatures()).toBe(1);
    })
  );

  it.effect.each(kinds)(
    "submits the same %s payload while the API has not touched it",
    (kind) =>
      Effect.gen(function* () {
        const flow = yield* failSubmission({
          failure: lost,
          kind,
          recorded: ["CREATED"],
        });
        yield* flow.failed;
        yield* flow.retry;
        yield* flow.completed;

        expect(flow.submitted).toEqual(["0x01", "0x01"]);
        expect(flow.signatures()).toBe(1);
      })
  );

  it.effect.each(kinds)(
    "asks the wallet to sign again a %s payload the API refused, once it says it can take one",
    (kind) =>
      Effect.gen(function* () {
        const flow = yield* failSubmission({
          failure: refused,
          kind,
          recorded: [null, "CREATED"],
        });
        yield* flow.failed;
        yield* flow.retry;
        // The API can't be read yet: nothing is signed or sent meanwhile.
        expect((yield* flow.failed).failure).toEqual({
          _tag: "OutcomeUnknown",
        });
        expect(flow.signatures()).toBe(1);

        yield* flow.retry;
        yield* flow.completed;
        expect(flow.submitted).toEqual(["0x01", "0x02"]);
      })
  );

  it.effect.each(kinds)(
    "never signs again a %s transaction the wallet broadcast",
    (kind) =>
      Effect.gen(function* () {
        const flow = yield* failSubmission({
          broadcasts: true,
          failure: refused,
          kind,
          recorded: ["CREATED"],
        });
        expect((yield* flow.failed).failure).toEqual({
          _tag: "OutcomeUnknown",
        });
        yield* flow.retry;
        yield* flow.completed;

        expect(flow.submitted).toEqual([transactionHash, transactionHash]);
        expect(flow.signatures()).toBe(1);
      })
  );

  it.effect.each(kinds)(
    "ends a %s transaction that failed for good, without Retry",
    (kind) =>
      Effect.gen(function* () {
        const flow = yield* failSubmission({
          failure: lost,
          kind,
          recorded: ["FAILED"],
        });
        yield* flow.failed;
        yield* flow.retry;
        expect(yield* flow.failed).toMatchObject({
          failure: {
            _tag: "SubmissionEnded",
            reason: kind === "Yield" ? "out of gas" : null,
          },
          leaveGuarded: false,
          retryable: false,
          sent: false,
        });

        yield* flow.retry;
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        expect(flow.submitted).toEqual(["0x01"]);
        expect(flow.signatures()).toBe(1);
      })
  );

  it.effect.each(kinds)(
    "says the outcome of a %s transaction is unknown until the API can tell",
    (kind) =>
      Effect.gen(function* () {
        const flow = yield* failSubmission({
          failure: lost,
          kind,
          // SIGNED: the API holds the payload, but not yet what became of it.
          recorded: [null, "SIGNED", "BROADCASTED"],
        });
        yield* flow.failed;
        for (let retries = 0; retries < 2; retries += 1) {
          yield* flow.retry;
          expect(yield* flow.failed).toMatchObject({
            failure: { _tag: "OutcomeUnknown" },
            leaveGuarded: true,
            retryable: true,
            sent: true,
          });
        }
        yield* flow.retry;
        yield* flow.completed;

        expect(flow.submitted).toEqual(["0x01"]);
        expect(flow.signatures()).toBe(1);
        // Steps says so itself: no read opens the error dialog.
        expect(flow.presented.slice(0, 3)).toEqual([false, false, false]);
      })
  );

  it.effect.each(kinds)(
    "says a %s payload the API never took couldn't be sent",
    (kind) =>
      Effect.gen(function* () {
        const flow = yield* failSubmission({
          failure: unauthorized,
          kind,
          recorded: ["CREATED"],
        });
        expect(yield* flow.failed).toMatchObject({
          failure: { _tag: "NotSent" },
          sent: false,
        });
        yield* flow.retry;
        yield* flow.completed;
        expect(flow.submitted).toEqual(["0x01", "0x01"]);
      })
  );
});

describe("a first step that expires during Steps", () => {
  const expiring = yieldTransaction("expiring", {
    // The test clock starts at the epoch.
    expiresAt: DateTime.makeUnsafe(Duration.toMillis("5 minutes")),
  });
  const decline = new WalletRequestCancelledError({ operation: "transaction" });
  const cancelled = Effect.fail(decline);
  const signedAnswer = Effect.succeed({
    broadcasted: false as const,
    signedTx: signedPayload,
  });

  const startExpiring = Effect.fn("test.startExpiring")(function* (
    capabilities: WorkflowTestCapabilityOverrides
  ) {
    const machine = yield* makeWorkflowFromService({
      capabilities: makeCapabilities(capabilities),
      key: new YieldTransactionWorkflowInput({
        actionMeta,
        transactions: [expiring],
        walletScope: yieldWalletScope,
        yieldId,
      }),
    });
    const failed = (tag: "SignFailed" | "SubmissionFailed", failure: string) =>
      machine.states.pipe(
        Stream.filter(({ _tag }) => _tag === tag),
        Stream.map(projectTransactionExecution),
        Stream.filter((execution) => execution.failure?._tag === failure),
        Stream.runHead,
        Effect.map(Option.getOrThrow)
      );
    const reach = (tag: TransactionWorkflowState["_tag"]) =>
      machine.states.pipe(
        Stream.filter(({ _tag }) => _tag === tag),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
        Effect.map(projectTransactionExecution)
      );
    return {
      failed,
      reach,
      retry: machine.dispatch({ _tag: "Retry" }),
    } as const;
  });

  it.effect("is still followed once proposed to a Safe before it expired", () =>
    Effect.gen(function* () {
      let asked = 0;
      const flow = yield* startExpiring({
        wallet: {
          signTransaction: () =>
            Effect.suspend(
              (): Effect.Effect<
                WalletTransactionResult,
                WalletProposalPendingError
              > =>
                ++asked === 1
                  ? Effect.sleep("14 minutes").pipe(
                      Effect.andThen(
                        Effect.fail(new WalletProposalPendingError())
                      )
                    )
                  : Effect.succeed({
                      broadcasted: true,
                      signedTx: transactionHash,
                    })
            ),
        },
      });
      yield* Effect.repeat(Effect.yieldNow, { times: 40 });
      yield* TestClock.adjust("14 minutes");
      expect(yield* flow.reach("SignFailed")).toMatchObject({
        failure: null,
        retryable: true,
        sent: true,
        walletRequest: "proposed",
      });

      yield* flow.retry;
      expect((yield* flow.reach("Completed")).transactions[0]?.hash).toBe(
        transactionHash
      );
      expect(asked).toBe(2);
    })
  );

  it.effect("is not signed again by Retry", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(() => cancelled);
      const flow = yield* startExpiring({ wallet: { signTransaction } });
      expect((yield* flow.failed("SignFailed", "Cancelled")).retryable).toBe(
        true
      );

      yield* TestClock.adjust("5 minutes");
      yield* flow.retry;
      const expired = yield* flow.failed("SignFailed", "NextStepExpired");
      expect(expired.retryable).toBe(false);
      expect(signTransaction).toHaveBeenCalledOnce();
    })
  );

  const walletFailure = new WalletSigningError({
    cause: null,
    operation: "transaction",
  });
  it.effect.each([
    ["the wallet fails", walletFailure, { _tag: "NextStepExpired" }],
    // A decline is never a failure, whatever else happened meanwhile.
    ["the user declines", decline, { _tag: "Cancelled", expired: true }],
  ] as const)(
    "offers no Retry when %s after it expired",
    ([, reply, failure]) =>
      Effect.gen(function* () {
        const answer = yield* Deferred.make<void>();
        const flow = yield* startExpiring({
          wallet: {
            signTransaction: () =>
              Deferred.await(answer).pipe(
                Effect.andThen(
                  Effect.fail<WalletRequestCancelledError | WalletSigningError>(
                    reply
                  )
                )
              ),
          },
        });
        yield* TestClock.adjust("5 minutes");
        yield* Deferred.succeed(answer, undefined);

        const expired = yield* flow.failed("SignFailed", failure._tag);
        expect(expired).toMatchObject({ failure, retryable: false });
      })
  );

  it.effect("is not submitted when the wallet signs it too late", () =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<void>();
      const submit = vi.fn(() => Effect.die("submitted an expired payload"));
      const flow = yield* startExpiring({
        wallet: {
          signTransaction: () =>
            Deferred.await(answer).pipe(Effect.andThen(signedAnswer)),
        },
        yieldOperations: { submitSignedTransaction: submit },
      });
      yield* TestClock.adjust("5 minutes");
      yield* Deferred.succeed(answer, undefined);

      const expired = yield* flow.failed("SignFailed", "NextStepExpired");
      expect(expired).toMatchObject({ retryable: false, sent: false });
      expect(submit).not.toHaveBeenCalled();
    })
  );

  it.effect("keeps the hash of a broadcast that answers too late", () =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<void>();
      const submitted = yield* Deferred.make<string>();
      yield* startExpiring({
        wallet: {
          signTransaction: () =>
            Deferred.await(answer).pipe(
              Effect.as({
                broadcasted: true as const,
                signedTx: transactionHash,
              })
            ),
        },
        yieldOperations: {
          submitTransactionHash: ({ payload }) =>
            Deferred.succeed(submitted, payload.hash).pipe(
              Effect.andThen(Effect.never)
            ),
        },
      });
      yield* TestClock.adjust("5 minutes");
      yield* Deferred.succeed(answer, undefined);

      expect(yield* Deferred.await(submitted)).toBe(transactionHash);
    })
  );

  it.effect("is not submitted again once the API never got it", () =>
    Effect.gen(function* () {
      const submit = vi.fn(() =>
        Effect.fail(
          new ApiRequestError({
            cause: new Error("offline"),
            failure: { _tag: "Unreachable" },
            operation: "submit",
          })
        )
      );
      const flow = yield* startExpiring({
        wallet: { signTransaction: () => signedAnswer },
        yieldOperations: {
          getTransactionStatus: () =>
            Effect.succeed({
              explorerUrl: null,
              external: null,
              hash: null,
              status: "CREATED",
            }),
          submitSignedTransaction: submit,
        },
      });
      yield* flow.failed("SubmissionFailed", "OutcomeUnknown");
      yield* TestClock.adjust("5 minutes");
      yield* flow.retry;

      const expired = yield* flow.failed("SignFailed", "NextStepExpired");
      expect(expired).toMatchObject({ retryable: false, sent: false });
      expect(submit).toHaveBeenCalledOnce();
    })
  );
});

describe("a payload the API stored but may never have broadcast", () => {
  it.effect("is only checked until it expires, then ends without Retry", () =>
    Effect.gen(function* () {
      const submit = vi.fn(() =>
        Effect.fail(
          new ApiRequestError({
            cause: new Error("response lost"),
            failure: { _tag: "Unreachable" },
            operation: "submit",
          })
        )
      );
      const signTransaction = vi.fn(() =>
        Effect.succeed({ broadcasted: false as const, signedTx: signedPayload })
      );
      const machine = yield* makeWorkflowFromService({
        capabilities: makeCapabilities({
          wallet: { signTransaction },
          yieldOperations: {
            getTransactionStatus: () =>
              Effect.succeed({
                explorerUrl: null,
                external: null,
                hash: null,
                status: "SIGNED",
              }),
            submitSignedTransaction: submit,
          },
        }),
        key: new YieldTransactionWorkflowInput({
          actionMeta,
          transactions: [
            yieldTransaction("stored", {
              // The test clock starts at the epoch.
              unsignedTransaction: { raw_data: { expiration: 300_000 } },
            }),
          ],
          walletScope: yieldWalletScope,
          yieldId,
        }),
      });
      let last: TransactionWorkflowState | null = null;
      const failed = machine.states.pipe(
        Stream.filter(
          (state) => state._tag === "SubmissionFailed" && state !== last
        ),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
        Effect.tap((state) => Effect.sync(() => (last = state))),
        Effect.map(projectTransactionExecution)
      );
      yield* failed;
      yield* TestClock.adjust("299 seconds");
      yield* machine.dispatch({ _tag: "Retry" });
      expect(yield* failed).toMatchObject({
        failure: { _tag: "OutcomeUnknown" },
        retryable: true,
      });

      yield* TestClock.adjust("1 second");
      yield* machine.dispatch({ _tag: "Retry" });
      expect(yield* failed).toMatchObject({
        failure: { _tag: "SubmissionExpired" },
        leaveGuarded: false,
        retryable: false,
        // It may have gone through before it expired.
        sent: true,
      });
      expect(submit).toHaveBeenCalledOnce();
      expect(signTransaction).toHaveBeenCalledOnce();
    })
  );
});

describe("a payload dated by the server, on a device whose clock is ten minutes fast", () => {
  /** Lasts five minutes from its creation, when the device's clock is at ten. */
  const tron = (id: string, stepIndex: number) =>
    yieldTransaction(id, {
      createdAt: DateTime.makeUnsafe(0),
      stepIndex,
      unsignedTransaction: { raw_data: { expiration: 300_000 } },
    });
  const approval = yieldTransaction("approval", { status: "CONFIRMED" });

  it.effect.each([
    ["first", [tron("tron", 0)]],
    ["later", [approval, tron("tron", 1)]],
  ] as const)(
    "is signed as a %s step for as long as it lasts",
    ([, transactions]) =>
      Effect.gen(function* () {
        yield* TestClock.adjust("10 minutes");
        const signTransaction = vi.fn(() =>
          Effect.fail(
            new WalletRequestCancelledError({ operation: "transaction" })
          )
        );
        const machine = yield* makeWorkflowFromService({
          capabilities: makeCapabilities({
            wallet: { signTransaction },
            yieldResources: {
              getActivityAction: () =>
                Effect.succeed(
                  Option.some(
                    yieldApiActionFixture({
                      address,
                      id: "yield-action-1",
                      status: "WAITING_FOR_NEXT",
                      transactions,
                      yieldId,
                    })
                  )
                ),
            },
          }),
          key: new YieldTransactionWorkflowInput({
            actionMeta,
            previewedAt: yield* DateTime.now,
            transactions,
            walletScope: yieldWalletScope,
            yieldId,
          }),
        });
        let last: TransactionWorkflowState | null = null;
        const failed = machine.states.pipe(
          Stream.filter(
            (state) => state._tag === "SignFailed" && state !== last
          ),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
          Effect.tap((state) => Effect.sync(() => (last = state))),
          Effect.map(projectTransactionExecution)
        );
        expect((yield* failed).failure).toEqual({
          _tag: "Cancelled",
          expired: false,
        });

        yield* TestClock.adjust("5 minutes");
        yield* machine.dispatch({ _tag: "Retry" });
        expect((yield* failed).failure).toEqual({ _tag: "NextStepExpired" });
        expect(signTransaction).toHaveBeenCalledOnce();
      })
  );
});

describe("a Solana step, whose payload does not date itself", () => {
  const solanaScope = new WalletScopeKey({ address, network: "solana" });
  const step = (overrides: Partial<ActionTransaction> = {}) =>
    yieldTransaction("solana-step", {
      createdAt: DateTime.makeUnsafe(0),
      network: "solana",
      stepIndex: 1,
      ...overrides,
    });
  /** An External Request ran it, so Yield checks the next step on every read. */
  const sentByHost = yieldTransaction("sent-by-host", {
    external: ExternalRequest.cases.Broadcast.make({ id: "host-request" }),
    network: "solana",
    status: "CONFIRMED",
  });
  const waiting = (transactions: ReadonlyArray<ActionTransaction>) =>
    yieldApiActionFixture({
      address,
      id: "yield-action-1",
      status: "WAITING_FOR_NEXT",
      transactions,
      yieldId,
    });
  const decline = () =>
    Effect.fail(new WalletRequestCancelledError({ operation: "transaction" }));

  const start = Effect.fn("test.startSolana")(function* ({
    status = "CREATED",
    transactions = [step()],
    ...capabilities
  }: WorkflowTestCapabilityOverrides & {
    readonly status?: "CREATED" | "WAITING_FOR_NEXT";
    readonly transactions?: ReadonlyArray<ActionTransaction>;
  }) {
    const machine = yield* makeWorkflowFromService({
      capabilities: makeCapabilities({
        ...capabilities,
        initialWalletState: makeConnectedWalletState(solanaScope),
      }),
      key: makeYieldTransactionWorkflowInput({
        action: { ...waiting(transactions), status },
        inputToken: undefined,
        previewedAt: status === "CREATED" ? DateTime.makeUnsafe(0) : null,
        providersDetails: [],
        walletScope: solanaScope,
      }),
    });
    let last: TransactionWorkflowState | null = null;
    const next = machine.states.pipe(
      Stream.filter(
        (state) =>
          state !== last &&
          (state._tag === "SignFailed" || state._tag === "SubmissionFailed")
      ),
      Stream.runHead,
      Effect.map(Option.getOrThrow),
      Effect.tap((state) => Effect.sync(() => (last = state))),
      Effect.map(projectTransactionExecution)
    );
    return { next, retry: machine.dispatch({ _tag: "Retry" }) } as const;
  });

  it.effect("is signed again only within a minute of its preview", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(decline);
      const flow = yield* start({ wallet: { signTransaction } });
      yield* flow.next;
      yield* TestClock.adjust("60 seconds");
      yield* flow.retry;
      expect(yield* flow.next).toMatchObject({
        failure: { _tag: "Cancelled", expired: false },
        retryable: true,
      });

      yield* TestClock.adjust("1 second");
      yield* flow.retry;
      expect(yield* flow.next).toMatchObject({
        failure: { _tag: "NextStepExpired" },
        retryable: false,
      });
      expect(signTransaction).toHaveBeenCalledTimes(2);
    })
  );

  it.effect("is not submitted again once its preview expired", () =>
    Effect.gen(function* () {
      const submit = vi.fn(() =>
        Effect.fail(
          new ApiRequestError({
            cause: new Error("offline"),
            failure: { _tag: "Unreachable" },
            operation: "submit",
          })
        )
      );
      const flow = yield* start({
        yieldOperations: {
          getTransactionStatus: () =>
            Effect.succeed({
              explorerUrl: null,
              external: null,
              hash: null,
              status: "CREATED",
            }),
          submitSignedTransaction: submit,
        },
      });
      yield* flow.next;
      yield* TestClock.adjust("61 seconds");
      yield* flow.retry;

      expect(yield* flow.next).toMatchObject({
        failure: { _tag: "NextStepExpired" },
        retryable: false,
      });
      expect(submit).toHaveBeenCalledOnce();
    })
  );

  it.effect(
    "is still checked two minutes after its preview expired, as one signed last may land that late",
    () =>
      Effect.gen(function* () {
        const answer = yield* Deferred.make<void>();
        const submit = vi.fn(() =>
          Effect.fail(
            new ApiRequestError({
              cause: new Error("response lost"),
              failure: { _tag: "Unreachable" },
              operation: "submit",
            })
          )
        );
        const flow = yield* start({
          wallet: {
            signTransaction: () =>
              Deferred.await(answer).pipe(
                Effect.as({ broadcasted: false, signedTx: signedPayload })
              ),
          },
          yieldOperations: {
            getTransactionStatus: () =>
              Effect.succeed({
                explorerUrl: null,
                external: null,
                hash: null,
                status: "SIGNED",
              }),
            submitSignedTransaction: submit,
          },
        });
        yield* Effect.repeat(Effect.yieldNow, { times: 40 });
        yield* TestClock.adjust("59 seconds");
        yield* Deferred.succeed(answer, undefined);
        yield* flow.next;

        for (const wait of ["2 seconds", "119 seconds"] as const) {
          yield* TestClock.adjust(wait);
          yield* flow.retry;
          expect(yield* flow.next).toMatchObject({
            failure: { _tag: "OutcomeUnknown" },
            leaveGuarded: true,
            retryable: true,
          });
        }
        yield* TestClock.adjust("1 second");
        yield* flow.retry;
        expect(yield* flow.next).toMatchObject({
          failure: { _tag: "SubmissionExpired" },
          leaveGuarded: false,
          retryable: false,
          sent: true,
        });
        expect(submit).toHaveBeenCalledOnce();
      })
  );

  it.effect("is not signed after a first step that outlasted the preview", () =>
    Effect.gen(function* () {
      const first = step({ id: "first" as never, stepIndex: 0 });
      const signTransaction = vi.fn(() =>
        Effect.succeed({
          broadcasted: false as const,
          signedTx: signedPayload,
        })
      );
      const flow = yield* start({
        transactions: [first, step()],
        wallet: { signTransaction },
        yieldOperations: {
          getTransactionStatus: () =>
            Effect.succeed({
              explorerUrl: null,
              external: null,
              hash: transactionHash,
              status: "CONFIRMED" as const,
            }).pipe(Effect.delay("61 seconds")),
        },
        yieldResources: {
          getActivityAction: () =>
            Effect.succeed(
              Option.some(waiting([{ ...first, status: "CONFIRMED" }, step()]))
            ),
        },
      });
      yield* Effect.repeat(Effect.yieldNow, { times: 40 });
      yield* TestClock.adjust("61 seconds");

      expect(yield* flow.next).toMatchObject({
        failure: { _tag: "NextStepExpired" },
        retryable: false,
      });
      expect(signTransaction).toHaveBeenCalledOnce();
    })
  );

  it.effect("is as old as its creation when an ordinary action continues", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(decline);
      yield* TestClock.adjust("61 seconds");
      const flow = yield* start({
        status: "WAITING_FOR_NEXT",
        wallet: { signTransaction },
        yieldResources: {
          getActivityAction: () =>
            Effect.succeed(Option.some(waiting([step()]))),
        },
      });

      expect(yield* flow.next).toMatchObject({
        failure: { _tag: "NextStepExpired" },
        retryable: false,
      });
      expect(signTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect("is not signed when reading it took longer than it lasts", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(decline);
      const flow = yield* start({
        status: "WAITING_FOR_NEXT",
        transactions: [sentByHost, step()],
        wallet: { signTransaction },
        yieldResources: {
          getActivityAction: () =>
            Effect.succeed(Option.some(waiting([sentByHost, step()]))).pipe(
              Effect.delay("61 seconds")
            ),
        },
      });
      yield* Effect.repeat(Effect.yieldNow, { times: 20 });
      yield* TestClock.adjust("61 seconds");

      expect(yield* flow.next).toMatchObject({
        failure: { _tag: "NextStepExpired" },
        retryable: false,
      });
      expect(signTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect("is as fresh as its last read once Yield checks it", () =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<void>();
      let asked = 0;
      const flow = yield* start({
        status: "WAITING_FOR_NEXT",
        transactions: [sentByHost, step()],
        wallet: {
          signTransaction: () =>
            ++asked === 1
              ? decline()
              : Deferred.await(answer).pipe(Effect.andThen(decline())),
        },
        yieldResources: {
          getActivityAction: () =>
            Effect.succeed(Option.some(waiting([sentByHost, step()]))),
        },
      });
      yield* flow.next;
      yield* TestClock.adjust("5 minutes");
      yield* flow.retry;
      yield* Effect.repeat(Effect.yieldNow, { times: 20 });
      expect(asked).toBe(2);

      yield* TestClock.adjust("61 seconds");
      yield* Deferred.succeed(answer, undefined);
      expect(yield* flow.next).toMatchObject({
        failure: { _tag: "Cancelled", expired: true },
        retryable: false,
      });
    })
  );

  describe("continued again while its prompt is open", () => {
    const later = new ApiRequestError({
      cause: new Error("offline"),
      failure: { _tag: "Unreachable" },
      operation: "submit",
    });

    /** The second of two continuations: the first left with the prompt open. */
    const continueTwice = Effect.fn("test.continueTwice")(function* () {
      const answers =
        yield* Queue.unbounded<
          Effect.Effect<WalletTransactionResult, WalletRequestCancelledError>
        >();
      const submit = vi.fn(() => Effect.fail(later));
      const action = waiting([sentByHost, step()]);
      const kit = yield* makeTransactionWorkflowTestKit(
        makeCapabilities({
          initialWalletState: makeConnectedWalletState(solanaScope),
          wallet: {
            signTransaction: () => Effect.flatten(Queue.take(answers)),
          },
          yieldOperations: {
            getTransactionStatus: () =>
              Effect.succeed({
                explorerUrl: null,
                external: null,
                hash: null,
                status: "CREATED",
              }),
            submitSignedTransaction: submit,
          },
          yieldResources: {
            getActivityAction: () => Effect.succeed(Option.some(action)),
          },
        })
      );
      const services = yield* Layer.build(kit.layer);
      const settle = Effect.repeat(Effect.yieldNow, { times: 40 });
      const open = Effect.gen(function* () {
        const scope = yield* Scope.make();
        const machine = yield* TransactionWorkflowService.use(({ make }) =>
          make(
            makeYieldTransactionWorkflowInput({
              action,
              inputToken: undefined,
              previewedAt: null,
              providersDetails: [],
              walletScope: solanaScope,
            })
          )
        ).pipe(Effect.provide(services), Scope.provide(scope));
        yield* settle;
        return { leave: Scope.close(scope, Exit.void), machine } as const;
      });
      yield* (yield* open).leave;
      const { machine } = yield* open;
      return {
        answer: (
          reply: Effect.Effect<
            WalletTransactionResult,
            WalletRequestCancelledError
          >
        ) => Queue.offer(answers, reply).pipe(Effect.andThen(settle)),
        reach: (tag: "SignFailed" | "SubmissionFailed") =>
          machine.states.pipe(
            Stream.filter(({ _tag }) => _tag === tag),
            Stream.runHead,
            Effect.map(Option.getOrThrow),
            Effect.map(projectTransactionExecution)
          ),
        retry: machine.dispatch({ _tag: "Retry" }),
        submit,
      } as const;
    });
    const signed = Effect.succeed({
      broadcasted: false as const,
      signedTx: signedPayload,
    });

    it.effect.each([
      ["signs", signed, { _tag: "NextStepExpired" }],
      ["declines", decline(), { _tag: "Cancelled", expired: true }],
    ] as const)(
      "is as old as that prompt when the user %s",
      ([, reply, failure]) =>
        Effect.gen(function* () {
          const flow = yield* continueTwice();
          yield* TestClock.adjust("61 seconds");
          yield* flow.answer(reply);

          expect(yield* flow.reach("SignFailed")).toMatchObject({
            failure,
            retryable: false,
          });
          expect(flow.submit).not.toHaveBeenCalled();
        })
    );

    it.effect("is not submitted again once that prompt's preview expired", () =>
      Effect.gen(function* () {
        const flow = yield* continueTwice();
        yield* flow.answer(signed);
        yield* flow.reach("SubmissionFailed");
        yield* TestClock.adjust("61 seconds");
        yield* flow.retry;
        // It reads the step again and asks for a new signature instead.
        yield* flow.answer(decline());

        expect(yield* flow.reach("SignFailed")).toMatchObject({
          failure: { _tag: "Cancelled", expired: false },
        });
        expect(flow.submit).toHaveBeenCalledOnce();
      })
    );
  });
});

describe("a transaction the wallet may have sent without answering", () => {
  it.effect("is never asked for again, by Retry or another Execution", () =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<void>();
      const signTransaction = vi.fn(() =>
        Deferred.await(answer).pipe(
          Effect.andThen(
            Effect.fail(new WalletOutcomeUnknownError({ cause: null }))
          )
        )
      );
      const kit = yield* makeTransactionWorkflowTestKit(
        makeCapabilities({ wallet: { signTransaction } })
      );
      const services = yield* Layer.build(kit.layer);
      const ended = Effect.gen(function* () {
        const machine = yield* TransactionWorkflowService.use(({ make }) =>
          make(
            new YieldTransactionWorkflowInput({
              actionMeta,
              transactions: [
                yieldTransaction("unanswered", {
                  // The test clock starts at the epoch.
                  expiresAt: DateTime.makeUnsafe(60_000),
                }),
              ],
              walletScope: yieldWalletScope,
              yieldId,
            })
          )
        );
        const failed = machine.states.pipe(
          Stream.filter(({ _tag }) => _tag === "SignFailed"),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
          Effect.map(projectTransactionExecution)
        );
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        yield* TestClock.adjust("2 minutes");
        yield* Deferred.succeed(answer, undefined);
        const execution = yield* failed;
        yield* machine.dispatch({ _tag: "Retry" });
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        return execution;
      }).pipe(Effect.scoped, Effect.provide(services));

      const unknown = {
        // Its payload expired meanwhile, but not before it was sent.
        failure: { _tag: "WalletOutcomeUnknown" },
        leaveGuarded: false,
        retryable: false,
        // Back must not reach a Review that would send another.
        sent: true,
      };
      expect(yield* ended).toMatchObject(unknown);
      expect(yield* ended).toMatchObject(unknown);
      expect(signTransaction).toHaveBeenCalledOnce();
    })
  );
});

describe("a transaction the wallet is asked for", () => {
  it.effect("counts as sent from then until the user declines it", () =>
    Effect.gen(function* () {
      const read = yield* Deferred.make<void>();
      const declined = yield* Deferred.make<void>();
      const action = yieldApiActionFixture({
        address,
        id: "yield-action-1",
        status: "WAITING_FOR_NEXT",
        transactions: [yieldTransaction("read-first")],
        yieldId,
      });
      const machine = yield* makeWorkflowFromService({
        capabilities: makeCapabilities({
          wallet: {
            signTransaction: () =>
              Deferred.await(declined).pipe(
                Effect.andThen(
                  Effect.fail(
                    new WalletRequestCancelledError({
                      operation: "transaction",
                    })
                  )
                )
              ),
          },
          yieldResources: {
            getActivityAction: () =>
              Deferred.await(read).pipe(Effect.as(Option.some(action))),
          },
        }),
        key: makeYieldTransactionWorkflowInput({
          action,
          inputToken: undefined,
          previewedAt: null,
          providersDetails: [],
          walletScope: yieldWalletScope,
        }),
      });
      const current = Effect.repeat(Effect.yieldNow, { times: 40 }).pipe(
        Effect.andThen(Stream.runHead(machine.states)),
        Effect.map(Option.getOrThrow),
        Effect.map(projectTransactionExecution)
      );

      // The step is still being read again: nobody was asked.
      expect(yield* current).toMatchObject({
        phase: "signing",
        sent: false,
        walletRequest: null,
      });

      yield* Deferred.succeed(read, undefined);
      expect(yield* current).toMatchObject({
        failure: null,
        leaveGuarded: true,
        phase: "signing",
        retryable: false,
        sent: true,
        walletRequest: "asked",
      });

      yield* Deferred.succeed(declined, undefined);
      expect(yield* current).toMatchObject({
        failure: { _tag: "Cancelled" },
        leaveGuarded: false,
        retryable: true,
        sent: false,
        walletRequest: null,
      });
    })
  );
});

describe("transaction workflow leave guard", () => {
  it.effect(
    "is leave-guarded while a signature is in flight, until its Scope closes",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const key = new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("leave-guard")],
            walletScope: yieldWalletScope,
            yieldId,
          });
          const kit = yield* makeTransactionWorkflowTestKit(
            makeCapabilities({
              wallet: { signTransaction: () => Effect.never },
            })
          );
          const services = yield* Layer.build(kit.layer);
          const leaveGuarded = yield* TransactionWorkflowService.use(
            (workflows) => Effect.succeed(workflows.leaveGuarded)
          ).pipe(Effect.provide(services));
          const current = Stream.runHead(leaveGuarded).pipe(
            Effect.map(Option.getOrThrow)
          );

          expect(yield* current).toBe(false);

          const workflowScope = yield* Scope.make();
          yield* TransactionWorkflowService.use(({ make }) => make(key)).pipe(
            Effect.provide(services),
            Effect.provideService(Scope.Scope, workflowScope)
          );
          yield* leaveGuarded.pipe(Stream.filter(Boolean), Stream.runHead);

          yield* Scope.close(workflowScope, Exit.void);

          expect(yield* current).toBe(false);
        })
      )
  );
});

describe("live transaction workflows", () => {
  const signing = new YieldTransactionWorkflowInput({
    actionMeta,
    transactions: [yieldTransaction("live")],
    walletScope: yieldWalletScope,
    yieldId,
  });
  const liveWorkflows = Effect.gen(function* () {
    const kit = yield* makeTransactionWorkflowTestKit(
      makeCapabilities({ wallet: { signTransaction: () => Effect.never } })
    );
    const workflows = yield* TransactionWorkflowService.pipe(
      Effect.provide(yield* Layer.build(kit.layer))
    );
    return {
      make: workflows.make,
      isLive: Stream.runHead(workflows.live).pipe(
        Effect.map(Option.getOrThrow)
      ),
    };
  });

  it.effect("is live as soon as it is made, until its Scope closes", () =>
    Effect.gen(function* () {
      const { make, isLive } = yield* liveWorkflows;
      expect(yield* isLive).toBe(false);

      const scope = yield* Scope.make();
      yield* make(signing).pipe(Effect.provideService(Scope.Scope, scope));
      expect(yield* isLive).toBe(true);

      yield* Scope.close(scope, Exit.void);
      expect(yield* isLive).toBe(false);
    })
  );

  it.effect("is never live with an input it refuses", () =>
    Effect.gen(function* () {
      const { make, isLive } = yield* liveWorkflows;
      const refused = yield* make(
        new YieldTransactionWorkflowInput({
          actionMeta: { ...actionMeta, address: otherAddress },
          transactions: signing.transactions,
          walletScope: yieldWalletScope,
          yieldId,
        })
      ).pipe(Effect.exit);

      expect(Exit.isFailure(refused)).toBe(true);
      expect(yield* isLive).toBe(false);
    })
  );

  it.effect("is not live once interrupted while it is made", () =>
    Effect.gen(function* () {
      const { make, isLive } = yield* liveWorkflows;
      for (let steps = 0; steps < 20; steps += 1) {
        const making = yield* make(signing).pipe(
          Effect.andThen(Effect.never),
          Effect.scoped,
          Effect.forkChild
        );
        for (let step = 0; step < steps; step += 1) yield* Effect.yieldNow;
        yield* Fiber.interrupt(making);
        expect(yield* isLive).toBe(false);
      }
    })
  );
});

describe("held broadcast hash registration", () => {
  const hashRequest = HttpClientRequest.post(
    "https://borrow.test/v1/transactions/borrow-1/submit"
  );
  const transientFailure = new ApiRequestError({
    cause: new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request: hashRequest }),
    }),
    failure: { _tag: "Unreachable" },
    operation: "borrow-transaction-submit",
  });
  const rejectedFailure = new ApiRequestError({
    cause: new HttpClientError.HttpClientError({
      reason: new HttpClientError.StatusCodeError({
        request: hashRequest,
        response: HttpClientResponse.fromWeb(
          hashRequest,
          new Response(null, { status: 400 })
        ),
      }),
    }),
    failure: { _tag: "ErrorStatus", body: null, status: 400 },
    operation: "borrow-transaction-submit",
  });
  const acknowledged = {
    link: "https://explorer.test/borrow",
    status: "BROADCASTED" as const,
    transactionHash,
  };
  const hashSubmission = {
    command: { transactionHash },
    transactionId: "borrow-1",
  };

  type BorrowSubmit = BorrowOperations["Service"]["submitTransaction"];

  /**
   * Scripts one outcome per sent request; the last outcome repeats. Operations
   * send on every execution, so a retried Effect counts as a new request.
   */
  const scriptedSubmit = (
    outcomes: ReadonlyArray<Effect.Effect<typeof acknowledged, ApiRequestError>>
  ) => {
    const sent: Array<unknown> = [];
    const submit: BorrowSubmit = (request) =>
      Effect.suspend(() => {
        sent.push(request);
        return (
          outcomes[Math.min(sent.length, outcomes.length) - 1] ??
          Effect.die("no scripted submission outcome")
        );
      });
    return { sent, submit } as const;
  };

  const isSubmissionFailed = (state: TransactionWorkflowState) =>
    state._tag === "SubmissionFailed";

  /**
   * Runs a workflow in its own Execution Scope on a service built in its own
   * runtime Scope, then leaves once `leaveAfter` completes — by default, once
   * submission has failed.
   */
  const leaveWorkflow = Effect.fn("test.leaveWorkflow")(function* ({
    capabilities,
    key,
    leaveAfter,
  }: {
    readonly capabilities: TransactionWorkflowTestKitOptions;
    readonly key:
      | YieldTransactionWorkflowInput
      | BorrowTransactionWorkflowInput;
    readonly leaveAfter?: Effect.Effect<void>;
  }) {
    const kit = yield* makeTransactionWorkflowTestKit(capabilities);
    const runtimeScope = yield* Scope.make();
    const services = yield* Layer.buildWithScope(kit.layer, runtimeScope);
    const workflowScope = yield* Scope.make();
    const machine = yield* TransactionWorkflowService.use(({ make }) =>
      make(key)
    ).pipe(
      Effect.provide(services),
      Effect.provideService(Scope.Scope, workflowScope)
    );
    if (leaveAfter) {
      yield* leaveAfter;
    } else {
      yield* Fiber.join(yield* waitForState(machine, isSubmissionFailed));
    }
    yield* Scope.close(workflowScope, Exit.void);
    yield* Effect.yieldNow;

    return { closeRuntime: Scope.close(runtimeScope, Exit.void) } as const;
  });

  const broadcastingWallet = {
    signTransaction: () =>
      Effect.succeed({ broadcasted: true, signedTx: transactionHash }),
  } satisfies TestWalletBehaviorOptions;

  /**
   * A wallet still answering when the user leaves: it announces the request,
   * then answers only once the test releases it, as a host wallet that keeps
   * signing after the Transaction Flow closed.
   */
  const answerLater = Effect.fn("test.answerLater")(function* () {
    const requested = yield* Deferred.make<void>();
    const answer = yield* Deferred.make<
      WalletBroadcastResult | WalletSignedPayloadResult
    >();
    const signTransaction = vi.fn(() =>
      Deferred.succeed(requested, undefined).pipe(
        Effect.andThen(Deferred.await(answer))
      )
    );
    return { answer, requested, signTransaction } as const;
  });

  const leaveBorrowWorkflow = ({
    leaveAfter,
    submitTransaction,
  }: {
    readonly leaveAfter?: Effect.Effect<void>;
    readonly submitTransaction: BorrowSubmit;
  }) =>
    leaveWorkflow({
      capabilities: makeCapabilities({
        borrow: {
          submitTransaction,
          submitTransactionInBackground: submitTransaction,
        },
        initialWalletState: makeConnectedWalletState(borrowWalletScope),
        wallet: broadcastingWallet,
      }),
      key: new BorrowTransactionWorkflowInput({
        action: borrowAction(),
        walletScope: borrowWalletScope,
      }),
      ...(leaveAfter ? { leaveAfter } : {}),
    });

  it.effect(
    "keeps registering a held hash after leaving until the API acknowledges it",
    () =>
      Effect.gen(function* () {
        const { sent, submit } = scriptedSubmit([
          Effect.fail(transientFailure),
          Effect.fail(transientFailure),
          Effect.fail(transientFailure),
          Effect.succeed(acknowledged),
        ]);
        yield* leaveBorrowWorkflow({
          submitTransaction: submit,
        });
        expect(sent).toHaveLength(2);

        yield* TestClock.adjust("1 second");
        expect(sent).toHaveLength(3);
        yield* TestClock.adjust("2 seconds");
        expect(sent).toHaveLength(4);
        yield* TestClock.adjust("1 minute");

        expect(sent).toEqual(Array(4).fill(hashSubmission));
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("gives up on a held hash after five attempts", () =>
    Effect.gen(function* () {
      const { sent, submit } = scriptedSubmit([Effect.fail(transientFailure)]);
      yield* leaveBorrowWorkflow({
        submitTransaction: submit,
      });
      yield* TestClock.adjust("10 minutes");

      expect(sent).toHaveLength(1 + 5);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("stops registering a held hash the API rejects", () =>
    Effect.gen(function* () {
      const { sent, submit } = scriptedSubmit([
        Effect.fail(transientFailure),
        Effect.fail(rejectedFailure),
        Effect.succeed(acknowledged),
      ]);
      yield* leaveBorrowWorkflow({
        submitTransaction: submit,
      });
      yield* TestClock.adjust("10 minutes");

      expect(sent).toHaveLength(2);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("stops registering a held hash when the runtime closes", () =>
    Effect.gen(function* () {
      const { sent, submit } = scriptedSubmit([Effect.fail(transientFailure)]);
      const { closeRuntime } = yield* leaveBorrowWorkflow({
        submitTransaction: submit,
      });
      expect(sent).toHaveLength(2);

      yield* closeRuntime;
      yield* TestClock.adjust("10 minutes");

      expect(sent).toHaveLength(2);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect(
    "registers a held hash in the background when leaving during its submission",
    () =>
      Effect.gen(function* () {
        const submissionSent = yield* Deferred.make<void>();
        const { sent, submit } = scriptedSubmit([
          Deferred.succeed(submissionSent, undefined).pipe(
            Effect.andThen(Effect.never)
          ),
          Effect.succeed(acknowledged),
        ]);
        yield* leaveBorrowWorkflow({
          leaveAfter: Deferred.await(submissionSent),
          submitTransaction: submit,
        });

        expect(sent).toEqual([hashSubmission, hashSubmission]);
      })
  );

  it.effect(
    "registers a held hash when leaving after the wallet broadcast, before submission",
    () =>
      Effect.gen(function* () {
        const reportingSignature = yield* Deferred.make<void>();
        const { sent, submit } = scriptedSubmit([Effect.succeed(acknowledged)]);
        yield* leaveWorkflow({
          capabilities: {
            ...makeCapabilities({
              borrow: {
                submitTransaction: submit,
                submitTransactionInBackground: submit,
              },
              initialWalletState: makeConnectedWalletState(borrowWalletScope),
              wallet: broadcastingWallet,
            }),
            // The wallet has broadcast; the workflow is still reporting it.
            tracking: {
              trackEvent: ({ event }) =>
                event === "Transaction signed"
                  ? Deferred.succeed(reportingSignature, undefined).pipe(
                      Effect.andThen(Effect.never)
                    )
                  : Effect.void,
            },
          },
          key: new BorrowTransactionWorkflowInput({
            action: borrowAction(),
            walletScope: borrowWalletScope,
          }),
          leaveAfter: Deferred.await(reportingSignature),
        });

        expect(sent).toEqual([hashSubmission]);
      })
  );

  it.effect(
    "registers a held hash without presenting the API's Rich Error",
    () =>
      Effect.gen(function* () {
        const submit = vi.fn(() =>
          Effect.fail(
            BorrowApiError(
              "TransactionsControllerSubmitTransactionV1400",
              { message: "Transaction hash was rejected" },
              HttpClientResponse.fromWeb(
                hashRequest,
                new Response(null, { status: 400 })
              )
            )
          )
        );
        const present = vi.fn(() => Effect.void);
        const operations = makeBorrowOperations(
          {
            read: {},
            write: { TransactionsControllerSubmitTransactionV1: submit },
          } as never,
          true,
          { present } as never
        );
        yield* leaveWorkflow({
          capabilities: makeCapabilities({
            borrow: operations,
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
            wallet: broadcastingWallet,
          }),
          key: new BorrowTransactionWorkflowInput({
            action: borrowAction(),
            walletScope: borrowWalletScope,
          }),
        });

        expect(submit).toHaveBeenCalledTimes(2);
        // Only the in-flow submission, made while the user was there, presents.
        expect(present).toHaveBeenCalledTimes(1);
      })
  );

  it.effect(
    "registers a held Yield hash through the Yield transaction API",
    () =>
      Effect.gen(function* () {
        const sent: Array<unknown> = [];
        const submitHash: YieldOperations["Service"]["submitTransactionHash"] =
          (request) =>
            Effect.suspend(() => {
              sent.push(request);
              return sent.length === 1
                ? Effect.fail(transientFailure)
                : Effect.succeed({
                    explorerUrl: null,
                    hash: transactionHash,
                    status: "BROADCASTED",
                  } as never);
            });
        yield* leaveWorkflow({
          capabilities: makeCapabilities({
            wallet: broadcastingWallet,
            yieldOperations: {
              submitTransactionHash: submitHash,
              submitTransactionHashInBackground: submitHash,
            },
          }),
          key: new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("yield-held")],
            walletScope: yieldWalletScope,
            yieldId,
          }),
        });

        const yieldHash = {
          payload: { hash: transactionHash },
          transactionId: "yield-held",
        };
        expect(sent).toEqual([yieldHash, yieldHash]);
      })
  );

  it.effect(
    "registers a Yield hash the wallet broadcasts after the user left mid-signing",
    () =>
      Effect.gen(function* () {
        const wallet = yield* answerLater();
        const registered = yield* Deferred.make<void>();
        const submitHash = vi.fn(() =>
          Deferred.succeed(registered, undefined).pipe(
            Effect.as({
              explorerUrl: null,
              hash: transactionHash,
              status: "BROADCASTED",
            } as never)
          )
        );
        yield* leaveWorkflow({
          capabilities: makeCapabilities({
            wallet: { signTransaction: wallet.signTransaction },
            yieldOperations: {
              submitTransactionHash: submitHash,
              submitTransactionHashInBackground: submitHash,
            },
          }),
          key: new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("yield-late")],
            walletScope: yieldWalletScope,
            yieldId,
          }),
          leaveAfter: Deferred.await(wallet.requested),
        });
        expect(submitHash).not.toHaveBeenCalled();

        yield* Deferred.succeed(wallet.answer, {
          broadcasted: true,
          signedTx: transactionHash,
        });
        yield* Deferred.await(registered);

        expect(submitHash).toHaveBeenCalledExactlyOnceWith({
          payload: { hash: transactionHash },
          transactionId: "yield-late",
        });
      })
  );

  it.effect(
    "registers a Borrow hash the wallet broadcasts after the user left mid-signing",
    () =>
      Effect.gen(function* () {
        const wallet = yield* answerLater();
        const registered = yield* Deferred.make<void>();
        const submit = vi.fn(() =>
          Deferred.succeed(registered, undefined).pipe(Effect.as(acknowledged))
        );
        yield* leaveWorkflow({
          capabilities: makeCapabilities({
            borrow: {
              submitTransaction: submit,
              submitTransactionInBackground: submit,
            },
            initialWalletState: makeConnectedWalletState(borrowWalletScope),
            wallet: { signTransaction: wallet.signTransaction },
          }),
          key: new BorrowTransactionWorkflowInput({
            action: borrowAction(),
            walletScope: borrowWalletScope,
          }),
          leaveAfter: Deferred.await(wallet.requested),
        });
        expect(submit).not.toHaveBeenCalled();

        yield* Deferred.succeed(wallet.answer, {
          broadcasted: true,
          signedTx: transactionHash,
        });
        yield* Deferred.await(registered);

        expect(submit).toHaveBeenCalledExactlyOnceWith(hashSubmission);
      })
  );

  it.effect(
    "drops a payload the wallet only signed after the user left mid-signing",
    () =>
      Effect.gen(function* () {
        const wallet = yield* answerLater();
        const submitSigned = vi.fn(() =>
          Effect.die("unexpected signed payload submission")
        );
        const submitHash = vi.fn(() =>
          Effect.die("unexpected hash submission")
        );
        yield* leaveWorkflow({
          capabilities: makeCapabilities({
            wallet: { signTransaction: wallet.signTransaction },
            yieldOperations: {
              submitSignedTransaction: submitSigned,
              submitTransactionHash: submitHash,
              submitTransactionHashInBackground: submitHash,
            },
          }),
          key: new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("yield-late-signed")],
            walletScope: yieldWalletScope,
            yieldId,
          }),
          leaveAfter: Deferred.await(wallet.requested),
        });

        yield* Deferred.succeed(wallet.answer, {
          broadcasted: false,
          signedTx: signedPayload,
        });
        yield* TestClock.adjust("10 minutes");

        expect(submitSigned).not.toHaveBeenCalled();
        expect(submitHash).not.toHaveBeenCalled();
      }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect(
    "does not resubmit an unbroadcast signed payload after leaving",
    () =>
      Effect.gen(function* () {
        const submitSigned = vi.fn(() => Effect.fail(transientFailure));
        const submitHash = vi.fn(() =>
          Effect.die("unexpected hash submission")
        );
        yield* leaveWorkflow({
          capabilities: makeCapabilities({
            yieldOperations: {
              submitSignedTransaction: submitSigned,
              submitTransactionHash: submitHash,
              submitTransactionHashInBackground: submitHash,
            },
          }),
          key: new YieldTransactionWorkflowInput({
            actionMeta,
            transactions: [yieldTransaction("yield-unbroadcast")],
            walletScope: yieldWalletScope,
            yieldId,
          }),
        });
        yield* TestClock.adjust("10 minutes");

        expect(submitSigned).toHaveBeenCalledTimes(1);
        expect(submitHash).not.toHaveBeenCalled();
      }).pipe(Effect.provide(TestClock.layer()))
  );
});
