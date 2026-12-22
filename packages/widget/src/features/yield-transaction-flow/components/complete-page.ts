import { DateTime, Effect, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  BalanceDataKey,
  getPositionData,
  toPositionsData,
} from "../../../domain/portfolio/positions.ts";
import { WalletScopeKeySchema } from "../../../domain/wallet/wallet-scope.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import { ExternalNavigation } from "../../../services/navigation/external-navigation.ts";
/**
 * A Yield flow's Complete (spec §5, §7): the success summary of the
 * Execution that finished, the position it left once the portfolio holds
 * it, and its calls to action. In Ledger Live's desktop app, Done leaves for
 * Ledger Live's own Earn dashboard (`ledgerlive://earn`) through
 * `ExternalNavigation` instead of finishing in the widget.
 */
import { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import { isMobile } from "../../../shared/lib/general.ts";
import { CompleteSummary } from "../../../ui/index.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { tokenLogo, WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageIntent, PageIntentKey } from "../../widget-shell/index.ts";
import { PageContainer, PageCtaButton } from "../../widget-shell/views.ts";
import { positionBalanceIdOf } from "../model/completion.ts";
import { FlowIntake, trackedTag } from "../model/continuation.ts";
import { completeView, trackedPages } from "../model/execution-view.ts";
import { ExecutionSubjectSchema } from "./execution-schemas.ts";

/** Where Ledger Live's desktop app shows its Earn dashboard. */
const ledgerLiveEarn = "ledgerlive://earn";

/** Leaves the widget for Ledger Live's Earn dashboard. */
export class OpenLedgerLiveEarn extends Command.Service<OpenLedgerLiveEarn>()(
  "@stakekit/widget/features/yield-transaction-flow/OpenLedgerLiveEarn"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ExternalNavigation,
      (navigation) => () => navigation.assign(ledgerLiveEarn)
    )
  );
}

const CompleteMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  PressedDone: {},
  ApproachedPage: PageIntent,
  PressedViewPosition: { balanceId: BalanceDataKey },
  OpenedTransaction: {},
});

/** What Complete tells its flow. */
const CompleteEvents = UiSchema.TaggedEnum({
  /** Finish the flow in the widget. */
  Done: {},
  /** Open the position the flow left. */
  ViewPosition: { balanceId: BalanceDataKey },
});

/** How often the presentation clock ticks: a batch or an unlock comes closer. */
const clockInterval = "1 minute";

export const CompletePage = Html.component({
  name: "YieldCompletePage",
  props: Schema.Struct({
    flow: FlowIntake,
    subject: ExecutionSubjectSchema,
    state: TransactionExecution,
    /** When the workflow completed; null while unknown. */
    completedAt: Schema.NullOr(Schema.DateTimeUtc),
    /** The balance of the position page the flow started from; null from Earn. */
    position: Schema.NullOr(BalanceDataKey),
    owner: WalletScopeKeySchema,
  }),
  model: Schema.Struct({ now: Schema.NullOr(Schema.DateTimeUtc) }),
  message: CompleteMessage,
  events: CompleteEvents,
  reads: {
    instance: WidgetInstanceKey,
    wallet: WalletKey,
    pageIntents: { provider: PageIntentKey, optional: true },
  },
  queries: {
    // The workflow refreshes positions as it completes, so the balance
    // shows up here once the portfolio holds it.
    positions: {
      query: YieldPositions,
      args: ({ props }) => walletScopeOwnerArgs(props.owner),
    },
  },
}).make({
  init: () => ({ now: null }),
  update: {
    Ticked: ($, { now }) => $.evolve({ now }),
    PressedDone: ($) =>
      // Ledger Live desktop leaves for its Earn dashboard; elsewhere the
      // flow finishes in the widget.
      $.reads.wallet.connection.isLedgerLive && !isMobile()
        ? $.run(OpenLedgerLiveEarn.make())
        : $.emit(CompleteEvents.Done()),
    ApproachedPage: ($, message) => $.send(PageIntentKey, message),
    PressedViewPosition: ($, { balanceId }) =>
      $.emit(CompleteEvents.ViewPosition({ balanceId })),
    // The explorer link opens the transaction itself; the visit is recorded.
    OpenedTransaction: ($) => $.run(trackEvent("View transaction clicked")),
  },
  subscriptions: ({ props }) => [
    trackPage(trackedPages.Complete[trackedTag(props.flow)]),
    Subscription.make("clock", clockInterval, (interval) =>
      Stream.fromEffectSchedule(DateTime.now, Schedule.spaced(interval)).pipe(
        Stream.map((now) => CompleteMessage.Ticked({ now }))
      )
    ),
  ],
  view: (h, model) => {
    const { instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const { t } = translator;
    const { flow, subject } = h.props;
    // Only a position read now is the transaction's result: not one an
    // Unchecked Yield keeps, nor one a failed refresh left.
    const { positions } = h.queries;
    const positionData = AsyncResult.isSuccess(positions)
      ? getPositionData(
          toPositionsData(positions.value.items),
          subject.yieldDto.id
        )
      : null;
    const balanceId =
      positionData === null
        ? null
        : positionBalanceIdOf(
            { position: h.props.position, validators: subject.validators },
            [...positionData.balanceData.keys()]
          );
    const balances =
      balanceId === null
        ? null
        : (positionData?.balanceData.get(balanceId)?.balances ?? null);
    const view = completeView({
      flow,
      subject,
      transactions: h.props.state.transactions,
      completedAt: h.props.completedAt,
      now: model.now,
      timeZone: DateTime.zoneMakeLocal(),
      position: balances === null ? null : { balances },
      t,
      locale: translator.language,
      tokenLogo: (token) => tokenLogo(configuration, token, { badge: "none" }),
    });
    const ledgerLive = wallet.connection.isLedgerLive && !isMobile();
    const done = {
      disabled: false,
      loading: false,
      // A continued action goes back to Activity, where it was continued.
      label:
        flow._tag === "Continue"
          ? t("activity.complete.continue")
          : t("complete.continue", ledgerLive ? { context: "ledger" } : {}),
      onPress: CompleteMessage.PressedDone(),
    };
    // Once the portfolio holds the position the flow acted on, it leads
    // there; Ledger Live's own dashboard shows positions instead.
    const viewPosition =
      balanceId === null || ledgerLive
        ? null
        : {
            disabled: false,
            loading: false,
            label: t("complete.view_position"),
            onIntent: CompleteMessage.ApproachedPage({
              page: "PositionDetails",
            }),
            onPress: CompleteMessage.PressedViewPosition({ balanceId }),
          };
    return PageContainer(h, { testId: "yield-complete" }).children(
      CompleteSummary(h, {
        as: "h1",
        title: view.title,
        mark: view.mark,
        detail: view.detail,
        provider: view.provider,
        position: view.position,
        rows: view.rows,
        note: view.note,
        transactions: {
          heading: t("complete.transactions"),
          newTabLabel: t("shared.opens_in_new_tab"),
          items: view.transactions,
          onOpen: CompleteMessage.OpenedTransaction(),
        },
      }),
      PageCtaButton(h, {
        cta: viewPosition ?? done,
        secondary:
          viewPosition === null ? null : { ...done, variant: "secondary" },
      })
    );
  },
});
