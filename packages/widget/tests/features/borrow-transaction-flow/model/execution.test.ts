import { describe, expect, it } from "@effect/vitest";

import { projectTransactionExecution } from "../../../../src/services/transaction-workflow/internal/execution.ts";
import { initializeTransactionWorkflow } from "../../../../src/services/transaction-workflow/internal/model.ts";
import { BorrowTransactionWorkflowInput } from "../../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { borrowAction, owner, transaction } from "../fixtures.ts";

describe("Borrow execution projection", () => {
  const project = (status: string) =>
    projectTransactionExecution(
      initializeTransactionWorkflow(
        new BorrowTransactionWorkflowInput({
          action: borrowAction({
            transactions: [transaction({ status: status as never })],
          }),
          walletScope: owner,
        })
      )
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
