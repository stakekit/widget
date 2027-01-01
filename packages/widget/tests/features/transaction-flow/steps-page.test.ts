/**
 * The Steps page as a Yield flow draws it (ported from the old package's
 * `yield-steps-page.dom.test.tsx`): step labels, progress, explorer links,
 * the failure on its step, Retry above Cancel, and the wallet prompt.
 */
import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import {
  TransactionHash,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { transactionFlowStepsPage } from "../../../src/features/transaction-flow/views.ts";
import { stepsRows } from "../../../src/features/yield-transaction-flow/model/execution-view.ts";
import {
  getYieldTransactionStepsView,
  type YieldStepRow,
} from "../../../src/features/yield-transaction-flow/model/execution.ts";
import type { TransactionExecution } from "../../../src/services/transaction-workflow/transaction-execution.ts";
import {
  ConfidentialTransactionWorkflowInput,
  makeDirectTransactionLedger,
} from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { ExternalProviderError } from "../../../src/services/wallet/external-provider.ts";
import { WalletSigningError } from "../../../src/services/wallet/wallet-errors.ts";
import {
  confidentialExecutionFixture,
  executionFailures,
} from "../../support/transaction-workflow.ts";

const translator = standaloneTranslator();

type StepsMock = Readonly<{
  txStates: ReadonlyArray<YieldStepRow>;
  numbered: boolean;
  failure?: TransactionExecution["failure"];
  retryable?: boolean;
  sent?: boolean;
  walletRequest?: TransactionExecution["walletRequest"];
  summary?: Readonly<{
    title: string;
    detail?: string;
    token: { name: string };
  }>;
  details?: ReadonlyArray<{ label: string; value: string; caption?: string }>;
  wallet?: Readonly<{ name: string }> | null;
}>;

const StepsMessage = Schema.Literals(["Retry", "Exit", "Leave", "Stay"]);

/** A Yield flow's Steps page of `mock`, counting what the user pressed. */
const stepsScene = (mock: StepsMock) =>
  HtmlScene.make(
    Html.component({
      name: "YieldSteps",
      model: Schema.Struct({ retried: Schema.Number, exited: Schema.Number }),
      message: StepsMessage,
    }).make({
      init: () => ({ retried: 0, exited: 0 }),
      update: ($, message) => {
        switch (message) {
          case "Retry":
            return { ...$.model, retried: $.model.retried + 1 };
          case "Exit":
            return { ...$.model, exited: $.model.exited + 1 };
          default:
            return $.model;
        }
      },
      view: (h, { retried, exited }) => {
        const { content, status } = transactionFlowStepsPage<
          typeof StepsMessage.Type
        >(h, {
          translator,
          title: "Confirm in wallet",
          rows: stepsRows(translator.t, {
            txStates: mock.txStates,
            yieldId: YieldId.make("zama-vault"),
          }),
          numbered: mock.numbered,
          execution: {
            failure: mock.failure ?? null,
            retryable: mock.retryable === true,
            sent: mock.sent === true,
            walletRequest: mock.walletRequest ?? null,
          },
          slowStepId: null,
          onRetry: "Retry",
          onExit: "Exit",
          ...(mock.summary ? { summary: mock.summary } : {}),
          details: mock.details ?? [],
          wallet: mock.wallet ?? null,
          leave: {
            open: false,
            resumable: false,
            onLeave: "Leave",
            onStay: "Stay",
          },
        });
        return h.div.children(
          h.p.children(`Pressed Retry ${retried}, Exit ${exited}`),
          h.p.attr("data-testid", "announced").children(status),
          content
        );
      },
    }),
    {}
  );

const idle = { broadcast: "idle", confirm: "idle", sign: "idle" } as const;

const row = (type: YieldStepRow["type"]): YieldStepRow => ({
  done: false,
  explorerUrl: null,
  hash: null,
  id: type,
  phases: idle,
  type,
});

/** Steps as a refused or failed Action Preparation leaves a vault's flow. */
const unprepared = (failure: TransactionExecution["failure"]) => {
  const address = WalletAddress.make(
    "0x0000000000000000000000000000000000000001"
  );
  const yieldId = YieldId.make("zama-vault");
  const execution = {
    ...confidentialExecutionFixture(
      new ConfidentialTransactionWorkflowInput({
        conversion: [],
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
        walletScope: new WalletScopeKey({ address, network: "ethereum" }),
        yieldId,
      }),
      { progress: "rejected" }
    ),
    failure,
  };
  return stepsScene({
    ...getYieldTransactionStepsView(execution, {
      plannedStepTypes: ["DEPOSIT"],
      yieldId,
    }),
    failure,
  });
};

const hash = TransactionHash.make(
  "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef"
);

/** The step whose text holds `text`. */
const step = (text: string) =>
  Locator.make(`step with ${JSON.stringify(text)}`, (root) =>
    Locator.all(root, Locator.tag("li")).filter((node) =>
      Locator.textOf(node).includes(text)
    )
  );

describe("a vault's action that Steps could not prepare", () => {
  it.effect.each([
    [
      { _tag: "PreparationRefused", refusal: null },
      "This isn't available. It may be restricted in your region.",
    ],
    // The error dialog shows this error's own copy.
    [
      { _tag: "PreparationRefused", refusal: "UnauthorizedError" },
      "Unauthorized request",
    ],
    [
      { _tag: "PreparationRejected" },
      "This request can't be completed. Go back and change it.",
    ],
  ] as const)("says so on its step for %o", ([failure, message]) =>
    Effect.gen(function* () {
      const s = yield* unprepared(failure);
      s.expect(step("Encrypt amount")).toHaveText(
        new RegExp(RegExp.escape(message))
      );
    })
  );
});

describe("Yield Steps page headers", () => {
  it.effect("counts the steps when numbered", () =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        numbered: true,
        txStates: [row("ENCRYPT"), row("DEPOSIT")],
      });

      const labels = s.all(Locator.tag("li")).map(Locator.textOf);
      assert.include(labels[0], "Step 1 of 2 · ");
      assert.include(labels[1], "Step 2 of 2 · Deposit");
    })
  );

  it.effect("omits the count when unnumbered", () =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        numbered: false,
        txStates: [row("ENCRYPT"), row("DEPOSIT")],
      });

      const labels = s.all(Locator.tag("li")).map(Locator.textOf);
      assert.match(labels[0] ?? "", /^Encrypt amount/);
      assert.match(labels[1] ?? "", /^Deposit/);
      assert.notInclude(labels.join(" "), "Step ");
    })
  );
});

