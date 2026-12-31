import { describe, expect, it } from "@effect/vitest";

import { projectBorrowExecution } from "../../../../src/features/borrow-transaction-flow/model/execution.ts";
import type { TransactionExecution } from "../../../../src/services/transaction-workflow/transaction-execution.ts";
import { BorrowTransactionWorkflowInput } from "../../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  WalletBroadcastError,
  WalletOutcomeUnknownError,
} from "../../../../src/services/wallet/wallet-errors.ts";
import {
  executionFailures,
  executionFixture,
} from "../../../support/transaction-workflow.ts";
import { borrowAction, owner, transaction } from "../fixtures.ts";

describe("Borrow execution projection", () => {
  const project = (status: "WAITING_FOR_SIGNATURE" | "BROADCASTED") =>
    executionFixture(
      new BorrowTransactionWorkflowInput({
        action: borrowAction({ transactions: [transaction({ status })] }),
        walletScope: owner,
      })
    );

  it("offers Cancel while nothing went to the network", () => {
    expect(project("WAITING_FOR_SIGNATURE").sent).toBe(false);
  });

  it("treats a transaction the API reports broadcast without a local hash as sent", () => {
    const view = project("BROADCASTED");

    expect(view.transactions.map(({ hash, sent }) => [hash, sent])).toEqual([
      [null, true],
    ]);
    expect(view.sent).toBe(true);
  });
});

describe("collateral supplied without its borrow", () => {
  type Transactions = ReadonlyArray<
    NonNullable<Parameters<typeof transaction>[0]>
  >;
  const { t } = standaloneTranslator();
  const supply = { id: "supply", status: "CONFIRMED", type: "SUPPLY" } as const;
  const borrow = { id: "borrow", type: "BORROW" } as const;

  /** Whether Steps says so once the first unfinished transaction fails. */
  const reported = (
    transactions: Transactions,
    failure: TransactionExecution["failure"],
    walletRequest: TransactionExecution["walletRequest"] = null
  ) =>
    projectBorrowExecution(
      {
        ...executionFixture(
          new BorrowTransactionWorkflowInput({
            action: borrowAction({
              transactions: transactions.map(transaction),
            }),
            walletScope: owner,
          }),
          "signing"
        ),
        failure,
        walletRequest,
      },
      "borrowAndSupply",
      t
    ).collateralSupplied;

  const cancelled = executionFailures.sign({
    _tag: "WalletRequestCancelled",
    expired: false,
    operation: "transaction",
  });

  it.each([
    ["was declined", cancelled],
    ["was not sent", executionFailures.submission("NotSent")],
    ["was ended by the API", executionFailures.submission("Ended")],
    ["failed on chain", executionFailures.confirmation("Failed", null)],
    ["was dropped", executionFailures.confirmation("Dropped", null)],
  ])("is reported when the borrow %s", (_, failure) => {
    expect(reported([supply, borrow], failure)).toBe(true);
  });

  it.each([
    ["submission was lost", executionFailures.submission("Unknown")],
    [
      "confirmation never came",
      executionFailures.confirmation("Unconfirmed", null),
    ],
    [
      "wallet never said whether it sent it",
      executionFailures.sign({
        _tag: "WalletOutcomeUnknown",
        cause: new WalletOutcomeUnknownError({ cause: null }),
      }),
    ],
    [
      // The wallet can fail after it broadcast, such as with an unreadable hash.
      "wallet request failed",
      executionFailures.sign({
        _tag: "WalletOperationFailed",
        cause: new WalletBroadcastError({
          cause: new Error("invalid hash"),
          customMessage: null,
        }),
        operation: "transaction",
      }),
    ],
  ])("is not reported when the borrow's %s", (_, failure) => {
    expect(reported([supply, borrow], failure)).toBe(false);
  });

  it("is not reported while a Safe's owners can still approve the borrow", () => {
    const disconnected = executionFailures.sign({
      _tag: "WalletUnavailable",
      detail: "disconnected",
    });

    expect(reported([supply, borrow], disconnected, "proposed")).toBe(false);
  });

  it("is not reported when a step after the confirmed borrow fails", () => {
    expect(
      reported(
        [
          supply,
          { ...borrow, status: "CONFIRMED" },
          { id: "revoke", type: "DEAUTHORIZE" },
        ],
        cancelled
      )
    ).toBe(false);
  });

  it("is reported when a step before the borrow is unconfirmed", () => {
    expect(
      reported(
        [supply, { id: "authorize", type: "AUTHORIZE" }, borrow],
        executionFailures.confirmation("Unconfirmed", null)
      )
    ).toBe(true);
  });
});
