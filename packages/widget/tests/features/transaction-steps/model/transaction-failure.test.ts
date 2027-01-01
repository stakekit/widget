import { describe, expect, it } from "vitest";

import {
  describeTransactionFailure,
  getTransactionStepState,
} from "../../../../src/features/transaction-steps/index.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import { ExternalProviderError } from "../../../../src/services/wallet/external-provider.ts";
import {
  WalletRequestCancelledError,
  WalletSigningError,
} from "../../../../src/services/wallet/wallet-errors.ts";
import { executionFailures } from "../../../support/transaction-workflow.ts";

const { t } = standaloneTranslator();

describe("Transaction failure copy", () => {
  it("describes nothing while nothing failed", () => {
    expect(describeTransactionFailure(t, null)).toBeNull();
  });

  it.each([
    [
      "a rejection in the wallet",
      executionFailures.sign({
        _tag: "WalletRequestCancelled",
        expired: false,
        operation: "transaction",
      }),
    ],
    [
      "a rejection the wallet reports as a failure",
      executionFailures.sign({
        _tag: "WalletOperationFailed",
        cause: new WalletRequestCancelledError({ operation: "transaction" }),
        operation: "transaction",
      }),
    ],
  ])("reads %s as cancelled, not failed", (_, error) => {
    expect(describeTransactionFailure(t, error)).toEqual({
      cancelled: true,
      detail: null,
      message: "Nothing was sent. Try again when you're ready.",
    });
  });

  it("keeps a wallet's own message as a detail under plain copy", () => {
    const error = executionFailures.sign({
      _tag: "WalletOperationFailed",
      cause: new WalletSigningError({
        cause: new ExternalProviderError({
          customMessage: "Playground: scripted wallet failure",
          message: "Playground: scripted wallet failure",
        }),
        operation: "transaction",
      }),
      operation: "transaction",
    });

    expect(describeTransactionFailure(t, error)).toEqual({
      cancelled: false,
      detail: "Playground: scripted wallet failure",
      message: "Your wallet couldn't complete the request. Try again.",
    });
  });

  it.each([null, "Update the Cosmos app"])(
    "says the wallet can never sign it, with the host's message %j",
    (customMessage) => {
      expect(
        describeTransactionFailure(
          t,
          executionFailures.sign({
            _tag: "WalletRequestUnsupported",
            customMessage,
          })
        )
      ).toEqual({
        cancelled: false,
        detail: customMessage,
        message:
          "Your wallet doesn't support this transaction. Nothing was sent.",
      });
    }
  );

  it.each([
    [
      "network-changed",
      "Your wallet switched networks. Switch back and try again.",
    ],
    [
      "account-changed",
      "Your wallet switched accounts. Switch back and try again.",
    ],
    ["disconnected", "Your wallet disconnected. Reconnect it and try again."],
  ] as const)("says what to do when the wallet is %s", (detail, message) => {
    expect(
      describeTransactionFailure(
        t,
        executionFailures.sign({ _tag: "WalletUnavailable", detail })
      )
    ).toEqual({ cancelled: false, detail: null, message });
  });

  it("names an on-chain failure with its short reason", () => {
    expect(
      describeTransactionFailure(
        t,
        executionFailures.confirmation(
          "Failed",
          "execution reverted: insufficient allowance"
        )
      )
    ).toEqual({
      cancelled: false,
      detail: null,
      message:
        "The transaction failed on chain: insufficient allowance. Go back and start again.",
    });
  });

  it("keeps a long reason as a detail, without the revert prefix", () => {
    const reason = "x".repeat(120);

    expect(
      describeTransactionFailure(
        t,
        executionFailures.confirmation(
          "Failed",
          `execution reverted: ${reason}`
        )
      )
    ).toEqual({
      cancelled: false,
      detail: reason,
      message: "The transaction failed. Go back and start again.",
    });
  });

  it.each([
    [
      executionFailures.confirmation("Failed", null),
      "The transaction failed. Go back and start again.",
    ],
    [
      executionFailures.confirmation("Reverted", null),
      "The transaction failed. Try again.",
    ],
    [
      executionFailures.confirmation("ApprovedTooLittle", null),
      "You approved less than this deposit needs. Try again and keep the suggested amount.",
    ],
    [
      executionFailures.confirmation("Unconfirmed", null),
      "We couldn't confirm the transaction. Try again to check its status.",
    ],
    [
      executionFailures.confirmation("Dropped", null),
      "The transaction was cancelled or dropped before it went through. Try again to send it.",
    ],
    [
      executionFailures.submission("NotSent"),
      "The transaction couldn't be sent. Try again.",
    ],
    [
      executionFailures.submission("Unknown"),
      "We don't know yet whether the transaction went through. Try again to check.",
    ],
    [
      executionFailures.submission("Ended"),
      "The transaction failed and can't be sent again. Go back and start again.",
    ],
    [
      executionFailures.submission("Expired"),
      "This step expired before we could tell whether it went through. Check your wallet's history, then go back and start again.",
    ],
    [
      executionFailures.advance(),
      "The next step couldn't be prepared. Try again.",
    ],
  ])("never shows the internal message: %#", (error, message) => {
    expect(describeTransactionFailure(t, error)).toEqual({
      cancelled: false,
      detail: null,
      message,
    });
  });
});

