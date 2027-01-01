/**
 * A Safe's proposals at the Transaction Workflow seam, over the Safe's own
 * Wallet Signer: its owners can execute one after the user left Steps, closed
 * the page, or let the step expire.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { TransactionStatus } from "@safe-global/safe-apps-sdk";
import {
  DateTime,
  Effect,
  Fiber,
  Layer,
  Option,
  Schema,
  Scope,
  Stream,
} from "effect";
import { TestClock } from "effect/testing";
import { zeroAddress } from "viem";

import type { ActionTransaction } from "../../../src/domain/earn/action-models.ts";
import {
  TransactionHash,
  WalletAddress,
} from "../../../src/domain/identity/identifiers.ts";
import {
  WalletScopeKey,
  walletScopeOwnerKey,
} from "../../../src/domain/wallet/wallet-scope.ts";
import { MemoryStorage } from "../../../src/services/persistence/page-storage.ts";
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import type { TransactionWorkflowState } from "../../../src/services/transaction-workflow/internal/state.ts";
import { makeYieldTransactionWorkflowInput } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { TransactionWorkflowService } from "../../../src/services/transaction-workflow/transaction-workflow-service.ts";
import { makeSafeSigner } from "../../../src/services/wallet/internal/adapters/safe/signer.ts";
import type { YieldTransactionMeta } from "../../../src/services/wallet/wallet-transactions.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";
import { makeConnectedWalletState } from "../../fixtures/wallet-state.ts";
import { ownedTransaction } from "../../support/connector-signer.ts";
import { makeTransactionWorkflowTestKit } from "../../support/transaction-workflow-test-kit.ts";

const address = Schema.decodeSync(WalletAddress)(zeroAddress);
const walletScope = new WalletScopeKey({ address, network: "ethereum" });
const transactionHash = TransactionHash.make(`0x${"1".repeat(64)}`);
const payload = JSON.stringify({
  chainId: 1,
  data: "0x1234",
  from: zeroAddress,
  gasLimit: "21000",
  gasPrice: "1",
  nonce: 1,
  to: zeroAddress,
  type: 0,
});
const submission = {
  payload: { hash: transactionHash },
  transactionId: "deposit",
};

const pending = { txStatus: TransactionStatus.AWAITING_CONFIRMATIONS };
const failed = { txStatus: TransactionStatus.FAILED };
const executed = {
  txHash: transactionHash,
  txStatus: TransactionStatus.SUCCESS,
};

const step = (id: string, overrides: Partial<ActionTransaction>) =>
  yieldApiTransactionFixture({
    id,
    network: "ethereum",
    status: "CREATED",
    unsignedTransaction: payload,
    ...overrides,
  });
/** An action whose approval confirmed and whose deposit is its next step. */
const actionWith = (deposit: Partial<ActionTransaction> = {}) =>
  yieldApiActionFixture({
    address,
    id: "yield-action-1",
    status: "WAITING_FOR_NEXT",
    transactions: [
      step("approval", { status: "CONFIRMED", stepIndex: 0 }),
      step("deposit", { stepIndex: 1, ...deposit }),
    ],
  });

const settle = Effect.repeat(Effect.yieldNow, { times: 40 });
/** Lets time pass in steps no longer than the signer's pace. */
const pass = (seconds: number): Effect.Effect<void> =>
  Effect.gen(function* () {
    for (let left = seconds; left > 0; left -= 7) {
      yield* TestClock.adjust(`${Math.min(7, left)} seconds`);
      yield* Effect.repeat(Effect.yieldNow, { times: 10 });
    }
  });

/** A Safe that gives every proposal `status`, which the test changes. */
const makeSafe = (storage: Storage, status: object) => {
  const safe = { status };
  const getBySafeTxHash = vi.fn(async () => safe.status);
  const send = vi.fn(async () => ({ safeTxHash: "safe-1" }));
  const signer = makeSafeSigner({
    getProvider: () => Promise.reject(new Error("unused")),
    storage: () => storage,
    transactions: { getBySafeTxHash, send },
  });
  return { getBySafeTxHash, safe, send, signer } as const;
};

/** Storage in which a page the user closed left the deposit proposed. */
const leftProposed = Effect.gen(function* () {
  const storage = new MemoryStorage();
  const signing = yield* makeSafe(storage, pending)
    .signer.signTransaction({
      ...ownedTransaction({ address, network: "ethereum", tx: payload }),
      externalRequest: true,
      txMeta: { txId: "deposit" } as unknown as YieldTransactionMeta,
    })
    .pipe(Effect.forkChild({ startImmediately: true }));
  yield* settle;
  yield* Fiber.interrupt(signing);
  return storage;
});

