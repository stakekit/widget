import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import {
  type DirectTransaction,
  DirectTransactionId,
  makeErc20Approval,
} from "../../../src/domain/action/direct-transaction";
import {
  TransactionHash,
  TransactionWorkflowId,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope";
import { getYieldTransactionStepsView } from "../../../src/features/yield-transaction-flow/model/yield-transaction-workflow";
import {
  attachPreparedYieldAction,
  initializeTransactionWorkflow,
} from "../../../src/services/transaction-workflow/internal/model";
import {
  ConfidentialTransactionWorkflowInput,
  makeDirectTransactionLedger,
  makeTransactionSignError,
  makeYieldTransactionWorkflowInput,
  TransactionConfirmationError,
  TransactionExternalRequestError,
  TransactionPrepareError,
  type TransactionSignFailureReason,
  type TransactionWorkflowState,
} from "../../../src/services/transaction-workflow/transaction-workflow-model";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const yieldId = Schema.decodeSync(YieldId)("zama-vault");
const walletScope = new WalletScopeKey({ address, network: "ethereum" });

const approval = {
  amount: 5n,
  chainId: 11155111,
  network: "ethereum",
  owner: address as `0x${string}`,
  spender: "0x00000000000000000000000000000000000000c0",
  token: "0x00000000000000000000000000000000000000a0",
} as const;
const reset = makeErc20Approval({
  ...approval,
  id: DirectTransactionId.make("conversion-approval"),
  type: "RESET_APPROVAL",
});
const approve = makeErc20Approval({
  ...approval,
  id: DirectTransactionId.make("conversion-approval"),
  type: "APPROVAL",
});
const wrap: DirectTransaction = {
  approval: null,
  chainId: 11155111,
  data: "0x00",
  id: DirectTransactionId.make("conversion-wrap"),
  network: "ethereum",
  to: approval.spender,
  type: "WRAP",
};

const makeInput = (conversion: ReadonlyArray<DirectTransaction>) =>
  new ConfidentialTransactionWorkflowInput({
    conversion,
    inputToken: undefined,
    ledger: makeDirectTransactionLedger(),
    preparation: {
      _tag: "Encrypt",
      amount: 5n,
      assetAddress: null,
      balance: null,
      command: { address, yieldId },
      conversion: null,
      instant: false,
      intent: "enter",
      requiresPermitSigner: true,
      yieldDto: {} as never,
    },
    providersDetails: [],
    walletScope,
    yieldId,
  });

const view = (state: TransactionWorkflowState) =>
  getYieldTransactionStepsView(state, {
    plannedStepTypes: ["DEPOSIT"],
    yieldId,
  });

const rows = (state: TransactionWorkflowState) => {
  const { numbered, retryable, txStates } = view(state);
  return {
    numbered,
    retryable,
    rows: txStates.map(({ done, phases, rejected, type }) => [
      type,
      phases.sign,
      phases.confirm,
      done,
      rejected,
    ]),
  };
};

const deposit = yieldApiTransactionFixture({
  id: "deposit-tx",
  network: "ethereum",
  status: "CREATED",
  type: "DEPOSIT",
});

const prepare = (state: TransactionWorkflowState) =>
  attachPreparedYieldAction({
    context: state.context,
    prepared: makeYieldTransactionWorkflowInput({
      action: yieldApiActionFixture({
        address,
        transactions: [deposit],
        yieldId,
      }),
      inputToken: undefined,
      providersDetails: [],
      walletScope,
    }),
  });

describe("Yield Steps view", () => {
  it("lists the reset, approval, wrap and an idle deposit as soon as Steps opens", () => {
    const preparing = initializeTransactionWorkflow(
      makeInput([reset, approve, wrap])
    );

    expect(rows(preparing)).toEqual({
      // The API action's steps are known only once prepared, so no count.
      numbered: false,
      retryable: false,
      rows: [
        ["ENCRYPT", "active", "idle", false, false],
        ["RESET_APPROVAL", "idle", "idle", false, false],
        ["APPROVAL", "idle", "idle", false, false],
        ["WRAP", "idle", "idle", false, false],
        ["DEPOSIT", "idle", "idle", false, false],
      ],
    });
  });

  it("shows a wrap its Ledger confirmed as done", () => {
    const preparing = initializeTransactionWorkflow(
      makeInput([wrap]),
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

    expect(rows(preparing).rows.slice(1, 2)).toEqual([
      ["WRAP", "done", "done", true, false],
    ]);
  });

  it("replaces the deposit placeholder with the prepared transactions", () => {
    const context = prepare(initializeTransactionWorkflow(makeInput([wrap])));

    expect(
      view({ _tag: "Signing", context }).txStates.map(({ id }) => id)
    ).toEqual(["prepare-encrypt", "conversion-wrap", "deposit-tx"]);
  });

  it("is resumable from Activity only once an API transaction is done", () => {
    const ledger = new Map([
      [
        wrap.id,
        {
          _tag: "Confirmed" as const,
          hash: TransactionHash.make("0x01"),
          transaction: wrap,
        },
      ],
    ]);
    const prepared = prepare(
      initializeTransactionWorkflow(makeInput([approve, wrap]), ledger)
    );
    // The approval was skipped: done without signing, like the wrap's Ledger.
    const directDone = {
      ...prepared,
      batches: prepared.batches.map((batch) => ({
        ...batch,
        transactions: batch.transactions.map((transaction) =>
          transaction.source._tag === "Direct"
            ? { ...transaction, state: { _tag: "Skipped" as const } }
            : transaction
        ),
      })),
    };
    const apiDone = {
      ...directDone,
      batches: directDone.batches.map((batch) => ({
        ...batch,
        transactions: batch.transactions.map((transaction) => ({
          ...transaction,
          state: {
            _tag: "Confirmed" as const,
            hash: null,
            link: null,
            sent: true,
          },
        })),
      })),
    };

    expect(
      [prepared, directDone, apiDone].map(
        (context) => view({ _tag: "Signing", context }).resumable
      )
    ).toEqual([false, false, true]);
  });

  it("promises nothing more once a later step can never be signed", () => {
    const { context } = initializeTransactionWorkflow(
      makeYieldTransactionWorkflowInput({
        action: yieldApiActionFixture({
          address,
          status: "WAITING_FOR_NEXT",
          transactions: [
            yieldApiTransactionFixture({
              id: "approval-tx",
              network: "ethereum",
              status: "CONFIRMED",
              stepIndex: 0,
              type: "APPROVAL",
            }),
            { ...deposit, stepIndex: 1 },
          ],
          yieldId,
        }),
        inputToken: undefined,
        providersDetails: [],
        walletScope,
      })
    );
    const failedWith = (reason: TransactionSignFailureReason) => {
      const { awaitsWallet, resumable } = view({
        _tag: "SignFailed",
        context,
        error: makeTransactionSignError({
          batchId: "yield",
          network: "ethereum",
          reason,
          transactionId: deposit.id,
          workflowId: TransactionWorkflowId.make("w"),
        }),
      });
      return { awaitsWallet, resumable };
    };

    expect(
      failedWith({ _tag: "WalletRequestCancelled", operation: "transaction" })
    ).toEqual({ awaitsWallet: true, resumable: true });
    for (const _tag of ["NextStepExpired", "NextStepInvalid"] as const) {
      expect(failedWith({ _tag })).toEqual({
        awaitsWallet: false,
        resumable: false,
      });
    }
    const ended = view({
      _tag: "ExternalEnded",
      context,
      error: new TransactionExternalRequestError({
        batchId: "yield",
        message: "rejected",
        outcome: "REJECTED",
        transactionId: deposit.id,
        workflowId: TransactionWorkflowId.make("w"),
      }),
    });
    expect(ended).toMatchObject({ awaitsWallet: false, resumable: false });
  });

  it("links a transaction once it is broadcast, and no longer offers to cancel", () => {
    const prepared = prepare(initializeTransactionWorkflow(makeInput([])));
    const hash = TransactionHash.make("0xabc");
    const broadcast = {
      ...prepared,
      batches: prepared.batches.map((batch) => ({
        ...batch,
        transactions: batch.transactions.map((transaction) => ({
          ...transaction,
          state: {
            _tag: "Broadcast" as const,
            hash,
            link: "https://etherscan.io/tx/0xabc",
            sent: true,
            submitted: true as const,
          },
        })),
      })),
    };

    const signing = view({ _tag: "Signing", context: prepared });
    const confirming = view({ _tag: "Confirming", context: broadcast });

    expect(signing.sent).toBe(false);
    expect(confirming.sent).toBe(true);
    expect(
      confirming.txStates.map(({ explorerUrl, hash, id, phases }) => [
        id,
        phases.confirm,
        explorerUrl,
        hash,
      ])
    ).toEqual([
      ["prepare-encrypt", "done", null, null],
      ["deposit-tx", "active", "https://etherscan.io/tx/0xabc", hash],
    ]);
  });

  it("does not offer to cancel a transaction the API reports confirmed without a local hash", () => {
    const prepared = attachPreparedYieldAction({
      context: initializeTransactionWorkflow(makeInput([])).context,
      prepared: makeYieldTransactionWorkflowInput({
        action: yieldApiActionFixture({
          address,
          transactions: [
            yieldApiTransactionFixture({
              id: "approval-tx",
              network: "ethereum",
              status: "CONFIRMED",
              type: "APPROVAL",
            }),
            deposit,
          ],
          yieldId,
        }),
        inputToken: undefined,
        providersDetails: [],
        walletScope,
      }),
    });

    expect(view({ _tag: "Signing", context: prepared }).sent).toBe(true);
  });

  it("shows a preparation the API rejected as final", () => {
    const { context } = initializeTransactionWorkflow(makeInput([]));

    expect(
      rows({
        _tag: "PrepareFailed",
        context,
        error: new TransactionPrepareError({
          cause: null,
          message: "invalid",
          retryable: false,
          workflowId: TransactionWorkflowId.make("w"),
        }),
      })
    ).toMatchObject({
      retryable: false,
      rows: [
        ["ENCRYPT", "failed", "idle", false, true],
        ["DEPOSIT", "idle", "idle", false, false],
      ],
    });
  });

  it("offers Retry for a wrap whose confirmation failed after preparation", () => {
    const context = prepare(initializeTransactionWorkflow(makeInput([wrap])));

    expect(
      rows({
        _tag: "ConfirmationFailed",
        context,
        error: new TransactionConfirmationError({
          batchId: "yield",
          message: "receipt unavailable",
          network: "ethereum",
          outcome: "Unconfirmed",
          reason: null,
          transactionId: wrap.id,
          workflowId: TransactionWorkflowId.make("w"),
        }),
      })
    ).toMatchObject({
      retryable: true,
      rows: [
        ["ENCRYPT", "done", "done", true, false],
        ["WRAP", "done", "failed", false, false],
        ["DEPOSIT", "idle", "idle", false, false],
      ],
    });
  });

  it("lists an instant exit's finalize from the start, and keeps it while the unwrap confirms", () => {
    const planned = ["UNWRAP", "DECRYPT", "WITHDRAW", "REDEEM"] as const;
    const instantRows = (state: TransactionWorkflowState) =>
      getYieldTransactionStepsView(state, {
        plannedStepTypes: planned,
        yieldId,
      }).txStates.map(({ done, phases, type }) => [type, phases.sign, done]);
    const preparing = initializeTransactionWorkflow(makeInput([]));
    const step = (id: string, type: "REDEEM" | "UNWRAP" | "WITHDRAW") =>
      yieldApiTransactionFixture({
        id,
        network: "ethereum",
        status: "CREATED",
        type,
      });
    const attach = (
      context: TransactionWorkflowState["context"],
      transactions: ReadonlyArray<ReturnType<typeof step>>
    ) =>
      attachPreparedYieldAction({
        context,
        prepared: makeYieldTransactionWorkflowInput({
          action: yieldApiActionFixture({
            address,
            transactions: [...transactions],
            yieldId,
          }),
          inputToken: undefined,
          providersDetails: [],
          walletScope,
        }),
      });
    const unwrapped = attach(preparing.context, [step("unwrap", "UNWRAP")]);
    const confirmedUnwrap = {
      ...unwrapped,
      batches: unwrapped.batches.map((batch) => ({
        ...batch,
        transactions: batch.transactions.map((transaction) => ({
          ...transaction,
          state: {
            _tag: "Confirmed" as const,
            hash: null,
            link: null,
            sent: true,
          },
        })),
      })),
    };
    const finalizing = {
      ...confirmedUnwrap,
      finalize: { done: false, position: 1 },
    };

    expect(instantRows(preparing)).toEqual([
      ["ENCRYPT", "active", false],
      ["UNWRAP", "idle", false],
      ["DECRYPT", "idle", false],
      ["WITHDRAW", "idle", false],
      ["REDEEM", "idle", false],
    ]);
    expect(instantRows({ _tag: "Signing", context: unwrapped })).toEqual([
      ["ENCRYPT", "done", true],
      ["UNWRAP", "active", false],
      ["DECRYPT", "idle", false],
      ["WITHDRAW", "idle", false],
      ["REDEEM", "idle", false],
    ]);
    expect(instantRows({ _tag: "Preparing", context: finalizing })).toEqual([
      ["ENCRYPT", "done", true],
      ["UNWRAP", "done", true],
      ["DECRYPT", "active", false],
      ["WITHDRAW", "idle", false],
      ["REDEEM", "idle", false],
    ]);
    expect(
      instantRows({
        _tag: "Signing",
        context: attach(finalizing, [
          step("withdraw", "WITHDRAW"),
          step("redeem", "REDEEM"),
        ]),
      })
    ).toEqual([
      ["ENCRYPT", "done", true],
      ["UNWRAP", "done", true],
      ["DECRYPT", "done", true],
      ["WITHDRAW", "active", false],
      ["REDEEM", "idle", false],
    ]);
  });
});