describe("A request declined after its step expired", () => {
  it("reads as cancelled, and leads to a new Review instead of a retry", () => {
    expect(
      describeTransactionFailure(
        t,
        executionFailures.sign({
          _tag: "WalletRequestCancelled",
          expired: true,
          operation: "transaction",
        })
      )
    ).toEqual({
      cancelled: true,
      detail: null,
      message:
        "Nothing was sent. This step has expired, so go back and review it again.",
    });
  });
});

describe("An action the API refuses to create on Steps", () => {
  it.each([
    [null, "This isn't available. It may be restricted in your region."],
    // The error dialog shows this error's own copy.
    ["UnauthorizedError", "Unauthorized request"],
  ])("says what Review says of refusal %s", (refusal, message) => {
    expect(
      describeTransactionFailure(t, { _tag: "PreparationRefused", refusal })
    ).toEqual({ cancelled: false, detail: null, message });
  });
});

describe("A transaction the API ended", () => {
  it("shows the API's reason under the message", () => {
    expect(
      describeTransactionFailure(
        t,
        executionFailures.submission("Ended", "out of gas")
      )?.detail
    ).toBe("out of gas");
  });
});

describe("Transaction step state", () => {
  type Phase = "idle" | "active" | "done" | "failed";
  const phases = (
    sign: Phase,
    broadcast: Phase = "idle",
    confirm: Phase = "idle"
  ) => ({ broadcast, confirm, sign });
  const state = (
    input: Partial<Parameters<typeof getTransactionStepState>[1]>
  ) =>
    getTransactionStepState(t, {
      done: false,
      failure: null,
      locale: "en-US",
      phases: phases("idle"),
      slow: false,
      ...input,
    });

  it("shows a request declined in the wallet as cancelled, not failed", () => {
    expect(
      state({
        failure: { cancelled: true, message: "Nothing was sent." },
        phases: phases("failed"),
      })
    ).toEqual({ message: "Nothing was sent.", state: "cancelled" });
  });

  it("keeps the failed state for a real failure", () => {
    expect(
      state({
        failure: { cancelled: false, message: "The transaction failed." },
        phases: phases("done", "done", "failed"),
      })
    ).toEqual({ message: "The transaction failed.", state: "failed" });
  });

  it.each([
    ["being sent", phases("done", "active"), "broadcasting"],
    ["confirming", phases("done", "done", "active"), "active"],
  ] as const)(
    "says a step %s for long takes longer than usual",
    (_, progress, expected) => {
      expect(state({ phases: progress })).toEqual({ state: expected });
      expect(state({ phases: progress, slow: true })).toEqual({
        message: "Taking longer than usual. It's still on its way.",
        state: expected,
      });
    }
  );

  it("never calls a signature the user has yet to give slow", () => {
    expect(state({ phases: phases("active"), slow: true })).toEqual({
      state: "signing",
    });
  });
});
