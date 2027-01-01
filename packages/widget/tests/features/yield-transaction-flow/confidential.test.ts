import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Layer, Option, Ref, Stream } from "effect";

import {
  type DirectTransaction,
  DirectTransactionId,
} from "../../../src/domain/action/direct-transaction.ts";
import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import { SignedTransactionPayload } from "../../../src/domain/identity/identifiers.ts";
import type { Token } from "../../../src/domain/token/token.ts";
import {
  PlanConfidentialHandoff,
  PlanReviewConversion,
} from "../../../src/features/yield-transaction-flow/components/confidential-handoff.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { exitCompletion } from "../../../src/features/yield-transaction-flow/model/completion.ts";
import { getYieldTransactionStepsView } from "../../../src/features/yield-transaction-flow/model/execution.ts";
import {
  confidentialPreparationOf,
  previewRequestOf,
  type YieldFlowIntake,
} from "../../../src/features/yield-transaction-flow/model/review.ts";
import {
  type ExecutionSource,
  workflowInputOf,
} from "../../../src/features/yield-transaction-flow/model/workflow-input.ts";
import type { ActionPreviewRequest } from "../../../src/services/api/operations.ts";
import { EvmRpc, EvmRpcError } from "../../../src/services/evm-rpc/evm-rpc.ts";
/**
 * A confidential vault's Yield flow (ported from the old package's
 * `yield-flow-confidential.test.ts` and the confidential cases of
 * `yield-flow-review-page.test.ts`): what Review prepares and prices, what
 * Confirm hands Steps, and the Execution that runs it on the real
 * Transaction Workflow service.
 */
import { HistoryEntries } from "../../../src/services/navigation/router.ts";
import { DirectTransactionLedgers } from "../../../src/services/transaction-workflow/direct-transaction-ledgers.ts";
import type { TransactionExecution } from "../../../src/services/transaction-workflow/transaction-execution.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import { WalletRequestCancelledError } from "../../../src/services/wallet/wallet-errors.ts";
import type { WalletSignTransactionInput } from "../../../src/services/wallet/wallet-transactions.ts";
import { ConfidentialPreparationError } from "../../../src/services/zama/confidential-preparation.ts";
import type { ZamaService } from "../../../src/services/zama/zama-service.ts";
import { confidentialFixture } from "../../fixtures/index.ts";
import { outsideComponent } from "../../support/commands.ts";
import {
  makeTransactionWorkflowKit,
  ownerWalletState,
} from "../../support/transaction-workflow.ts";
import {
  address,
  owner,
  vault,
  vaultAction,
  vaultEnterFlow,
  vaultExitFlow,
  vaultWithdrawFlow,
} from "./fixtures.ts";

const { cUsdc, usdc } = confidentialFixture;
const signedPayload = {
  broadcasted: false,
  signedTx: SignedTransactionPayload.make("0x02aa"),
} as const;

const direct = (type: DirectTransaction["type"]): DirectTransaction => ({
  approval: null,
  chainId: 11155111,
  data: "0x00",
  id: DirectTransactionId.make(`conversion-${type.toLowerCase()}`),
  network: "ethereum-sepolia",
  to: cUsdc.address,
  type,
});

/** Zama that encrypts and decrypts nothing and finds every grant in place. */
const zamaDefaults: Partial<ZamaService["Service"]> = {
  countMissingOperatorGrants: () => Effect.succeed(0),
  decryptCommand: (preparation) => Effect.succeed(preparation.command),
  encryptCommand: (preparation) => Effect.succeed(preparation.command),
};

const convertingRpc: Partial<EvmRpc["Service"]> = {
  awaitOutcome: ({ hash }) => Effect.succeed({ _tag: "Confirmed", hash }),
  broadcast: () => Effect.void,
  prepare: () => Effect.succeed("unsigned-direct"),
};

type FlowOptions = Readonly<{
  evmRpc?: Partial<EvmRpc["Service"]>;
  previewAction?: (request: ActionPreviewRequest) => Effect.Effect<YieldAction>;
  signTransaction?: (
    input: WalletSignTransactionInput
  ) => Effect.Effect<typeof signedPayload, WalletRequestCancelledError>;
  zama?: Partial<ZamaService["Service"]>;
  /** The token the yield pays gas in; its own by default. */
  gasFeeToken?: Token;
}>;

/**
 * One confidential Flow Session over the real Transaction Workflow: the
 * Commands Review and Confirm run, and the Executions Steps would run, all
 * on one set of services and one Review's history entry.
 */
