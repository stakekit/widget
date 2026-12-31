import { describe, expect, it } from "@effect/vitest";
import {
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Ref,
  Schema,
  Scope,
  Stream,
} from "effect";
import { TestClock } from "effect/testing";
import { keccak256 } from "viem";

import {
  type DirectTransaction,
  DirectTransactionId,
  makeErc20Approval,
} from "../../../src/domain/action/direct-transaction.ts";
import type { ActionTransaction } from "../../../src/domain/earn/action-models.ts";
import {
  ConfidentialHandle,
  EarnPosition,
} from "../../../src/domain/earn/balance.ts";
import { zeroEncryptedBalance } from "../../../src/domain/earn/confidential-balance.ts";
import type { ConfidentialPreparation } from "../../../src/domain/earn/confidential-vault.ts";
import {
  SignedTransactionPayload,
  TransactionHash,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import type { ActionPreviewRequest } from "../../../src/services/api/operations.ts";
import {
  ApiRequestError,
  InputValidationError,
} from "../../../src/services/api/resource-sources.ts";
import {
  EvmBroadcastRejectedError,
  EvmRpcError,
} from "../../../src/services/evm-rpc/evm-rpc.ts";
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import type { TransactionWorkflowState } from "../../../src/services/transaction-workflow/internal/state.ts";
import {
  ConfidentialTransactionWorkflowInput,
  type DirectTransactionLedger,
  makeDirectTransactionLedger,
} from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import {
  type TransactionWorkflowHandle,
  TransactionWorkflowService,
} from "../../../src/services/transaction-workflow/transaction-workflow-service.ts";
import { WalletRequestCancelledError } from "../../../src/services/wallet/wallet-errors.ts";
import type { WalletTransactionResult } from "../../../src/services/wallet/wallet-transactions.ts";
import { ConfidentialPreparationError } from "../../../src/services/zama/confidential-preparation.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../fixtures/index.ts";
import { makeConnectedWalletState } from "../../fixtures/wallet-state.ts";
import {
  makeTransactionWorkflowTestKit,
  type TransactionWorkflowTestKitOptions,
} from "../../support/transaction-workflow-test-kit.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const yieldId = Schema.decodeSync(YieldId)("ethereum-sepolia-zama-vault");
const walletScope = new WalletScopeKey({ address, network: "ethereum" });
const signedPayload = {
  broadcasted: false,
  signedTx: SignedTransactionPayload.make("0x02aa"),
} as const;

const command = {
  action: "WITHDRAW",
  address,
  passthrough: "unwrap",
  yieldId,
} as const;
const decryptedCommand = {
  ...command,
  arguments: { decryptedAmount: "7000000", decryptionProof: "0xproof" },
};

const preparation: ConfidentialPreparation = {
  _tag: "Decrypt",
  chainId: 11155111,
  command,
  handle: Schema.decodeSync(ConfidentialHandle)(`0x${"ab".repeat(32)}`),
};

const deposit = (overrides: Partial<ActionTransaction> = {}) =>
  yieldApiTransactionFixture({
    id: "deposit",
    network: "ethereum",
    status: "CREATED",
    stepIndex: 0,
    unsignedTransaction: "unsigned-payload",
    ...overrides,
  });

const preparedAction = (transactions = [deposit()]) =>
  yieldApiActionFixture({ address, transactions, yieldId });

const wrap: DirectTransaction = {
  approval: null,
  chainId: 11155111,
  data: "0xea598cb0",
  id: DirectTransactionId.make("conversion-wrap"),
  network: "ethereum",
  to: "0x00000000000000000000000000000000000000c0",
  type: "WRAP",
};

const approval = {
  amount: 5n,
  chainId: 11155111,
  network: "ethereum",
  owner: address as `0x${string}`,
  spender: wrap.to,
  token: "0x00000000000000000000000000000000000000a0",
} as const;
const approve = makeErc20Approval({
  ...approval,
  id: DirectTransactionId.make("conversion-approval"),
  type: "APPROVAL",
});
const reset = makeErc20Approval({
  ...approval,
  id: DirectTransactionId.make("conversion-approval"),
  type: "RESET_APPROVAL",
});

/** What the wallet was asked for; a Direct Transaction's ID follows its send's. */
const askedFor = ({
  txMeta,
}: {
  readonly txMeta: { readonly txId: string };
}): string => txMeta.txId.replace(/^.*:/, "");

/** The receipt of a transaction mined with the hash it was sent with. */
const minedAs = (hash: `0x${string}`) => ({ _tag: "Confirmed", hash }) as const;
const confirmOutcome = ({ hash }: { readonly hash: `0x${string}` }) =>
  Effect.succeed(minedAs(hash));

const makeInput = ({
  conversion = [],
  ledger = makeDirectTransactionLedger(),
}: {
  readonly conversion?: ReadonlyArray<DirectTransaction>;
  readonly ledger?: DirectTransactionLedger;
} = {}) =>
  new ConfidentialTransactionWorkflowInput({
    conversion,
    inputToken: undefined,
    ledger,
    preparation,
    providersDetails: [],
    walletScope,
    yieldId,
  });

const capabilities = ({
  evmRpc,
  signTransaction = () => Effect.succeed(signedPayload),
  yieldOperations,
  yieldResources,
  zama = { decryptCommand: () => Effect.succeed(decryptedCommand) },
}: Pick<
  TransactionWorkflowTestKitOptions,
  "evmRpc" | "yieldOperations" | "yieldResources" | "zama"
> & {
  readonly signTransaction?: NonNullable<
    NonNullable<TransactionWorkflowTestKitOptions["wallet"]>["signTransaction"]
  >;
}): TransactionWorkflowTestKitOptions => ({
  ...(evmRpc ? { evmRpc } : {}),
  ...(yieldResources ? { yieldResources } : {}),
  initialWalletState: makeConnectedWalletState(walletScope),
  wallet: { signTransaction },
  yieldOperations: {
    getTransactionStatus: () =>
      Effect.succeed({ explorerUrl: null, status: "CONFIRMED" } as never),
    previewAction: () => Effect.succeed(preparedAction()),
    submitSignedTransaction: () =>
      Effect.succeed({
        explorerUrl: null,
        hash: null,
        status: "BROADCASTED",
      } as never),
    ...yieldOperations,
  },
  zama,
});

const startWorkflow = (
  options: TransactionWorkflowTestKitOptions,
  input = makeInput()
) =>
  makeTransactionWorkflowTestKit(options).pipe(
    // Built in the caller's Scope: the service outlives the workflow, as the
    // Application Runtime Generation does.
    Effect.flatMap((kit) => Layer.build(kit.layer)),
    Effect.flatMap((services) =>
      TransactionWorkflowService.use(({ make }) => make(input)).pipe(
        Effect.provide(services)
      )
    )
  );

const awaitState = (
  workflow: TransactionWorkflowHandle,
  predicate: (state: TransactionWorkflowState) => boolean
) =>
  workflow.states.pipe(
    Stream.filter(predicate),
    Stream.runHead,
    Effect.map(Option.getOrThrow)
  );

const doneById = (state: TransactionWorkflowState) =>
  projectTransactionExecution(state).transactions.map(({ done, id }) => [
    id,
    done,
  ]);

const failPreparation = (retryable: boolean) =>
  Effect.fail(
    new ConfidentialPreparationError({
      cause: null,
      message: "Zama encrypt failed.",
      retryable,
    })
  );

describe("confidential transaction workflow", () => {
  it.effect(
    "previews the prepared request, then signs the action it created",
    () =>
      Effect.gen(function* () {
        const previews: Array<ActionPreviewRequest> = [];
        const workflow = yield* startWorkflow(
          capabilities({
            yieldOperations: {
              previewAction: (previewed) =>
                Effect.sync(() => previews.push(previewed)).pipe(
                  Effect.as(preparedAction())
                ),
            },
          })
        );

        const completed = yield* awaitState(
          workflow,
          (state) => state._tag === "Completed"
        );

        expect(previews).toEqual([
          { command: decryptedCommand, intent: "manage" },
        ]);
        expect(completed.context.preparation).toEqual({
          done: true,
          step: "decrypt",
        });
        expect(doneById(completed)).toEqual([["deposit", true]]);
      }).pipe(Effect.scoped)
  );

  it.effect("retries a preparation that failed transiently", () =>
    Effect.gen(function* () {
      let attempts = 0;
      const workflow = yield* startWorkflow(
        capabilities({
          yieldOperations: {
            previewAction: () => Effect.succeed(preparedAction()),
          },
          zama: {
            decryptCommand: () =>
              ++attempts === 1
                ? failPreparation(true)
                : Effect.succeed(decryptedCommand),
          },
        })
      );

      const failed = yield* awaitState(
        workflow,
        (state) => state._tag === "PrepareFailed"
      );
      yield* workflow.dispatch({ _tag: "Retry" });
      yield* awaitState(workflow, (state) => state._tag === "Completed");

      expect(failed._tag === "PrepareFailed" && failed.error.retryable).toBe(
        true
      );
      expect(attempts).toBe(2);
    }).pipe(Effect.scoped)
  );

  it.effect.each([
    [
      "the API rejected as invalid",
      new InputValidationError({
        cause: null,
        issue: "amount is required",
        operation: "action-enter-preview",
      }),
      { _tag: "PreparationRejected" },
    ],
    [
      "of an action the API refused",
      new ApiRequestError({
        cause: null,
        failure: {
          _tag: "ErrorStatus",
          body: { message: "ActionRefusedError" },
          status: 403,
        },
        operation: "action-enter-preview",
      }),
      { _tag: "PreparationRefused", refusal: null },
    ],
    [
      "the API refused with an error of its own",
      new ApiRequestError({
        cause: null,
        failure: {
          _tag: "ErrorStatus",
          body: { message: "UnauthorizedError" },
          status: 403,
        },
        operation: "action-enter-preview",
      }),
      { _tag: "PreparationRefused", refusal: "UnauthorizedError" },
    ],
  ] as const)("does not retry a preparation %s", ([, failure, shown]) =>
    Effect.gen(function* () {
      let previews = 0;
      const workflow = yield* startWorkflow(
        capabilities({
          yieldOperations: {
            previewAction: () =>
              Effect.sync(() => ++previews).pipe(
                Effect.andThen(Effect.fail(failure))
              ),
          },
        })
      );

      const failed = yield* awaitState(
        workflow,
        (state) => state._tag === "PrepareFailed"
      );
      yield* workflow.dispatch({ _tag: "Retry" });
      yield* Effect.yieldNow;

      expect(projectTransactionExecution(failed)).toMatchObject({
        failure: shown,
        retryable: false,
      });
      expect(previews).toBe(1);
    }).pipe(Effect.scoped)
  );

  it.effect("rejects a prepared action for another wallet", () =>
    Effect.gen(function* () {
      const workflow = yield* startWorkflow(
        capabilities({
          yieldOperations: {
            previewAction: () =>
              Effect.succeed(
                yieldApiActionFixture({
                  address: "0x0000000000000000000000000000000000000009",
                  transactions: [deposit()],
                  yieldId,
                })
              ),
          },
        })
      );

      const failed = yield* awaitState(
        workflow,
        (state) => state._tag === "PrepareFailed"
      );

      expect(failed._tag === "PrepareFailed" && failed.error.retryable).toBe(
        false
      );
    }).pipe(Effect.scoped)
  );

  it.effect(
    "runs the action Review prepared once its spent balance is checked, without preparing it again",
    () =>
      Effect.gen(function* () {
        const checked: Array<ConfidentialPreparation> = [];
        const directDeposit: ConfidentialPreparation = {
          _tag: "Encrypt",
          amount: 5n,
          assetAddress: null,
          balance: { chainId: 11155111, token: yieldApiYieldFixture().token },
          command: { address, arguments: { amount: "5" }, yieldId },
          conversion: null,
          instant: false,
          intent: "enter",
          requiresPermitSigner: true,
          yieldDto: {} as never,
        };
        const workflow = yield* startWorkflow(
          capabilities({
            yieldOperations: {
              previewAction: () => Effect.die("Review already previewed it"),
            },
            zama: {
              checkConfidentialBalance: (spent) =>
                Effect.sync(() => checked.push(spent)),
              encryptCommand: () => Effect.die("Review already encrypted it"),
            },
          }),
          new ConfidentialTransactionWorkflowInput({
            conversion: [],
            inputToken: undefined,
            ledger: makeDirectTransactionLedger(),
            preparation: directDeposit,
            prepared: preparedAction(),
            providersDetails: [],
            walletScope,
            yieldId,
          })
        );

        const completed = yield* awaitState(
          workflow,
          (state) => state._tag === "Completed"
        );

        expect(checked).toEqual([directDeposit]);
        expect(doneById(completed)).toEqual([["deposit", true]]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "wraps through the RPC after preparing, then runs the action, recording the wrap",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const broadcasts: Array<string> = [];
        const awaited: Array<string> = [];
        const ledger = makeDirectTransactionLedger();
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                Effect.sync(() => awaited.push(hash)).pipe(
                  Effect.as(minedAs(hash))
                ),
              broadcast: ({ hash }) =>
                Effect.sync(() => {
                  broadcasts.push(hash);
                }),
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: (input) =>
              Effect.sync(() => signed.push(askedFor(input))).pipe(
                Effect.as(signedPayload)
              ),
          }),
          makeInput({ conversion: [wrap], ledger })
        );

        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(signed).toEqual(["conversion-wrap", "deposit"]);
        expect(broadcasts).toHaveLength(1);
        expect(awaited).toEqual(broadcasts);
        expect(yield* Ref.get(ledger)).toEqual(
          new Map([
            [
              "conversion-wrap",
              { _tag: "Confirmed", hash: awaited[0], transaction: wrap },
            ],
          ])
        );
      }).pipe(Effect.scoped)
  );

  it.effect(
    "resumes a wrap still confirming when its workflow ended, instead of signing it again",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const waiting = yield* Deferred.make<void>();
        const ledger = makeDirectTransactionLedger();
        const kit = yield* makeTransactionWorkflowTestKit(
          capabilities({
            evmRpc: {
              // The first workflow ends while it waits for the receipt.
              awaitOutcome: ({ hash }) =>
                Deferred.isDone(waiting).pipe(
                  Effect.flatMap((resumed) =>
                    resumed
                      ? Effect.succeed(minedAs(hash))
                      : Deferred.succeed(waiting, undefined).pipe(
                          Effect.andThen(Effect.never)
                        )
                  )
                ),
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: (input) =>
              Effect.sync(() => signed.push(askedFor(input))).pipe(
                Effect.as(signedPayload)
              ),
          })
        );
        const run = Effect.fnUntraced(function* <A, E>(
          until: (workflow: TransactionWorkflowHandle) => Effect.Effect<A, E>
        ) {
          const scope = yield* Scope.make();
          const services = yield* Layer.buildWithScope(kit.layer, scope);
          const workflow = yield* TransactionWorkflowService.use(({ make }) =>
            make(makeInput({ conversion: [wrap], ledger }))
          ).pipe(Effect.provide(services), Scope.provide(scope));
          yield* until(workflow);
          yield* Scope.close(scope, Exit.void);
        });

        yield* run(() => Deferred.await(waiting));
        const held = yield* Ref.get(ledger);
        yield* run((workflow) =>
          awaitState(workflow, (state) => state._tag === "Completed")
        );

        expect(held.get(wrap.id)?._tag).toBe("Sent");
        expect(signed).toEqual(["conversion-wrap", "deposit"]);
      }).pipe(Effect.scoped)
  );

  it.effect("skips a wrap its Ledger already confirmed", () =>
    Effect.gen(function* () {
      const signed: Array<string> = [];
      const ledger = makeDirectTransactionLedger();
      yield* Ref.set(
        ledger,
        new Map([
          [
            wrap.id,
            {
              _tag: "Confirmed",
              hash: TransactionHash.make("0x01"),
              transaction: wrap,
            },
          ],
        ])
      );
      const workflow = yield* startWorkflow(
        capabilities({
          signTransaction: (input) =>
            Effect.sync(() => signed.push(askedFor(input))).pipe(
              Effect.as(signedPayload)
            ),
        }),
        makeInput({ conversion: [wrap], ledger })
      );

      const completed = yield* awaitState(
        workflow,
        (state) => state._tag === "Completed"
      );

      expect(signed).toEqual(["deposit"]);
      expect(doneById(completed)).toEqual([
        ["conversion-wrap", true],
        ["deposit", true],
      ]);
    }).pipe(Effect.scoped)
  );

  it.effect.each(["Reverted", "Dropped"] as const)(
    "signs a wrap reported as %s again on Retry",
    (outcome) =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        let receipts = 0;
        const ledger = makeDirectTransactionLedger();
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                Effect.succeed(
                  ++receipts === 1 ? { _tag: outcome } : minedAs(hash)
                ),
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: (input) =>
              Effect.sync(() => signed.push(askedFor(input))).pipe(
                Effect.as(signedPayload)
              ),
          }),
          makeInput({ conversion: [wrap], ledger })
        );

        const failed = yield* awaitState(
          workflow,
          (state) => state._tag === "ConfirmationFailed"
        );
        const afterRevert = yield* Ref.get(ledger);
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(failed).toMatchObject({
          error: {
            _tag: "TransactionConfirmationError",
            outcome,
            reason: null,
          },
        });
        expect(afterRevert.size).toBe(0);
        expect(signed).toEqual([
          "conversion-wrap",
          "conversion-wrap",
          "deposit",
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "waits on the same wrap again when its receipt could not be read",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        let receipts = 0;
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                ++receipts === 1
                  ? Effect.fail(
                      new EvmRpcError({
                        cause: null,
                        operation: "wait-receipt",
                      })
                    )
                  : Effect.succeed(minedAs(hash)),
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: (input) =>
              Effect.sync(() => signed.push(askedFor(input))).pipe(
                Effect.as(signedPayload)
              ),
          }),
          makeInput({ conversion: [wrap] })
        );

        const failed = yield* awaitState(
          workflow,
          (state) => state._tag === "ConfirmationFailed"
        );
        expect(failed).toMatchObject({
          error: { outcome: "Unconfirmed", reason: null },
        });
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(receipts).toBe(2);
        expect(signed).toEqual(["conversion-wrap", "deposit"]);
      }).pipe(Effect.scoped)
  );

  it.effect("keeps who sent a wrap, to follow it when it is replaced", () =>
    Effect.gen(function* () {
      const sender = { from: wrap.to, nonce: 5 };
      const ledger = makeDirectTransactionLedger();
      const awaited = yield* Deferred.make<unknown>();
      yield* startWorkflow(
        capabilities({
          evmRpc: {
            awaitOutcome: (input) =>
              Deferred.succeed(awaited, input).pipe(
                Effect.andThen(Effect.never)
              ),
            broadcast: () => Effect.void,
            findSender: () => Effect.succeed(sender),
            prepare: () => Effect.succeed("unsigned-wrap"),
          },
          signTransaction: () => Effect.succeed(signedPayload),
        }),
        makeInput({ conversion: [wrap], ledger })
      );

      expect(yield* Deferred.await(awaited)).toMatchObject({
        data: wrap.data,
        sender,
        to: wrap.to,
      });
      expect((yield* Ref.get(ledger)).get(wrap.id)).toMatchObject({
        _tag: "Sent",
        sender,
      });
    }).pipe(Effect.scoped)
  );

  it.effect(
    "records and confirms a wrap the wallet broadcast itself without rebroadcasting it",
    () =>
      Effect.gen(function* () {
        const ledger = makeDirectTransactionLedger();
        const awaited: Array<string> = [];
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                Effect.sync(() => awaited.push(hash)).pipe(
                  Effect.as(minedAs(hash))
                ),
              broadcast: () => Effect.die("rebroadcast a wallet broadcast"),
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: (input) =>
              Effect.succeed(
                askedFor(input) === "conversion-wrap"
                  ? ({
                      broadcasted: true,
                      signedTx: TransactionHash.make("0xeeee"),
                    } as const)
                  : signedPayload
              ),
          }),
          makeInput({ conversion: [wrap], ledger })
        );

        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(awaited).toEqual(["0xeeee"]);
        expect((yield* Ref.get(ledger)).get(wrap.id)).toEqual({
          _tag: "Confirmed",
          hash: "0xeeee",
          transaction: wrap,
        });
      }).pipe(Effect.scoped)
  );

  it.effect(
    "leaves a wrap the wallet broadcast to its Ledger when the workflow ends, never to Yield",
    () =>
      Effect.gen(function* () {
        const registered: Array<unknown> = [];
        const reporting = yield* Deferred.make<void>();
        const ledger = makeDirectTransactionLedger();
        const kit = yield* makeTransactionWorkflowTestKit({
          ...capabilities({
            evmRpc: { prepare: () => Effect.succeed("unsigned-wrap") },
            signTransaction: () =>
              Effect.succeed({
                broadcasted: true,
                signedTx: TransactionHash.make("0xeeee"),
              }),
            yieldOperations: {
              submitTransactionHashInBackground: (request) =>
                Effect.sync(() => registered.push(request)).pipe(
                  Effect.as({} as never)
                ),
            },
          }),
          // The wallet has broadcast; the workflow is still reporting it.
          tracking: {
            trackEvent: () =>
              Deferred.succeed(reporting, undefined).pipe(
                Effect.andThen(Effect.never)
              ),
          },
        });
        const services = yield* Layer.build(kit.layer);
        const workflowScope = yield* Scope.make();
        yield* TransactionWorkflowService.use(({ make }) =>
          make(makeInput({ conversion: [wrap], ledger }))
        ).pipe(Effect.provide(services), Scope.provide(workflowScope));
        yield* Deferred.await(reporting);
        yield* Scope.close(workflowScope, Exit.void);
        yield* Effect.yieldNow;

        expect(registered).toEqual([]);
        expect((yield* Ref.get(ledger)).get(wrap.id)?._tag).toBe("Sent");
      }).pipe(Effect.scoped)
  );

  describe("a wrap that is still being estimated", () => {
    /** A Flow Session whose estimates wait, in order, until the test lets one go. */
    const estimating = Effect.fn("test.estimating")(function* () {
      const asked: Array<string> = [];
      const estimates: Array<Deferred.Deferred<void>> = [];
      const ledger = makeDirectTransactionLedger();
      const kit = yield* makeTransactionWorkflowTestKit(
        capabilities({
          evmRpc: {
            awaitOutcome: confirmOutcome,
            broadcast: () => Effect.void,
            prepare: () =>
              Effect.suspend(() => {
                const estimate = Deferred.makeUnsafe<void>();
                estimates.push(estimate);
                return Deferred.await(estimate);
              }).pipe(Effect.as("unsigned-wrap")),
          },
          signTransaction: (input) =>
            Effect.sync(() => asked.push(askedFor(input))).pipe(
              Effect.as(signedPayload)
            ),
        })
      );
      const services = yield* Layer.build(kit.layer);
      const settle = Effect.repeat(Effect.yieldNow, { times: 40 });
      return {
        asked,
        estimate: Effect.suspend(() => {
          const next = estimates.shift();
          return next ? Deferred.succeed(next, undefined) : Effect.void;
        }).pipe(Effect.andThen(settle)),
        start: Effect.gen(function* () {
          const scope = yield* Scope.make();
          const workflow = yield* TransactionWorkflowService.use(({ make }) =>
            make(makeInput({ conversion: [wrap], ledger }))
          ).pipe(Effect.provide(services), Scope.provide(scope));
          yield* settle;
          return { leave: Scope.close(scope, Exit.void), workflow } as const;
        }),
      } as const;
    });

    it.effect("is asked for once by two Executions that need it", () =>
      Effect.gen(function* () {
        const session = yield* estimating();
        const first = yield* session.start;
        const second = yield* session.start;
        yield* session.estimate;
        // The first wrap went out before a second estimate could answer.
        yield* session.estimate;
        for (const { workflow } of [first, second]) {
          yield* awaitState(workflow, (state) => state._tag === "Completed");
        }

        expect(session.asked.filter((id) => id === wrap.id)).toHaveLength(1);
      }).pipe(Effect.scoped)
    );

    it.effect("never reaches the wallet once everyone left", () =>
      Effect.gen(function* () {
        const session = yield* estimating();
        yield* (yield* session.start).leave;
        yield* session.estimate;
        expect(session.asked).toEqual([]);

        const { workflow } = yield* session.start;
        yield* session.estimate;
        yield* awaitState(workflow, (state) => state._tag === "Completed");
        expect(session.asked).toEqual(["conversion-wrap", "deposit"]);
      }).pipe(Effect.scoped)
    );
  });

  describe("a wrap prompt left open", () => {
    const wrapHash = TransactionHash.make("0xeeee");

    /** A Flow Session whose first Execution left while the wallet asked. */
    const leftWhileAsked = Effect.fn("test.leftWhileAsked")(function* () {
      const asked: Array<string> = [];
      const wrapAnswer = yield* Deferred.make<WalletTransactionResult>();
      const prepared = yield* Deferred.make<void>();
      let previews = 0;
      const ledger = makeDirectTransactionLedger();
      const kit = yield* makeTransactionWorkflowTestKit(
        capabilities({
          evmRpc: {
            awaitOutcome: confirmOutcome,
            prepare: () => Effect.succeed("unsigned-wrap"),
          },
          signTransaction: (input) =>
            Effect.suspend((): Effect.Effect<WalletTransactionResult> => {
              asked.push(askedFor(input));
              return asked.length === 1
                ? Deferred.await(wrapAnswer)
                : Effect.succeed(signedPayload);
            }),
          yieldOperations: {
            // Only the second Execution waits for its preparation.
            previewAction: () =>
              (++previews === 1 ? Effect.void : Deferred.await(prepared)).pipe(
                Effect.as(preparedAction())
              ),
          },
        })
      );
      const services = yield* Layer.build(kit.layer);
      const start = Effect.fnUntraced(function* () {
        const scope = yield* Scope.make();
        const workflow = yield* TransactionWorkflowService.use(({ make }) =>
          make(makeInput({ conversion: [wrap], ledger }))
        ).pipe(Effect.provide(services), Scope.provide(scope));
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        return { leave: Scope.close(scope, Exit.void), workflow } as const;
      });
      yield* (yield* start()).leave;
      return {
        approve: Deferred.succeed(wrapAnswer, {
          broadcasted: true,
          signedTx: wrapHash,
        }).pipe(Effect.andThen(Effect.repeat(Effect.yieldNow, { times: 20 }))),
        asked,
        ledger,
        prepare: Deferred.succeed(prepared, undefined).pipe(
          Effect.andThen(Effect.repeat(Effect.yieldNow, { times: 20 }))
        ),
        returnToSteps: Effect.map(start(), ({ workflow }) => workflow),
      } as const;
    });

    it.effect("is resumed, never asked again, once approved", () =>
      Effect.gen(function* () {
        const session = yield* leftWhileAsked();
        yield* session.approve;
        expect((yield* Ref.get(session.ledger)).get(wrap.id)).toEqual({
          _tag: "Sent",
          hash: wrapHash,
          transaction: wrap,
        });

        yield* session.prepare;
        const workflow = yield* session.returnToSteps;
        yield* awaitState(workflow, (state) => state._tag === "Completed");
        expect(session.asked).toEqual(["conversion-wrap", "deposit"]);
      }).pipe(Effect.scoped)
    );

    it.effect("is joined by the Execution that comes back to it", () =>
      Effect.gen(function* () {
        const session = yield* leftWhileAsked();
        yield* session.prepare;
        const workflow = yield* session.returnToSteps;
        yield* session.approve;
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(session.asked).toEqual(["conversion-wrap", "deposit"]);
      }).pipe(Effect.scoped)
    );

    it.effect(
      "is resumed when approved while the next Execution prepares its action",
      () =>
        Effect.gen(function* () {
          const session = yield* leftWhileAsked();
          const workflow = yield* session.returnToSteps;
          yield* session.approve;
          yield* session.prepare;
          yield* awaitState(workflow, (state) => state._tag === "Completed");

          expect(session.asked).toEqual(["conversion-wrap", "deposit"]);
        }).pipe(Effect.scoped)
    );
  });

  it.effect(
    "records and links a wrap sped up in the wallet by its final hash",
    () =>
      Effect.gen(function* () {
        const final = `0x${"cd".repeat(32)}` as const;
        const ledger = makeDirectTransactionLedger();
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: () =>
                Effect.succeed({ _tag: "Confirmed", hash: final }),
              broadcast: () => Effect.void,
              explorerUrl: ({ hash }) => `https://explorer.test/${hash}`,
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
          }),
          makeInput({ conversion: [wrap], ledger })
        );
        const completed = yield* awaitState(
          workflow,
          (state) => state._tag === "Completed"
        );

        expect((yield* Ref.get(ledger)).get(wrap.id)).toEqual({
          _tag: "Confirmed",
          hash: final,
          transaction: wrap,
        });
        expect(
          projectTransactionExecution(completed).transactions[0]
        ).toMatchObject({
          explorerUrl: `https://explorer.test/${final}`,
          hash: final,
        });
      }).pipe(Effect.scoped)
  );

  it.effect("signs a wrap the node refused again on Retry", () =>
    Effect.gen(function* () {
      const signed: Array<string> = [];
      let broadcasts = 0;
      const ledger = makeDirectTransactionLedger();
      const workflow = yield* startWorkflow(
        capabilities({
          evmRpc: {
            awaitOutcome: confirmOutcome,
            broadcast: () =>
              ++broadcasts === 1
                ? Effect.fail(new EvmBroadcastRejectedError({ cause: null }))
                : Effect.void,
            prepare: () => Effect.succeed("unsigned-wrap"),
          },
          signTransaction: (input) =>
            Effect.sync(() => signed.push(askedFor(input))).pipe(
              Effect.as(signedPayload)
            ),
        }),
        makeInput({ conversion: [wrap], ledger })
      );

      const refused = yield* awaitState(
        workflow,
        (state) => state._tag === "SubmissionFailed"
      );
      expect(projectTransactionExecution(refused).failure).toEqual({
        _tag: "NotSent",
      });
      const afterRefusal = yield* Ref.get(ledger);
      yield* workflow.dispatch({ _tag: "Retry" });
      yield* awaitState(workflow, (state) => state._tag === "Completed");

      expect(afterRefusal.size).toBe(0);
      expect(signed).toEqual(["conversion-wrap", "conversion-wrap", "deposit"]);
    }).pipe(Effect.scoped)
  );

  it.effect(
    "signs an approval the node refused again after the reset its Retry adds",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const broadcast: Array<string> = [];
        let allowance = 0n;
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: confirmOutcome,
              broadcast: ({ signedTx }) =>
                Effect.suspend(() => {
                  if (broadcast.push(signedTx) > 1) return Effect.void;
                  // Meanwhile another approval landed, short of the amount.
                  allowance = 2n;
                  return Effect.fail(
                    new EvmBroadcastRejectedError({ cause: null })
                  );
                }),
              prepare: () => Effect.succeed("unsigned-direct"),
              readAllowance: () => Effect.sync(() => allowance),
            },
            signTransaction: (input) =>
              Effect.sync(() => {
                const txId = askedFor(input);
                if (txId === "conversion-approval-reset") allowance = 0n;
                // The node refuses the first approval.
                else if (txId === "conversion-approval" && signed.length > 0) {
                  allowance = approval.amount;
                }
                return {
                  broadcasted: false,
                  signedTx: SignedTransactionPayload.make(
                    `0x0${signed.push(txId)}`
                  ),
                } as const;
              }),
          }),
          makeInput({ conversion: [approve, wrap] })
        );

        yield* awaitState(
          workflow,
          (state) => state._tag === "SubmissionFailed"
        );
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(signed).toEqual([
          "conversion-approval",
          "conversion-approval-reset",
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
        expect(broadcast).toEqual(["0x01", "0x02", "0x03", "0x04"]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "keeps a wrap whose broadcast may have reached the node, and sends it again on Retry",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const broadcast: Array<string> = [];
        const ledger = makeDirectTransactionLedger();
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: confirmOutcome,
              broadcast: ({ signedTx }) =>
                Effect.suspend(() =>
                  broadcast.push(signedTx) === 1
                    ? Effect.fail(
                        new EvmRpcError({
                          cause: null,
                          operation: "broadcast",
                        })
                      )
                    : Effect.void
                ),
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: (input) =>
              Effect.sync(() => signed.push(askedFor(input))).pipe(
                Effect.as(signedPayload)
              ),
          }),
          makeInput({ conversion: [wrap], ledger })
        );

        const failed = yield* awaitState(
          workflow,
          (state) => state._tag === "SubmissionFailed"
        );
        expect(projectTransactionExecution(failed)).toMatchObject({
          failure: { _tag: "OutcomeUnknown" },
          sent: true,
        });
        const held = yield* Ref.get(ledger);
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(held.get(wrap.id)?._tag).toBe("Sent");
        expect(broadcast).toEqual(["0x02aa", "0x02aa"]);
        expect(signed).toEqual(["conversion-wrap", "deposit"]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "names a wrap to the wallet the same on Retry, and differently in another Flow Session",
    () =>
      Effect.gen(function* () {
        const runSession = Effect.gen(function* () {
          const named: Array<string> = [];
          const workflow = yield* startWorkflow(
            capabilities({
              evmRpc: {
                awaitOutcome: confirmOutcome,
                broadcast: () => Effect.void,
                prepare: () => Effect.succeed("unsigned-wrap"),
              },
              signTransaction: ({ txMeta }) =>
                Effect.suspend(() =>
                  named.push(txMeta.txId) === 1
                    ? Effect.fail(
                        new WalletRequestCancelledError({
                          operation: "transaction",
                        })
                      )
                    : Effect.succeed(signedPayload)
                ),
            }),
            makeInput({ conversion: [wrap] })
          );
          yield* awaitState(workflow, (state) => state._tag === "SignFailed");
          yield* workflow.dispatch({ _tag: "Retry" });
          yield* awaitState(workflow, (state) => state._tag === "Completed");
          return named;
        }).pipe(Effect.scoped);
        const [first, firstRetried, firstDeposit] = yield* runSession;
        const [second, secondRetried] = yield* runSession;

        expect(firstRetried).toBe(first);
        expect(secondRetried).toBe(second);
        expect(second).not.toBe(first);
        // Yield's own transactions keep the ID Yield gave them.
        expect(firstDeposit).toBe("deposit");
      })
  );

  /** A host that answers each `txId` with one send, as it is told to. */
  const deduplicatingHost = () => {
    const sent = new Map<string, TransactionHash>();
    const send = (txId: string) => {
      const known = sent.get(txId);
      if (known) return known;
      const hash = TransactionHash.make(`0x0${sent.size + 1}`);
      sent.set(txId, hash);
      return hash;
    };
    return {
      sent: () => [...sent.keys()].map((txId) => txId.replace(/^.*:/, "")),
      signTransaction: ({
        txMeta,
      }: {
        readonly txMeta: { readonly txId: string };
      }) =>
        Effect.sync(() => ({
          broadcasted: true as const,
          signedTx: send(txMeta.txId),
        })),
    };
  };

  it.effect.each(["Reverted", "Dropped"] as const)(
    "gets a new wrap from a host that deduplicates by ID once one was %s",
    (outcome) =>
      Effect.gen(function* () {
        const host = deduplicatingHost();
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                Effect.succeed(
                  hash === "0x01" ? { _tag: outcome } : minedAs(hash)
                ),
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: host.signTransaction,
            yieldOperations: {
              submitTransactionHash: () =>
                Effect.succeed({
                  explorerUrl: null,
                  hash: null,
                  status: "BROADCASTED",
                } as never),
            },
          }),
          makeInput({ conversion: [wrap] })
        );

        yield* awaitState(
          workflow,
          (state) => state._tag === "ConfirmationFailed"
        );
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(host.sent()).toEqual([
          "conversion-wrap",
          "conversion-wrap",
          "deposit",
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "gets new approvals and resets from a host that deduplicates by ID each time one was too low",
    () =>
      Effect.gen(function* () {
        const host = deduplicatingHost();
        const approvedAmounts = [2n, 3n, approval.amount];
        const mined = new Set<string>();
        let allowance = 0n;
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                Effect.sync(() => {
                  // Only a transaction not mined before changes anything.
                  if (!mined.has(hash)) {
                    mined.add(hash);
                    const id = host.sent()[mined.size - 1];
                    if (id === reset.id) allowance = 0n;
                    if (id === approve.id) {
                      allowance = approvedAmounts.shift() ?? 0n;
                    }
                  }
                  return minedAs(hash);
                }),
              prepare: () => Effect.succeed("unsigned-direct"),
              readAllowance: () => Effect.sync(() => allowance),
            },
            signTransaction: host.signTransaction,
            yieldOperations: {
              submitTransactionHash: () =>
                Effect.succeed({
                  explorerUrl: null,
                  hash: null,
                  status: "BROADCASTED",
                } as never),
            },
          }),
          makeInput({ conversion: [approve, wrap] })
        );
        let last: TransactionWorkflowState | null = null;
        for (let retries = 0; retries < 2; retries += 1) {
          yield* Effect.repeat(Effect.yieldNow, { times: 40 });
          yield* TestClock.adjust("10 seconds");
          last = yield* awaitState(
            workflow,
            (state) => state._tag === "ConfirmationFailed" && state !== last
          );
          yield* workflow.dispatch({ _tag: "Retry" });
        }
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(host.sent()).toEqual([
          "conversion-approval",
          "conversion-approval-reset",
          "conversion-approval",
          "conversion-approval-reset",
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect("signs a cancelled wrap once when Retry is sent twice", () =>
    Effect.gen(function* () {
      const signed: Array<string> = [];
      const workflow = yield* startWorkflow(
        capabilities({
          evmRpc: {
            awaitOutcome: confirmOutcome,
            broadcast: () => Effect.void,
            prepare: () => Effect.succeed("unsigned-wrap"),
          },
          signTransaction: (input) =>
            Effect.suspend(() =>
              signed.push(askedFor(input)) === 1
                ? Effect.fail(
                    new WalletRequestCancelledError({
                      operation: "transaction",
                    })
                  )
                : Effect.succeed(signedPayload)
            ),
        }),
        makeInput({ conversion: [wrap] })
      );

      const cancelled = yield* awaitState(
        workflow,
        (state) => state._tag === "SignFailed"
      );
      yield* workflow.dispatch({ _tag: "Retry" });
      yield* workflow.dispatch({ _tag: "Retry" });
      yield* awaitState(workflow, (state) => state._tag === "Completed");

      expect(
        cancelled._tag === "SignFailed" && cancelled.error.reason._tag
      ).toBe("WalletRequestCancelled");
      expect(signed).toEqual(["conversion-wrap", "conversion-wrap", "deposit"]);
    }).pipe(Effect.scoped)
  );

  it.effect(
    "asks the wallet once for two Retries when it is declined again",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: confirmOutcome,
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-wrap"),
            },
            signTransaction: (input) =>
              Effect.suspend(() => {
                signed.push(askedFor(input));
                return Effect.fail(
                  new WalletRequestCancelledError({ operation: "transaction" })
                );
              }),
          }),
          makeInput({ conversion: [wrap] })
        );

        const first = yield* awaitState(
          workflow,
          (state) => state._tag === "SignFailed"
        );
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* awaitState(
          workflow,
          (state) => state._tag === "SignFailed" && state !== first
        );
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });

        expect(signed).toEqual(["conversion-wrap", "conversion-wrap"]);
      }).pipe(Effect.scoped)
  );

  /** Runs `conversion` against an allowance that changes only as approvals land. */
  const convertWithAllowance = (
    conversion: ReadonlyArray<DirectTransaction>,
    initial: bigint,
    ledger = makeDirectTransactionLedger()
  ) =>
    Effect.gen(function* () {
      const signed: Array<string> = [];
      let allowance = initial;
      const workflow = yield* startWorkflow(
        capabilities({
          evmRpc: {
            awaitOutcome: confirmOutcome,
            broadcast: () => Effect.void,
            prepare: () => Effect.succeed("unsigned-direct"),
            readAllowance: () => Effect.sync(() => allowance),
          },
          signTransaction: (input) =>
            Effect.sync(() => {
              const txId = askedFor(input);
              signed.push(txId);
              if (txId.endsWith("-reset")) allowance = 0n;
              else if (txId.includes("approval")) {
                allowance = approval.amount;
              }
              return signedPayload;
            }),
        }),
        makeInput({ conversion, ledger })
      );
      yield* awaitState(workflow, (state) => state._tag === "Completed");
      return signed;
    }).pipe(Effect.scoped);

  it.effect(
    "approves again when an approval that confirmed earlier no longer covers the amount",
    () =>
      Effect.gen(function* () {
        const ledger = makeDirectTransactionLedger();
        yield* Ref.set(
          ledger,
          new Map([
            [
              approve.id,
              {
                _tag: "Confirmed",
                hash: TransactionHash.make("0x01"),
                transaction: approve,
              },
            ],
          ])
        );

        expect(
          yield* convertWithAllowance([approve, wrap], 0n, ledger)
        ).toEqual(["conversion-approval", "conversion-wrap", "deposit"]);
      })
  );

  it.effect(
    "keeps a confirmed approval done once the wrap that spent it was sent",
    () =>
      Effect.gen(function* () {
        const ledger = makeDirectTransactionLedger();
        yield* Ref.set(
          ledger,
          new Map([
            [
              approve.id,
              {
                _tag: "Confirmed",
                hash: TransactionHash.make("0x01"),
                transaction: approve,
              },
            ],
            [
              wrap.id,
              {
                _tag: "Sent",
                hash: TransactionHash.make("0x02"),
                transaction: wrap,
              },
            ],
          ])
        );

        // The wrap spent the allowance, so it reads zero again.
        expect(
          yield* convertWithAllowance([approve, wrap], 0n, ledger)
        ).toEqual(["deposit"]);
      })
  );

  it.effect(
    "confirms a reset an approval added before signing instead of resetting again",
    () =>
      Effect.gen(function* () {
        // The approval added this reset on an earlier confirm; it is still
        // pending, so the allowance stays short until it lands.
        const ledger = makeDirectTransactionLedger();
        yield* Ref.set(
          ledger,
          new Map([
            [
              reset.id,
              {
                _tag: "Sent",
                hash: TransactionHash.make("0x01"),
                transaction: reset,
              },
            ],
          ])
        );
        const signed: Array<string> = [];
        const awaited: Array<string> = [];
        let allowance = 1n;
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: ({ hash }) =>
                Effect.sync(() => {
                  awaited.push(hash);
                  if (hash === "0x01") allowance = 0n;
                  return minedAs(hash);
                }),
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-direct"),
              readAllowance: () => Effect.sync(() => allowance),
            },
            signTransaction: (input) =>
              Effect.sync(() => {
                if (signed.push(askedFor(input)) === 1) {
                  allowance = approval.amount;
                }
                return signedPayload;
              }),
          }),
          // Planned upfront this time: the same reset as the one sent.
          makeInput({ conversion: [reset, approve, wrap], ledger })
        );

        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(awaited[0]).toBe("0x01");
        expect(signed).toEqual([
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "asks for the approval again each time the wallet approved less than the deposit needs",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const approvedAmounts = [2n, 3n, approval.amount];
        let allowance = 0n;
        const ledger = makeDirectTransactionLedger();
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: confirmOutcome,
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-direct"),
              readAllowance: () => Effect.sync(() => allowance),
            },
            signTransaction: (input) =>
              Effect.sync(() => {
                const txId = askedFor(input);
                signed.push(txId);
                if (txId === reset.id) allowance = 0n;
                if (txId === approve.id) {
                  allowance = approvedAmounts.shift() ?? 0n;
                }
                return signedPayload;
              }),
          }),
          makeInput({ conversion: [approve, wrap], ledger })
        );
        let last: TransactionWorkflowState | null = null;
        const approvedTooLittle = Effect.gen(function* () {
          yield* Effect.repeat(Effect.yieldNow, { times: 40 });
          yield* TestClock.adjust("10 seconds");
          last = yield* awaitState(
            workflow,
            (state) => state._tag === "ConfirmationFailed" && state !== last
          );
          return projectTransactionExecution(last);
        });

        expect(yield* approvedTooLittle).toMatchObject({
          failure: { outcome: "ApprovedTooLittle" },
          retryable: true,
        });
        expect((yield* Ref.get(ledger)).size).toBe(0);
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* approvedTooLittle;
        yield* workflow.dispatch({ _tag: "Retry" });
        const completed = yield* awaitState(
          workflow,
          (state) => state._tag === "Completed"
        );

        expect(signed).toEqual([
          "conversion-approval",
          "conversion-approval-reset",
          "conversion-approval",
          "conversion-approval-reset",
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
        // Steps lists the reset it repeated once.
        expect(doneById(completed).map(([id]) => id)).toEqual([
          "conversion-approval-reset",
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "trusts an approval whose allowance the node only learns of a moment later",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        // Before it is signed, right after it confirmed, then a moment later.
        const allowances = [0n, 0n];
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: confirmOutcome,
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-direct"),
              readAllowance: () =>
                Effect.sync(() => allowances.shift() ?? approval.amount),
            },
            signTransaction: (input) =>
              Effect.sync(() => signed.push(askedFor(input))).pipe(
                Effect.as(signedPayload)
              ),
          }),
          makeInput({ conversion: [approve, wrap] })
        );
        yield* Effect.repeat(Effect.yieldNow, { times: 40 });
        yield* TestClock.adjust("1 second");
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        expect(allowances).toEqual([]);
        expect(signed).toEqual([
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect("skips approving once the allowance covers the amount", () =>
    Effect.gen(function* () {
      expect(
        yield* convertWithAllowance([reset, approve, wrap], approval.amount)
      ).toEqual(["conversion-wrap", "deposit"]);
    })
  );

  it.effect("skips the reset when no allowance is left to clear", () =>
    Effect.gen(function* () {
      expect(yield* convertWithAllowance([reset, approve, wrap], 0n)).toEqual([
        "conversion-approval",
        "conversion-wrap",
        "deposit",
      ]);
    })
  );

  it.effect(
    "resets an allowance that appeared after the plan was made before approving",
    () =>
      Effect.gen(function* () {
        expect(yield* convertWithAllowance([approve, wrap], 1n)).toEqual([
          "conversion-approval-reset",
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
      })
  );

  it.effect(
    "reads the allowance again on Retry when it could not be read",
    () =>
      Effect.gen(function* () {
        let reads = 0;
        const workflow = yield* startWorkflow(
          capabilities({
            evmRpc: {
              awaitOutcome: confirmOutcome,
              broadcast: () => Effect.void,
              prepare: () => Effect.succeed("unsigned-direct"),
              readAllowance: () =>
                ++reads === 1
                  ? Effect.fail(
                      new EvmRpcError({
                        cause: null,
                        operation: "read-allowance",
                      })
                    )
                  : Effect.succeed(reads === 2 ? 0n : approval.amount),
            },
          }),
          makeInput({ conversion: [approve, wrap] })
        );

        yield* awaitState(workflow, (state) => state._tag === "SignFailed");
        yield* workflow.dispatch({ _tag: "Retry" });
        yield* awaitState(workflow, (state) => state._tag === "Completed");

        // Before the approval was signed, and once it confirmed.
        expect(reads).toBe(3);
      }).pipe(Effect.scoped)
  );

  describe("instant exit", () => {
    const requestId = Schema.decodeSync(ConfidentialHandle)(
      `0x${"ab".repeat(32)}`
    );
    const exitCommand = { address, arguments: {}, yieldId } as const;
    const instantInput = new ConfidentialTransactionWorkflowInput({
      conversion: [],
      finalizeUnwrap: { chainId: 11155111 },
      inputToken: undefined,
      ledger: makeDirectTransactionLedger(),
      preparation: {
        _tag: "Encrypt",
        amount: 7n,
        assetAddress: null,
        balance: null,
        command: exitCommand,
        conversion: null,
        instant: true,
        intent: "exit",
        requiresPermitSigner: false,
        yieldDto: {} as never,
      },
      providersDetails: [],
      walletScope,
      yieldId,
    });
    const step = (id: string, type: ActionTransaction["type"], index: number) =>
      yieldApiTransactionFixture({
        id,
        network: "ethereum",
        status: "CREATED",
        stepIndex: index,
        type,
        unsignedTransaction: "unsigned-payload",
      });
    const withdrawable = (shareAmountRaw: string) =>
      Schema.decodeSync(EarnPosition)({
        balances: [
          yieldBalanceFixture({
            amount: "",
            amountRaw: "",
            isEncrypted: true,
            pendingActions: [
              {
                intent: "manage",
                passthrough: `withdraw-${shareAmountRaw}`,
                type: "WITHDRAW",
              },
            ],
            shareAmountRaw,
            type: "withdrawable",
          }),
        ].map(zeroEncryptedBalance),
        yieldId,
      });

    it.effect(
      "finalizes the unwrap it requested in the same workflow: decrypts it, then withdraws and redeems",
      () =>
        Effect.gen(function* () {
          const previews: Array<ActionPreviewRequest> = [];
          const decrypted: Array<ConfidentialPreparation> = [];
          const read: Array<unknown> = [];
          const signed: Array<readonly [string, string, string]> = [];
          const workflow = yield* startWorkflow(
            capabilities({
              yieldOperations: {
                getYieldBalances: () =>
                  Effect.succeed(withdrawable(`0x${"cd".repeat(32)}`)).pipe(
                    Effect.map((older) => ({
                      ...older,
                      balances: [
                        ...older.balances,
                        ...withdrawable(requestId).balances,
                      ],
                    }))
                  ),
                previewAction: (request) =>
                  Effect.sync(() => previews.push(request)).pipe(
                    Effect.as(
                      request.intent === "exit"
                        ? yieldApiActionFixture({
                            address,
                            id: "unwrap-action",
                            transactions: [step("unwrap", "UNWRAP", 0)],
                            type: "UNSTAKE",
                            yieldId,
                          })
                        : yieldApiActionFixture({
                            address,
                            id: "withdraw-action",
                            transactions: [
                              step("withdraw", "WITHDRAW", 0),
                              step("redeem", "REDEEM", 1),
                            ],
                            type: "WITHDRAW",
                            yieldId,
                          })
                    )
                  ),
                submitSignedTransaction: ({ transactionId }) =>
                  Effect.succeed({
                    explorerUrl: null,
                    hash: `0x${transactionId}`,
                    status: "BROADCASTED",
                  } as never),
              },
              yieldResources: {
                getActivityAction: (id) =>
                  Effect.succeed(
                    Option.some(
                      yieldApiActionFixture({
                        address,
                        id,
                        status: "WAITING_FOR_NEXT",
                        transactions: [
                          {
                            ...step("withdraw", "WITHDRAW", 0),
                            status: "CONFIRMED",
                          },
                          step("redeem", "REDEEM", 1),
                        ],
                        yieldId,
                      })
                    )
                  ),
              },
              zama: {
                decryptCommand: (preparation) =>
                  Effect.sync(() => decrypted.push(preparation)).pipe(
                    Effect.as(preparation.command)
                  ),
                encryptCommand: ({ command }) => Effect.succeed(command),
                readUnwrapRequest: (input) =>
                  Effect.sync(() => read.push(input)).pipe(
                    Effect.as(requestId)
                  ),
              },
              signTransaction: ({ txMeta }) =>
                Effect.sync(() =>
                  signed.push([txMeta.txId, txMeta.actionId, txMeta.actionType])
                ).pipe(Effect.as(signedPayload)),
            }),
            instantInput
          );

          const completed = yield* awaitState(
            workflow,
            (state) => state._tag === "Completed"
          );

          expect(read).toEqual([
            { chainId: 11155111, hash: "0xunwrap", owner: address },
          ]);
          expect(decrypted).toEqual([
            {
              _tag: "Decrypt",
              chainId: 11155111,
              command: {
                action: "WITHDRAW",
                address,
                arguments: {},
                passthrough: `withdraw-${requestId}`,
                yieldId,
              },
              handle: requestId,
            },
          ]);
          expect(previews.map(({ intent }) => intent)).toEqual([
            "exit",
            "manage",
          ]);
          expect(doneById(completed)).toEqual([
            ["unwrap", true],
            ["withdraw", true],
            ["redeem", true],
          ]);
          // Each transaction reaches the wallet with its own action's meta.
          expect(signed).toEqual([
            ["unwrap", "unwrap-action", "UNSTAKE"],
            ["withdraw", "withdraw-action", "WITHDRAW"],
            ["redeem", "withdraw-action", "WITHDRAW"],
          ]);
          expect(completed.context.finalize).toEqual({
            done: true,
            position: 1,
          });
        }).pipe(Effect.scoped)
    );

    it.effect(
      "waits until the API lists the unwrap it requested before finalizing it",
      () =>
        Effect.gen(function* () {
          let reads = 0;
          const workflow = yield* startWorkflow(
            capabilities({
              yieldOperations: {
                getYieldBalances: () =>
                  Effect.sync(() => ++reads).pipe(
                    Effect.map((count) =>
                      count < 3
                        ? withdrawable(`0x${"cd".repeat(32)}`)
                        : withdrawable(requestId)
                    )
                  ),
                previewAction: (request) =>
                  Effect.succeed(
                    request.intent === "exit"
                      ? preparedAction([step("unwrap", "UNWRAP", 0)])
                      : preparedAction([step("withdraw", "WITHDRAW", 0)])
                  ),
                submitSignedTransaction: ({ transactionId }) =>
                  Effect.succeed({
                    explorerUrl: null,
                    hash: `0x${transactionId}`,
                    status: "BROADCASTED",
                  } as never),
              },
              zama: {
                decryptCommand: ({ command }) => Effect.succeed(command),
                encryptCommand: ({ command }) => Effect.succeed(command),
                readUnwrapRequest: () => Effect.succeed(requestId),
              },
            }),
            instantInput
          );

          const completion = yield* awaitState(
            workflow,
            (state) => state._tag === "Completed"
          ).pipe(Effect.forkScoped);
          yield* TestClock.adjust("1 minute");
          yield* Fiber.join(completion);

          expect(reads).toBe(3);
        }).pipe(Effect.scoped)
    );

    it.effect(
      "finalizes an unwrap whose submission returned no hash, from its signed transaction",
      () =>
        Effect.gen(function* () {
          const read: Array<string> = [];
          const workflow = yield* startWorkflow(
            capabilities({
              yieldOperations: {
                getYieldBalances: () => Effect.succeed(withdrawable(requestId)),
                previewAction: (request) =>
                  Effect.succeed(
                    request.intent === "exit"
                      ? preparedAction([step("unwrap", "UNWRAP", 0)])
                      : preparedAction([step("withdraw", "WITHDRAW", 0)])
                  ),
                submitSignedTransaction: () =>
                  Effect.succeed({
                    explorerUrl: null,
                    status: "BROADCASTED",
                  } as never),
              },
              zama: {
                decryptCommand: ({ command }) => Effect.succeed(command),
                encryptCommand: ({ command }) => Effect.succeed(command),
                readUnwrapRequest: ({ hash }) =>
                  Effect.sync(() => read.push(hash)).pipe(Effect.as(requestId)),
              },
            }),
            instantInput
          );

          yield* awaitState(workflow, (state) => state._tag === "Completed");

          // The signed EVM transaction's keccak256 is its hash.
          expect(read).toEqual([keccak256("0x02aa")]);
        }).pipe(Effect.scoped)
    );
  });
});