/** The widget on a new page, connected to the Safe from its start. */
const openPage = Effect.fn("test.openPage")(function* (
  storage: Storage,
  status: object,
  action = actionWith()
) {
  const { signer, ...safe } = makeSafe(storage, status);
  const connected = makeConnectedWalletState(walletScope);
  /** Who submitted the deposit's hash: the flow, or the background. */
  const submitted: Array<Readonly<{ by: string; command: unknown }>> = [];
  const submit = (by: string) => (command: unknown) =>
    Effect.sync(() => {
      submitted.push({ by, command });
      return {
        explorerUrl: null,
        hash: transactionHash,
        status: "BROADCASTED",
      } as never;
    });
  const kit = yield* makeTransactionWorkflowTestKit({
    initialWalletState: {
      ...connected,
      connection: { ...connected.connection, connector: signer as never },
    },
    wallet: {
      signTransaction: ({ expectedOwner, ...input }) =>
        signer.signTransaction({ ...input, owner: expectedOwner }),
    },
    yieldOperations: {
      getTransactionStatus: () =>
        Effect.succeed({ explorerUrl: null, status: "CONFIRMED" } as never),
      submitTransactionHash: submit("flow"),
      submitTransactionHashInBackground: submit("background"),
    },
    yieldResources: {
      getActivityAction: () => Effect.succeed(Option.some(action)),
    },
  });
  const services = yield* Layer.build(kit.layer);
  const scope = yield* Scope.Scope;
  yield* settle;

  /** Continues the action from Activity. */
  const start = Effect.gen(function* () {
    const machine = yield* TransactionWorkflowService.use(({ make }) =>
      make(
        makeYieldTransactionWorkflowInput({
          action,
          inputToken: undefined,
          previewedAt: null,
          providersDetails: [],
          walletScope,
        })
      )
    ).pipe(Effect.provide(services), Scope.provide(scope));
    yield* settle;
    return {
      reach: (tag: TransactionWorkflowState["_tag"]) =>
        machine.states.pipe(
          Stream.filter((state) => state._tag === tag),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
          Effect.map(projectTransactionExecution)
        ),
      retry: machine.dispatch({ _tag: "Retry" }),
    } as const;
  });
  return {
    ...safe,
    events: kit.events.publishedEvents,
    start,
    submitted,
  } as const;
});

describe("a Safe's proposal no Execution follows", () => {
  it.effect("is registered at connect, once, when it was executed", () =>
    Effect.gen(function* () {
      const storage = yield* leftProposed;
      const page = yield* openPage(storage, executed);

      expect(page.submitted).toEqual([
        { by: "background", command: submission },
      ]);
      // Activity reads again what it showed as unsent.
      expect(yield* page.events).toEqual([
        {
          _tag: "TransactionWorkflowResourcesChanged",
          owner: walletScopeOwnerKey(walletScope),
          workflowKind: "Yield",
        },
      ]);

      const next = yield* openPage(storage, executed);
      expect(next.getBySafeTxHash).not.toHaveBeenCalled();
      expect(next.submitted).toEqual([]);
    })
  );

  it.effect("is looked at again while the Safe stays connected", () =>
    Effect.gen(function* () {
      const page = yield* openPage(yield* leftProposed, pending);
      expect(page.getBySafeTxHash).toHaveBeenCalledOnce();
      page.safe.status = executed;
      yield* pass(60);
      expect(page.submitted).toEqual([]);

      yield* pass(240);
      expect(page.submitted).toEqual([
        { by: "background", command: submission },
      ]);
    })
  );

  it.effect("is left to the Execution that still follows it", () =>
    Effect.gen(function* () {
      const page = yield* openPage(yield* leftProposed, pending);
      const execution = yield* page.start;
      yield* pass(294);
      page.safe.status = executed;
      // The background looks a second before the Execution does.
      yield* pass(6);
      expect(page.submitted).toEqual([]);

      yield* pass(1);
      yield* execution.reach("Completed");
      expect(page.submitted).toEqual([{ by: "flow", command: submission }]);
    })
  );

  it.effect("is registered once Steps stopped looking, and Retry goes on", () =>
    Effect.gen(function* () {
      const page = yield* openPage(yield* leftProposed, pending);
      const execution = yield* page.start;
      yield* pass(847);
      expect(yield* execution.reach("SignFailed")).toMatchObject({
        failure: null,
        walletRequest: "proposed",
      });
      page.safe.status = executed;
      yield* pass(60);
      expect(page.submitted).toEqual([
        { by: "background", command: submission },
      ]);

      yield* execution.retry;
      const { transactions } = yield* execution.reach("Completed");
      expect(transactions[1]?.hash).toBe(transactionHash);
      expect(page.send).not.toHaveBeenCalled();
    })
  );
});

describe("a step that expired after it was proposed to a Safe", () => {
  // The test clock starts at the epoch: the deadline has passed.
  const expired = actionWith({ expiresAt: DateTime.makeUnsafe(0) });

  it.effect("is confirmed once its owners executed it", () =>
    Effect.gen(function* () {
      const page = yield* openPage(yield* leftProposed, pending, expired);
      const execution = yield* page.start;
      expect(yield* execution.reach("Signing")).toMatchObject({
        failure: null,
        walletRequest: "asked",
      });
      page.safe.status = executed;
      yield* pass(7);

      const { transactions } = yield* execution.reach("Completed");
      expect(transactions[1]?.hash).toBe(transactionHash);
      expect(page.send).not.toHaveBeenCalled();
    })
  );

  it.effect("needs a new Review once it failed, never a new proposal", () =>
    Effect.gen(function* () {
      const page = yield* openPage(yield* leftProposed, pending, expired);
      const execution = yield* page.start;
      page.safe.status = failed;
      yield* pass(7);

      expect(yield* execution.reach("SignFailed")).toMatchObject({
        failure: { _tag: "NextStepExpired" },
        retryable: false,
      });
      expect(page.send).not.toHaveBeenCalled();
    })
  );
});