const openFlow = Effect.fn("openFlow")(function* (
  flow: YieldFlowIntake,
  options: FlowOptions = {}
) {
  const previews: Array<ActionPreviewRequest> = [];
  const kit = yield* makeTransactionWorkflowKit({
    wallet: ownerWalletState(owner),
    signing: {
      signTransaction:
        options.signTransaction ?? (() => Effect.succeed(signedPayload)),
    },
    evmRpc: { estimateFee: () => Effect.succeed(0n), ...options.evmRpc },
    yieldOperations: {
      getTransactionStatus: () =>
        Effect.succeed({ explorerUrl: null, status: "CONFIRMED" } as never),
      previewAction: (request) =>
        Effect.sync(() => previews.push(request)).pipe(
          Effect.andThen(
            options.previewAction?.(request) ?? Effect.succeed(vaultAction)
          )
        ),
      submitSignedTransaction: () =>
        Effect.succeed({
          explorerUrl: null,
          hash: null,
          status: "BROADCASTED",
        } as never),
    },
    zama: { ...zamaDefaults, ...options.zama },
  });
  const entry = {};
  const services = yield* Layer.build(
    Layer.mergeAll(
      PreviewYieldAction.layer,
      PlanReviewConversion.layer,
      PlanConfidentialHandoff.layer,
      TransactionExecutions.layer
    ).pipe(
      Layer.provide([
        DirectTransactionLedgers.layer,
        Layer.succeed(HistoryEntries, {
          urls: () => ["/review"],
          current: () => entry,
        }),
      ]),
      Layer.provideMerge(kit.layer)
    )
  );
  const provide = Effect.provide(services);
  const preparation = confidentialPreparationOf(flow, vault);
  if (preparation === null) return yield* Effect.die("not a vault's flow");

  /** Review: the prepared action (null when it failed) and its conversion. */
  const review = Effect.gen(function* () {
    const preview = yield* outsideComponent(
      (yield* PreviewYieldAction)({
        request: previewRequestOf(flow),
        confidential: preparation,
      })
    );
    const conversion = yield* outsideComponent(
      (yield* PlanReviewConversion)({
        preparation,
        owner,
        gasFeeToken: options.gasFeeToken ?? vault.mechanics.gasFeeToken,
      })
    );
    return {
      prepared: preview._tag === "Previewed" ? preview.action : null,
      conversion,
    };
  }).pipe(provide);

  /** Review, then Confirm: the Handoff's source Steps runs. */
  const confirm = Effect.gen(function* () {
    const { prepared } = yield* review;
    return yield* outsideComponent(
      (yield* PlanConfidentialHandoff)({ preparation, prepared, owner })
    );
  }).pipe(provide);

  /** Steps' Execution of `source`, until `reached`: leaving Steps ends it. */
  const runUntil = (
    source: ExecutionSource,
    reached: (execution: TransactionExecution) => boolean
  ) =>
    TransactionExecutions.use((executions) =>
      executions
        .run(
          "execution",
          workflowInputOf({
            flow,
            source,
            subject: { yieldDto: vault, validators: [] },
            owner,
          })
        )
        .pipe(
          Stream.filter(reached),
          Stream.runHead,
          Effect.map(Option.getOrThrow)
        )
    ).pipe(provide);

  return { review, confirm, runUntil, previews } as const;
});

const preparationOf = (source: ExecutionSource) =>
  source._tag === "Prepare" ? source.preparation : null;

const completed = (state: TransactionExecution) => state.phase === "completed";

const signedIds =
  (signed: Array<string>) => (input: WalletSignTransactionInput) =>
    // A Direct Transaction's ID follows its send's.
    Effect.sync(() => signed.push(input.txMeta.txId.replace(/^.*:/, ""))).pipe(
      Effect.as(signedPayload)
    );