describe("What Steps announces", () => {
  const sending = {
    broadcast: "active",
    confirm: "idle",
    sign: "done",
  } as const;
  const signing = { ...idle, sign: "active" } as const;
  it.effect.each([
    ["nothing before the first step starts", [row("STAKE")], ""],
    [
      "the wallet's prompt",
      [
        { ...row("APPROVAL"), done: true },
        { ...row("STAKE"), phases: signing },
      ],
      "Step 2 of 2 · Stake. Waiting for signature. Check your wallet. Approve the Stake transaction in MetaMask",
    ],
    [
      "what the network does",
      [{ ...row("APPROVAL"), phases: sending }, row("STAKE")],
      "Step 1 of 2 · Approval. Broadcasting",
    ],
    [
      "the last confirmation, between two steps",
      [{ ...row("APPROVAL"), done: true }, row("STAKE")],
      "Step 1 of 2 · Approval. Confirmed",
    ],
  ] as const)("%s", ([, txStates, text]) =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        numbered: true,
        txStates,
        wallet: { name: "MetaMask" },
      });
      s.expect(Locator.testId("announced")).toHaveText(text);
    })
  );

  it.effect("a failure, with what to do about it", () =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        failure: { _tag: "ExternalRequestEnded", outcome: "REJECTED" },
        numbered: true,
        txStates: [
          {
            ...row("STAKE"),
            phases: { broadcast: "failed", confirm: "idle", sign: "done" },
          },
        ],
      });
      s.expect(Locator.testId("announced")).toHaveText(
        "Stake. Failed. The request was rejected in your wallet. Nothing was sent."
      );
    })
  );
});

describe("Yield Steps page with a request the wallet still holds", () => {
  const signing = { ...idle, sign: "active" } as const;
  const leaving = HtmlLocator.role("button", { name: "Leave" });
  const cancel = HtmlLocator.role("button", { name: "Cancel" });
  const note = Locator.text(
    "Leaving doesn't cancel the request in your wallet."
  );

  it.effect("offers to leave, not to cancel, once the wallet was asked", () =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        numbered: true,
        sent: true,
        txStates: [{ ...row("STAKE"), phases: signing }],
        walletRequest: "asked",
      });

      s.expect(step("Stake")).toHaveText(/Waiting for signature/);
      s.expect(leaving).toHaveCount(1);
      s.expect(cancel).toBeAbsent();
      s.expect(note).toHaveCount(1);
    })
  );

  it.effect(
    "waits for a Safe's owners without a failure or a signature to give",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          numbered: true,
          retryable: true,
          sent: true,
          txStates: [{ ...row("APPROVAL"), phases: signing }, row("STAKE")],
          walletRequest: "proposed",
        });

        s.expect(step("Approval")).toHaveText(
          /^(?![\s\S]*Failed)[\s\S]*In progress[\s\S]*Waiting for the Safe's owners to approve/
        );
        s.expect(step("Stake")).toHaveText(/^(?![\s\S]*Safe)/);
        s.expect(Locator.testId("flow-steps-signature-prompt")).toBeAbsent();
        s.expect(Locator.testId("announced")).toHaveText(
          "Step 1 of 2 · Approval. In progress. Waiting for the Safe's owners to approve"
        );
        s.expect(HtmlLocator.role("button", { name: "Try again" })).toExist();
        s.expect(leaving).toHaveCount(1);
        s.expect(note).toHaveCount(1);
      })
  );
});

