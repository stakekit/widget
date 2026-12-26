/**
 * Steps as the Yield flow's Execution shows them (ported from the old
 * package's `yield-steps-view.test.ts`).
 */
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  type DirectTransaction,
  DirectTransactionId,
  makeErc20Approval,
} from "../../../../src/domain/action/direct-transaction.ts";
import {
  TransactionHash,
  WalletAddress,
  YieldId,
} from "../../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../../src/domain/wallet/wallet-scope.ts";
import { getYieldTransactionStepsView } from "../../../../src/features/yield-transaction-flow/model/execution.ts";
import { TransactionDto } from "../../../../src/generated/api/yield-schema.ts";
import type { TransactionExecution } from "../../../../src/services/transaction-workflow/transaction-execution.ts";
import {
  ConfidentialTransactionWorkflowInput,
  makeDirectTransactionLedger,
  makeYieldTransactionWorkflowInput,
} from "../../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import translationEN from "../../../../src/services/translation/English/translations.json" with { type: "json" };
import translationFR from "../../../../src/services/translation/French/translations.json" with { type: "json" };
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../../fixtures/index.ts";
import {
  confidentialExecutionFixture,
  executionFailures,
} from "../../../support/transaction-workflow.ts";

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

const view = (execution: TransactionExecution) => {
  const steps = getYieldTransactionStepsView(execution, {
    plannedStepTypes: ["DEPOSIT"],
    yieldId,
  });
  return { ...steps, retryable: execution.retryable, sent: execution.sent };
};

const rows = (state: TransactionExecution) => {
  const { numbered, retryable, txStates } = view(state);
  return {
    numbered,
    retryable,
    rows: txStates.map(({ done, failure, phases, type }) => [
      type,
      phases.sign,
      phases.confirm,
      done,
      failure?._tag === "PreparationRejected",
    ]),
  };
};

const deposit = yieldApiTransactionFixture({
  id: "deposit-tx",
  network: "ethereum",
  status: "CREATED",
  type: "DEPOSIT",
});

const preparedAction = (transactions = [deposit]) =>
  makeYieldTransactionWorkflowInput({
    previewedAt: null,
    action: yieldApiActionFixture({ address, transactions, yieldId }),
    inputToken: undefined,
    providersDetails: [],
    walletScope,
  });

const recorded = new Map([
  [
    wrap.id,
    {
      _tag: "Confirmed" as const,
      hash: TransactionHash.make("0x01"),
      transaction: wrap,
    },
  ],
]);

describe("Transaction type labels", () => {
  it.each([
    ["English", translationEN],
    ["French", translationFR],
  ])("name every type the API sends in %s", (_language, translations) => {
    expect(Object.keys(translations.steps.tx_type)).toEqual(
      expect.arrayContaining([...TransactionDto.fields.type.literals])
    );
  });
});