describe("confidential vault Review", () => {
  it.effect(
    "prepares a cUSDC deposit's encrypted action, whose API gas needs no conversion",
    () =>
      Effect.gen(function* () {
        const flow = yield* openFlow(vaultEnterFlow("asset"), {
          zama: {
            // Review never checks the hidden balance: revealing it may ask
            // for a permit.
            checkConfidentialBalance: () =>
              Effect.die("Review must not check the hidden balance"),
            encryptCommand: ({ command }) =>
              Effect.succeed({
                ...command,
                arguments: {
                  ...command.arguments,
                  encryptedAmount: "0xamount",
                },
              }),
          },
        });

        const { prepared, conversion } = yield* flow.review;

        expect(prepared).toEqual(vaultAction);
        expect(conversion).toEqual({ pending: [], gas: "0" });
        expect(flow.previews).toEqual([
          {
            command: expect.objectContaining({
              arguments: expect.objectContaining({
                encryptedAmount: "0xamount",
              }),
            }),
            intent: "enter",
          },
        ]);
      })
  );

  it.effect(
    "prices an underlying deposit's approve and wrap, assuming a wrap's gas until its approval lands",
    () =>
      Effect.gen(function* () {
        const estimated: Array<
          Parameters<EvmRpc["Service"]["estimateFee"]>[0]
        > = [];
        const flow = yield* openFlow(vaultEnterFlow("underlying"), {
          evmRpc: {
            estimateFee: (input) =>
              Effect.sync(() => estimated.push(input)).pipe(
                Effect.as(2_000_000_000_000_000n)
              ),
          },
          zama: {
            planConversion: () =>
              Effect.succeed([direct("APPROVAL"), direct("WRAP")]),
          },
        });

        const { conversion } = yield* flow.review;

        expect(conversion).toEqual({
          pending: ["APPROVAL", "WRAP"],
          gas: "0.002",
        });
        expect(
          estimated.map(({ from, transactions }) => ({
            fallbackGas: transactions.map(({ fallbackGas }) => fallbackGas),
            from,
          }))
        ).toEqual([{ fallbackGas: [null, 400_000n], from: address }]);
      })
  );

  it.effect("lists an approve and wrap whose gas can't be estimated", () =>
    Effect.gen(function* () {
      const flow = yield* openFlow(vaultEnterFlow("underlying"), {
        evmRpc: {
          estimateFee: () =>
            Effect.fail(
              new EvmRpcError({ cause: "offline", operation: "estimate-fee" })
            ),
        },
        zama: {
          planConversion: () =>
            Effect.succeed([direct("APPROVAL"), direct("WRAP")]),
        },
      });

      const { conversion } = yield* flow.review;

      expect(conversion).toEqual({ pending: ["APPROVAL", "WRAP"], gas: null });
    })
  );

  it.effect(
    "cannot price an approve and wrap in a gas token other than the chain's own",
    () =>
      Effect.gen(function* () {
        const flow = yield* openFlow(vaultEnterFlow("underlying"), {
          gasFeeToken: vault.token,
          zama: {
            planConversion: () =>
              Effect.succeed([direct("APPROVAL"), direct("WRAP")]),
          },
        });

        const { conversion } = yield* flow.review;

        expect(conversion).toEqual({
          pending: ["APPROVAL", "WRAP"],
          gas: null,
        });
      })
  );

  it.effect.each([
    ["a private withdrawal at the API's gas", undefined, "0"],
    [
      "an instant withdrawal unpriced, its finishing withdrawal unknown",
      confidentialFixture.usdc.address,
      null,
    ],
  ] as const)("prices %s", ([, outputToken, gas]) =>
    Effect.gen(function* () {
      const flow = yield* openFlow(vaultExitFlow(outputToken));

      const { conversion } = yield* flow.review;

      expect(conversion).toEqual({ pending: [], gas });
      expect(flow.previews.map(({ intent }) => intent)).toEqual(["exit"]);
    })
  );

  it.effect(
    "has no action once preparing fails, and Confirm leaves it for Steps to prepare",
    () =>
      Effect.gen(function* () {
        const flow = yield* openFlow(vaultEnterFlow("asset"), {
          previewAction: () => Effect.die("nothing to preview"),
          zama: {
            encryptCommand: () =>
              Effect.fail(
                new ConfidentialPreparationError({
                  cause: null,
                  message: "Zama encrypt failed.",
                  retryable: true,
                })
              ),
          },
        });

        const source = yield* flow.confirm;

        expect(source).toMatchObject({ _tag: "Prepare", prepared: null });
      })
  );
});