describe("Yield Steps page progress", () => {
  it.effect(
    "heads the steps with the action and counts the confirmed ones",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          numbered: true,
          summary: {
            detail: "via Lido",
            title: "Stake 0.01 ETH",
            token: { name: "ETH" },
          },
          txStates: [
            {
              ...row("APPROVAL"),
              done: true,
              explorerUrl: "https://etherscan.io/tx/0x1",
              hash,
            },
            { ...row("STAKE"), phases: { ...idle, sign: "active" } },
          ],
        });

        const text = Locator.textOf(s.root);
        assert.include(text, "Stake 0.01 ETH");
        assert.include(text, "via Lido");
        assert.include(text, "1 of 2 confirmed");
        s.expect(step("Approval")).toHaveText(/Confirmed/);
        s.expect(step("Approval")).toHaveText(/0x1234\u2026cdef/);
        s.expect(step("Stake")).toHaveText(/Waiting for signature/);
        s.expect(
          Locator.inside(step("Approval"), Locator.tag("a"))
        ).toHaveAttribute("href", "https://etherscan.io/tx/0x1");
      })
  );

  it.effect("links a transaction as soon as it is broadcast", () =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        numbered: true,
        txStates: [
          {
            ...row("STAKE"),
            explorerUrl: "https://etherscan.io/tx/0x1",
            hash,
            phases: { broadcast: "done", confirm: "active", sign: "done" },
          },
        ],
      });

      s.expect(step("Stake")).toHaveText(/In progress/);
      s.expect(step("Stake")).toHaveText(/0x1234\u2026cdef/);
      s.expect(Locator.inside(step("Stake"), Locator.tag("a"))).toHaveAttribute(
        "href",
        "https://etherscan.io/tx/0x1"
      );
    })
  );

  it.effect(
    "retries from the footer, above Cancel, keeping the failure on its step",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          failure: executionFailures.sign({
            _tag: "WalletRequestCancelled",
            expired: false,
            operation: "transaction",
          }),
          numbered: true,
          retryable: true,
          txStates: [{ ...row("STAKE"), phases: { ...idle, sign: "failed" } }],
        });

        s.expect(step("Stake")).toHaveText(
          /^(?![\s\S]*Failed)[\s\S]*Cancelled in wallet[\s\S]*Nothing was sent\. Try again when you're ready\./
        );
        s.expect(
          Locator.inside(step("Stake"), Locator.tag("button"))
        ).toBeAbsent();

        // In document order: the steps, then Try again, then Cancel.
        const buttons = s.all(Locator.tag("button")).map(Locator.textOf);
        assert.deepStrictEqual(buttons.slice(-2), ["Try again", "Cancel"]);
        s.click(HtmlLocator.role("button", { name: "Try again" }))
          .click(HtmlLocator.role("button", { name: "Cancel" }))
          .expect(Locator.text("Pressed Retry 1, Exit 1"))
          .toHaveCount(1);
      })
  );

  it.effect(
    "says a wallet failure plainly, keeping the wallet's words as a detail",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          failure: executionFailures.sign({
            _tag: "WalletOperationFailed",
            cause: new WalletSigningError({
              cause: new ExternalProviderError({
                customMessage: "Playground: scripted wallet failure",
                message: "Playground: scripted wallet failure",
              }),
              operation: "transaction",
            }),
            operation: "transaction",
          }),
          numbered: true,
          txStates: [{ ...row("STAKE"), phases: { ...idle, sign: "failed" } }],
        });

        s.expect(step("Stake")).toHaveText(
          /Your wallet couldn't complete the request\. Try again\. Details: Playground: scripted wallet failure/
        );
        s.expect(HtmlLocator.role("alert")).toBeAbsent();
      })
  );

  it.effect(
    "asks to approve the signing transaction in the wallet, then lists the details",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          details: [
            { caption: "$24.20", label: "Amount", value: "0.01 ETH" },
            { label: "Estimated gas", value: "0.0002 ETH" },
          ],
          numbered: true,
          txStates: [
            { ...row("APPROVAL"), done: true },
            { ...row("STAKE"), phases: { ...idle, sign: "active" } },
          ],
          wallet: { name: "MetaMask" },
        });

        s.expect(Locator.testId("flow-steps-signature-prompt")).toHaveText(
          /Check your wallet[\s\S]*Approve the Stake transaction in MetaMask/
        );
        s.expect(Locator.testId("flow-steps-details")).toHaveText(
          /Amount0\.01 ETH\$24\.20[\s\S]*Estimated gas0\.0002 ETH/
        );
      })
  );

  it.effect(
    "names no wallet it does not know, and asks nothing once no step signs",
    () =>
      Effect.gen(function* () {
        const signing = yield* stepsScene({
          numbered: true,
          txStates: [{ ...row("STAKE"), phases: { ...idle, sign: "active" } }],
        });
        signing
          .expect(Locator.testId("flow-steps-signature-prompt"))
          .toHaveText(/Approve the Stake transaction in your wallet/);

        const sending = yield* stepsScene({
          numbered: true,
          txStates: [
            {
              ...row("STAKE"),
              phases: { broadcast: "active", confirm: "idle", sign: "done" },
            },
          ],
          wallet: { name: "MetaMask" },
        });
        sending
          .expect(Locator.testId("flow-steps-signature-prompt"))
          .toBeAbsent();
        sending.expect(Locator.testId("flow-steps-details")).toBeAbsent();
      })
  );
});

