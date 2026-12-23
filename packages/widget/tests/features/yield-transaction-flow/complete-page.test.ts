/**
 * Complete's Stories: Done finishes the flow, or leaves for Ledger Live's
 * Earn dashboard on its desktop app; the position it left opens; an opened
 * transaction is recorded.
 */
import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Story } from "effect/ui/testing";

import { EarnPosition } from "../../../src/domain/earn/balance.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../src/features/widget-instance/index.ts";
import {
  CompletePage,
  OpenLedgerLiveEarn,
  RefreshPositions,
  ReportDone,
} from "../../../src/features/yield-transaction-flow/components/complete-page.ts";
import { workflowInputOf } from "../../../src/features/yield-transaction-flow/model/workflow-input.ts";
import { yieldBalanceFixture } from "../../fixtures/index.ts";
import { instanceShare } from "../../support/instance-share.ts";
import { unreachable } from "../../support/queries.ts";
import { executionFixture } from "../../support/transaction-workflow.ts";
import { walletPositions } from "../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import { enterFlow, owner, previewedAction, subject } from "./fixtures.ts";

const flow = enterFlow();

/** The default stake's Execution, completed. */
const completed = executionFixture(
  workflowInputOf({
    flow,
    source: { _tag: "Action", action: previewedAction(), previewedAt: null },
    subject,
    owner,
  }),
  "completed"
);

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
      .loaded("positions", walletPositions([]))
      .resolve(RefreshPositions, Component.noop);
    return s;
  });

/** Done, told to the host for the flow's yield. */
const reportDone = ReportDone.make({ yieldId: subject.yieldDto.id });

describe("Complete", () => {
  it.effect("tells the host of Done, then finishes the flow", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(false);

      s.send({ _tag: "PressedDone" })
        .expectExact(reportDone)
        .resolve(ReportDone, true)
        .expectNone()
        .emitted({ _tag: "Done" });
    })
  );

  it.effect.each([false, true])(
    "stays on the page when the host leaves it itself (Ledger Live: %s)",
    (ledgerLive) =>
      Effect.gen(function* () {
        const s = yield* completeOf(ledgerLive);

        s.send({ _tag: "PressedDone" })
          .resolve(ReportDone, false)
          // An event emitted here would fail the Story.
          .expectNone();
      })
  );

  it.effect("leaves for Ledger Live's Earn dashboard on its desktop app", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(true);

      s.send({ _tag: "PressedDone" })
        .resolve(ReportDone, true)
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

  describe("the position it leaves", () => {
    const viewPosition = HtmlLocator.role("button", { name: "View position" });
    const position = Schema.decodeSync(EarnPosition)({
      balances: [yieldBalanceFixture({ token: subject.yieldDto.token })],
      yieldId: subject.yieldDto.id,
    });
    const settled = Effect.gen(function* () {
      const s = yield* HtmlScene.make(CompletePage, {
        flow,
        subject,
        state: completed,
        completedAt: null,
        position: null,
        owner,
      });
      return s
        .shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()));
    });

    it.effect("leads to it once a read after the transaction has it", () =>
      Effect.gen(function* () {
        const s = yield* settled;
        s.loaded("positions", walletPositions([position]))
          // Cached: it may predate the transaction.
          .expect(viewPosition)
          .toBeAbsent()
          .loaded("positions", walletPositions([position]), { waiting: true })
          .expect(viewPosition)
          .toBeAbsent()
          .loaded("positions", walletPositions([position]))
          .resolve(RefreshPositions, Component.noop)
          .expect(viewPosition)
          .toExist();
      })
    );

    it.effect("keeps it while later reads run, fail or can't check it", () =>
      Effect.gen(function* () {
        const s = yield* settled;
        s.loaded("positions", walletPositions([position]))
          .resolve(RefreshPositions, Component.noop)
          .loaded("positions", walletPositions([position]), { waiting: true })
          .expect(viewPosition)
          .toExist()
          .loadFailed("positions", unreachable("yield-positions"))
          .expect(viewPosition)
          .toExist()
          .loaded("positions", walletPositions([], { kept: [position] }))
          .expect(viewPosition)
          .toExist()
          // A later read replaces it.
          .loaded("positions", walletPositions([]))
          .expect(viewPosition)
          .toBeAbsent();
      })
    );

    it.effect(
      "never takes a position last read before for the transaction's result",
      () =>
        Effect.gen(function* () {
          const s = yield* settled;
          s.loaded("positions", walletPositions([position]))
            .loadFailed("positions", unreachable("yield-positions"))
            .resolve(RefreshPositions, Component.noop)
            .expect(viewPosition)
            .toBeAbsent()
            .loaded("positions", walletPositions([], { kept: [position] }))
            .expect(viewPosition)
            .toBeAbsent()
            // The next read that has it settles it.
            .loaded("positions", walletPositions([position]))
            .expect(viewPosition)
            .toExist();
        })
    );
  });
});