describe("confidential vault Confirm", () => {
  it("reports a finished exit as Review showed it: in its Exit Unit, beside its Exit Receive Token", () => {
    const shareToken = { ...confidentialFixture.cShare };
    const exit = (outputToken?: string) => {
      const flow = vaultExitFlow(outputToken);
      if (flow._tag !== "Exit") throw new Error("not an exit");
      return {
        ...flow,
        intake: {
          ...flow.intake,
          receiveToken: outputToken
            ? { address: outputToken, symbol: usdc.symbol }
            : null,
          request: {
            ...flow.intake.request,
            arguments: { ...flow.intake.request.arguments, amount: "2" },
          },
          unstakeToken: shareToken,
        },
      } as typeof flow;
    };
    const instant = exitCompletion(exit(usdc.address), vault);
    const queued = exitCompletion(exit(), vault);

    expect(instant).toMatchObject({
      batched: false,
      receiveToken: { symbol: usdc.symbol },
      token: { symbol: confidentialFixture.cShare.symbol },
    });
    expect(instant.amount.toFixed()).toBe("2");
    expect(queued).toMatchObject({
      batched: true,
      receiveToken: null,
      token: { symbol: confidentialFixture.cShare.symbol },
    });
    expect(queued.amount.toFixed()).toBe("2");
  });

  it.effect(
    "finalizes an instant exit's unwrap in its own workflow, and leaves a private exit to its batch",
    () =>
      Effect.gen(function* () {
        const finalizeOf = (flow: YieldFlowIntake) =>
          Effect.gen(function* () {
            const source = yield* (yield* openFlow(flow)).confirm;
            const input = workflowInputOf({
              flow,
              source,
              subject: { yieldDto: vault, validators: [] },
              owner,
            });
            return input._tag === "Confidential" ? input.finalizeUnwrap : null;
          });

        expect(yield* finalizeOf(vaultExitFlow(usdc.address))).toEqual({
          chainId: 11155111,
        });
        expect(yield* finalizeOf(vaultExitFlow())).toBeNull();
      })
  );

  it.effect(
    "plans a private exit's missing operator grants, so Steps lists them at once",
    () =>
      Effect.gen(function* () {
        const checked: Array<unknown> = [];
        const flow = yield* openFlow(vaultExitFlow(), {
          zama: {
            countMissingOperatorGrants: (input) =>
              Effect.sync(() => checked.push(input)).pipe(Effect.as(2)),
          },
        });

        const source = yield* flow.confirm;

        expect(checked).toEqual([
          {
            chainId: 11155111,
            operator: confidentialFixture.router,
            owner: address,
            tokens: [confidentialFixture.cShare.address],
          },
        ]);
        expect(source._tag === "Prepare" && source.plannedStepTypes).toEqual([
          "SET_OPERATOR",
          "SET_OPERATOR",
          "REDEEM",
        ]);
      })
  );

  it.effect(
    "hands Steps a cUSDC deposit's encryption, its hidden balance still to check",
    () =>
      Effect.gen(function* () {
        const source = yield* (yield* openFlow(vaultEnterFlow("asset")))
          .confirm;

        expect(preparationOf(source)).toMatchObject({
          _tag: "Encrypt",
          amount: 5_000_000n,
          assetAddress: cUsdc.address,
          balance: { chainId: 11155111, token: { address: cUsdc.address } },
          conversion: null,
          intent: "enter",
          requiresPermitSigner: true,
        });
      })
  );

  it.effect("hands Steps the conversion of an underlying deposit", () =>
    Effect.gen(function* () {
      const flow = yield* openFlow(vaultEnterFlow("underlying"), {
        zama: { planConversion: () => Effect.succeed([direct("WRAP")]) },
      });

      const source = yield* flow.confirm;

      expect(preparationOf(source)).toMatchObject({
        _tag: "Encrypt",
        balance: null,
        conversion: {
          chainId: 11155111,
          underlying: usdc.address,
          wrapper: cUsdc.address,
        },
      });
      expect(source._tag === "Prepare" && source.conversion).toEqual([
        direct("WRAP"),
      ]);
    })
  );

  it.effect("hands Steps the encryption of an exit's shares", () =>
    Effect.gen(function* () {
      const source = yield* (yield* openFlow(vaultExitFlow())).confirm;

      expect(preparationOf(source)).toMatchObject({
        _tag: "Encrypt",
        amount: 7_000_000n,
        balance: null,
        conversion: null,
        instant: false,
        intent: "exit",
        requiresPermitSigner: false,
      });
    })
  );

  it.effect("hands Steps the public decryption of an unwrap withdrawal", () =>
    Effect.gen(function* () {
      const source = yield* (yield* openFlow(vaultWithdrawFlow())).confirm;

      expect(preparationOf(source)).toMatchObject({
        _tag: "Decrypt",
        chainId: 11155111,
        handle: `0x${"ab".repeat(32)}`,
        command: { action: "WITHDRAW", passthrough: "unwrap" },
      });
    })
  );
});