describe("Yield Steps page with an External Request", () => {
  const awaitingHost = {
    broadcast: "active",
    confirm: "idle",
    sign: "done",
  } as const;
  const requestUrl = "https://wallet.test/requests/1";

  it.effect(
    "counts the host's approvals on the step, links the request and says leaving is safe",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          numbered: true,
          sent: true,
          txStates: [
            {
              ...row("STAKE"),
              external: {
                progress: {
                  approvals: { received: 1, required: 3 },
                  approved: false,
                  url: requestUrl,
                },
                registered: true,
              },
              phases: awaitingHost,
            },
          ],
        });

        s.expect(step("Stake")).toHaveText(
          /In progress[\s\S]*Approvals received: 1 of 3/
        );
        s.expect(
          HtmlLocator.role("link", { name: /View the request in your wallet/ })
        ).toHaveAttribute("href", requestUrl);
        s.expect(
          Locator.text(
            "The request is saved. You can leave and continue from Activity."
          )
        ).toHaveCount(1);
      })
  );

  it.effect(
    "says under the steps why the action could not go on when no step failed",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          failure: executionFailures.advance(),
          numbered: true,
          retryable: true,
          sent: true,
          txStates: [
            {
              ...row("APPROVAL"),
              done: true,
              phases: { broadcast: "done", confirm: "done", sign: "done" },
            },
          ],
        });

        const said = /The next step couldn't be prepared/;
        s.expect(Locator.testId("steps-failure")).toHaveText(said);
        s.expect(Locator.testId("announced")).toHaveText(said);
        s.expect(HtmlLocator.role("button", { name: "Try again" })).toExist();
      })
  );

  it.effect("says an approved request waits for its broadcast", () =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        numbered: true,
        sent: true,
        txStates: [
          {
            ...row("STAKE"),
            external: { progress: { approved: true }, registered: true },
            phases: awaitingHost,
          },
        ],
      });

      s.expect(step("Stake")).toHaveText(
        /Approved\. Waiting for your wallet to send it/
      );
      s.expect(HtmlLocator.role("link")).toBeAbsent();
    })
  );

  it.effect("asks to stay until Yield saved the request", () =>
    Effect.gen(function* () {
      const s = yield* stepsScene({
        numbered: true,
        sent: true,
        txStates: [
          {
            ...row("STAKE"),
            external: { progress: null, registered: false },
            phases: awaitingHost,
          },
        ],
      });

      s.expect(step("Stake")).toHaveText(/Saving the request/);
      s.expect(
        Locator.text("Keep this page open until the request is saved.")
      ).toHaveCount(1);
    })
  );

  it.effect(
    "names the host's rejection apart from an on-chain failure, without a retry",
    () =>
      Effect.gen(function* () {
        const s = yield* stepsScene({
          failure: { _tag: "ExternalRequestEnded", outcome: "REJECTED" },
          numbered: true,
          txStates: [
            {
              ...row("STAKE"),
              phases: { broadcast: "failed", confirm: "idle", sign: "done" },
            },
          ],
        });

        s.expect(step("Stake")).toHaveText(
          /^(?![\s\S]*on chain)[\s\S]*Failed[\s\S]*The request was rejected in your wallet\. Nothing was sent\./
        );
        s.expect(
          HtmlLocator.role("button", { name: "Try again" })
        ).toBeAbsent();
      })
  );
});