describe("Yield Steps view", () => {
  it("lists the reset, approval, wrap and an idle deposit as soon as Steps opens", () => {
    const preparing = confidentialExecutionFixture(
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
    const preparing = confidentialExecutionFixture(makeInput([wrap]), {
      recorded,
    });

    expect(rows(preparing).rows.slice(1, 2)).toEqual([
      ["WRAP", "done", "done", true, false],
    ]);
  });

  it("replaces the deposit placeholder with the prepared transactions", () => {
    const signing = confidentialExecutionFixture(makeInput([wrap]), {
      prepared: preparedAction(),
    });
    expect(view(signing).txStates.map(({ id }) => id)).toEqual([
      "prepare-encrypt",
      "conversion-wrap",
      "deposit-tx",
    ]);
  });

  it("offers external recovery for a Yield transaction, never a Direct approval or a message", () => {
    const signing = (
      conversion: ReadonlyArray<DirectTransaction>,
      isMessage: boolean
    ) =>
      confidentialExecutionFixture(makeInput(conversion), {
        prepared: preparedAction([{ ...deposit, isMessage }]),
      }).current?.acceptsExternalRequest;
    expect(signing([approve], false)).toBe(false);
    expect(signing([], true)).toBe(false);
    expect(signing([], false)).toBe(true);
  });

  it("does not promise Activity recovery while the host's second step is still unregistered", () => {
    const execution = confidentialExecutionFixture(makeInput([]), {
      prepared: preparedAction([
        yieldApiTransactionFixture({
          id: "approve",
          status: "CONFIRMED",
          stepIndex: 0,
        }),
        { ...deposit, stepIndex: 1 },
      ]),
    });
    const accepted = (registered: boolean) =>
      view({
        ...execution,
        transactions: execution.transactions.map((tx) =>
          tx.done ? tx : { ...tx, external: { registered, progress: null } }
        ),
      });
    expect(accepted(false).resumable).toBe(false);
    expect(accepted(true).resumable).toBe(true);
  });

  it("is resumable from Activity only once an API transaction is done", () => {
    const input = makeInput([approve, wrap]);
    const prepared = preparedAction();
    const preparing = confidentialExecutionFixture(input, {
      recorded,
      prepared,
    });
    const directDone = confidentialExecutionFixture(input, {
      recorded,
      prepared,
      progress: "approvalSkipped",
    });
    const apiDone = confidentialExecutionFixture(input, {
      recorded,
      prepared: preparedAction([{ ...deposit, status: "CONFIRMED" }]),
      progress: "approvalSkipped",
    });
    expect(
      [preparing, directDone, apiDone].map(
        (execution) => view(execution).resumable
      )
    ).toEqual([false, false, true]);
  });

  it("is not resumable once its next step expired", () => {
    const execution = {
      ...confidentialExecutionFixture(makeInput([]), {
        prepared: preparedAction([
          yieldApiTransactionFixture({
            id: "approve",
            status: "CONFIRMED",
            stepIndex: 0,
          }),
          { ...deposit, stepIndex: 1 },
        ]),
      }),
      failure: executionFailures.sign({ _tag: "NextStepExpired" }),
    };

    expect(view({ ...execution, retryable: true }).resumable).toBe(true);
    expect(view({ ...execution, retryable: false }).resumable).toBe(false);
  });

  it("links a transaction once it is broadcast, and no longer offers to cancel", () => {
    const input = makeInput([]);
    const prepared = preparedAction();
    const hash = TransactionHash.make("0xabc");
    const signing = view(confidentialExecutionFixture(input, { prepared }));
    const confirming = view(
      confidentialExecutionFixture(input, {
        prepared,
        progress: {
          broadcast: hash,
          explorerUrl: "https://etherscan.io/tx/0xabc",
        },
      })
    );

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
    const prepared = preparedAction([
      yieldApiTransactionFixture({
        id: "approval-tx",
        network: "ethereum",
        status: "CONFIRMED",
        type: "APPROVAL",
      }),
      deposit,
    ]);
    expect(
      view(confidentialExecutionFixture(makeInput([]), { prepared })).sent
    ).toBe(true);
  });

  it("shows a preparation the API rejected as final", () => {
    expect(
      rows(
        confidentialExecutionFixture(makeInput([]), { progress: "rejected" })
      )
    ).toMatchObject({
      retryable: false,
      rows: [
        ["ENCRYPT", "failed", "idle", false, true],
        ["DEPOSIT", "idle", "idle", false, false],
      ],
    });
  });

  it("offers Retry for a wrap whose confirmation failed after preparation", () => {
    expect(
      rows(
        confidentialExecutionFixture(makeInput([wrap]), {
          prepared: preparedAction(),
          progress: { unconfirmed: wrap.id },
        })
      )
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
    const instantRows = (state: TransactionExecution) =>
      getYieldTransactionStepsView(state, {
        plannedStepTypes: planned,
        yieldId,
      }).txStates.map(({ done, phases, type }) => [type, phases.sign, done]);
    const input = makeInput([]);
    const preparing = confidentialExecutionFixture(input);
    const step = (id: string, type: "REDEEM" | "UNWRAP" | "WITHDRAW") =>
      yieldApiTransactionFixture({
        id,
        network: "ethereum",
        status: "CREATED",
        type,
      });
    const unwrap = step("unwrap", "UNWRAP");
    const unwrapped = confidentialExecutionFixture(input, {
      prepared: preparedAction([unwrap]),
    });
    const prepared = preparedAction([{ ...unwrap, status: "CONFIRMED" }]);
    const finalizing = confidentialExecutionFixture(input, {
      prepared,
      progress: { finalize: null },
    });

    expect(instantRows(preparing)).toEqual([
      ["ENCRYPT", "active", false],
      ["UNWRAP", "idle", false],
      ["DECRYPT", "idle", false],
      ["WITHDRAW", "idle", false],
      ["REDEEM", "idle", false],
    ]);
    expect(instantRows(unwrapped)).toEqual([
      ["ENCRYPT", "done", true],
      ["UNWRAP", "active", false],
      ["DECRYPT", "idle", false],
      ["WITHDRAW", "idle", false],
      ["REDEEM", "idle", false],
    ]);
    expect(instantRows(finalizing)).toEqual([
      ["ENCRYPT", "done", true],
      ["UNWRAP", "done", true],
      ["DECRYPT", "active", false],
      ["WITHDRAW", "idle", false],
      ["REDEEM", "idle", false],
    ]);
    expect(
      instantRows(
        confidentialExecutionFixture(input, {
          prepared,
          progress: {
            finalize: preparedAction([
              step("withdraw", "WITHDRAW"),
              step("redeem", "REDEEM"),
            ]),
          },
        })
      )
    ).toEqual([
      ["ENCRYPT", "done", true],
      ["UNWRAP", "done", true],
      ["DECRYPT", "done", true],
      ["WITHDRAW", "active", false],
      ["REDEEM", "idle", false],
    ]);
  });
});
