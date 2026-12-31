import { describe, expect, it } from "@effect/vitest";

import { BorrowTransactionWorkflowInput } from "../../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { executionFixture } from "../../../support/transaction-workflow.ts";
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
