import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";

import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../src/features/widget-instance/index.ts";
import {
  CompletePage,
  OpenLedgerLiveEarn,
} from "../../../src/features/yield-transaction-flow/components/complete-page.ts";
import { workflowInputOf } from "../../../src/features/yield-transaction-flow/model/workflow-input.ts";
/**
 * Complete's Stories: Done finishes the flow, or leaves for Ledger Live's
 * Earn dashboard on its desktop app; the position it left opens; an opened
 * transaction is recorded.
 */
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import { initializeTransactionWorkflow } from "../../../src/services/transaction-workflow/internal/model.ts";
import { makeDirectTransactionLedger } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { instanceShare } from "../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import { enterFlow, owner, previewedAction, subject } from "./fixtures.ts";

const flow = enterFlow();

/** The default stake's Execution, completed. */
const completed = projectTransactionExecution({
  _tag: "Completed" as const,
  context: initializeTransactionWorkflow(
    workflowInputOf({
      flow,
      source: { _tag: "Action", action: previewedAction() },
      validators: [],
      ledger: makeDirectTransactionLedger(),
      owner,
    })
  ).context,
});

/** Complete of the default stake, its wallet in Ledger Live or not. */
const completeOf = (ledgerLive: boolean) =>
  Effect.gen(function* () {
    const s = yield* Story.make(CompletePage, {
      flow,
      subject,
      state: completed,
      completedAt: null,
      position: null,
      owner,
    });
    s.shared(WidgetInstanceKey, yield* instanceShare())
      .shared(
        WalletKey,
        walletShare({ ...connectedWallet(), isLedgerLive: ledgerLive })
      )
      .loaded("positions", { items: [] });
    return s;
  });

describe("Complete", () => {
  it.effect("finishes the flow on Done", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(false);

      s.send({ _tag: "PressedDone" }).expectNone().emitted({ _tag: "Done" });
    })
  );

  it.effect("leaves for Ledger Live's Earn dashboard on its desktop app", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(true);

      s.send({ _tag: "PressedDone" })
        .expectExact(OpenLedgerLiveEarn)
        .resolve(OpenLedgerLiveEarn, Component.noop);
    })
  );

  it.effect("opens the position the flow left", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(false);
      const balanceId = BalanceDataKey.make("default");

      s.send({ _tag: "PressedViewPosition", balanceId })
        .expectNone()
        .emitted({ _tag: "ViewPosition", balanceId });
    })
  );

  it.effect("records an opened transaction", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(false);

      s.send({ _tag: "OpenedTransaction" })
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
    })
  );
});