describe("confidential vault Execution", () => {
  it.effect(
    "plans the conversion when the user confirms, so Steps lists it at once",
    () =>
      Effect.gen(function* () {
        const events: Array<string> = [];
        const flow = yield* openFlow(vaultEnterFlow("underlying"), {
          zama: {
            // Steps stays preparing.
            checkConfidentialBalance: () => Effect.never,
            planConversion: () =>
              Effect.sync(() => events.push("plan")).pipe(
                Effect.as([
                  direct("RESET_APPROVAL"),
                  direct("APPROVAL"),
                  direct("WRAP"),
                ])
              ),
          },
        });

        const source = yield* flow.confirm;
        events.push("confirmed");
        const preparing = yield* flow.runUntil(
          source,
          (state) => state.phase === "preparing" && state.failure === null
        );

        // Review plans it to price it, then Confirm plans it for Steps.
        expect(events).toEqual(["plan", "plan", "confirmed"]);
        expect(
          getYieldTransactionStepsView(preparing, {
            plannedStepTypes: ["DEPOSIT"],
            yieldId: vault.id,
          }).txStates.map(({ type }) => type)
        ).toEqual(["ENCRYPT", "RESET_APPROVAL", "APPROVAL", "WRAP", "DEPOSIT"]);
      })
  );

  it.effect(
    "runs the request Review previewed, then approves, wraps, and deposits",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const planned: Array<unknown> = [];
        const flow = yield* openFlow(vaultEnterFlow("underlying"), {
          evmRpc: convertingRpc,
          signTransaction: signedIds(signed),
          zama: {
            planConversion: (input) =>
              Effect.sync(() => planned.push(input)).pipe(
                Effect.as([direct("APPROVAL"), direct("WRAP")])
              ),
            encryptCommand: ({ command }) =>
              Effect.succeed({
                ...command,
                arguments: { encryptedAmount: "0xamount" },
              }),
          },
        });

        yield* flow.runUntil(yield* flow.confirm, completed);

        const conversionPlan = {
          amount: 5_000_000n,
          conversion: {
            chainId: 11155111,
            underlying: usdc.address,
            wrapper: cUsdc.address,
          },
          network: vault.network,
          owner: address,
        };
        // Once for Review's gas, once for Steps.
        expect(planned).toEqual([conversionPlan, conversionPlan]);
        expect(flow.previews.map(({ command }) => command.arguments)).toEqual([
          { encryptedAmount: "0xamount" },
        ]);
        expect(signed).toEqual([
          "conversion-approval",
          "conversion-wrap",
          "deposit",
        ]);
      })
  );

  it.effect(
    "neither re-reads the allowance nor wraps again when the user confirms after leaving Steps mid-wrap",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const waiting = yield* Deferred.make<void>();
        const plans = yield* Ref.make(0);
        const flow = yield* openFlow(vaultEnterFlow("underlying"), {
          evmRpc: {
            ...convertingRpc,
            // The first Steps is left while the wrap waits for its receipt.
            awaitOutcome: ({ hash }) =>
              Deferred.isDone(waiting).pipe(
                Effect.flatMap((resumed) =>
                  resumed
                    ? Effect.succeed({ _tag: "Confirmed" as const, hash })
                    : Deferred.succeed(waiting, undefined).pipe(
                        Effect.andThen(Effect.never)
                      )
                )
              ),
          },
          signTransaction: signedIds(signed),
          zama: {
            planConversion: () =>
              Ref.update(plans, (n) => n + 1).pipe(Effect.as([direct("WRAP")])),
          },
        });

        const first = yield* flow.confirm;
        yield* flow
          .runUntil(first, completed)
          .pipe(Effect.raceFirst(Deferred.await(waiting)));
        const second = yield* flow.confirm;
        yield* flow.runUntil(second, completed);

        // Only the first Review and Confirm read it, before the wrap was sent.
        expect(yield* Ref.get(plans)).toBe(2);
        expect(signed).toEqual(["conversion-wrap", "deposit"]);
      })
  );

  it.effect(
    "does not wrap again when the user confirms after the deposit was cancelled",
    () =>
      Effect.gen(function* () {
        const signed: Array<string> = [];
        const flow = yield* openFlow(vaultEnterFlow("underlying"), {
          evmRpc: convertingRpc,
          signTransaction: (input) =>
            input.txMeta.txId === "deposit" &&
            !signed.includes("cancelled-deposit")
              ? Effect.sync(() => signed.push("cancelled-deposit")).pipe(
                  Effect.andThen(
                    Effect.fail(
                      new WalletRequestCancelledError({
                        operation: "transaction",
                      })
                    )
                  )
                )
              : signedIds(signed)(input),
          zama: { planConversion: () => Effect.succeed([direct("WRAP")]) },
        });

        yield* flow.runUntil(
          yield* flow.confirm,
          (state) => state.phase === "signing" && state.failure !== null
        );
        yield* flow.runUntil(yield* flow.confirm, completed);

        expect(signed).toEqual([
          "conversion-wrap",
          "cancelled-deposit",
          "deposit",
        ]);
      })
  );
});
