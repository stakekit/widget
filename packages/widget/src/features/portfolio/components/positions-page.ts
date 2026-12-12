/**
 * The Manage tab's page, its Model, messages and logic shared by both
 * Layouts: `components/compact/` and `components/dashboard/` give it their
 * views. It lists the wallet's positions under the Manage summary, reveals
 * or hides confidential balances, loads failed positions again and opens a
 * position's page.
 */
import { DateTime, Effect, Schedule, Schema, Stream } from "effect";
import { Command, Query, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { MarketId } from "../../../domain/borrow/ids.ts";
import { YieldId } from "../../../domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../domain/portfolio/positions.ts";
import { BorrowIntegrations } from "../../../queries/borrow-integrations/borrow-integrations.ts";
import { BorrowPositionData } from "../../../queries/borrow-positions/borrow-positions.ts";
import {
  WalletScopeOwnerArgs,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import { trackPage } from "../../tracking/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageIntent, PageIntentKey } from "../../widget-shell/index.ts";
import { PositionsVisit } from "../model/positions-list.ts";
import { PositionsRoute } from "./position-rows.ts";
import { positionsQueries, positionsSources } from "./positions-source.ts";
import {
  ConfidentialBalances,
  RevealOutcome,
  RevealState,
  revealPositions,
} from "./reveal-balances.ts";

/**
 * Loads the positions again after a failure: the yield positions and, where
 * Borrow is on, the Borrow integrations and the wallet's borrow positions.
 * Positions refresh only their own data, so a failed integrations load is
 * refreshed here.
 */
export class RetryPositions extends Command.Service<RetryPositions>()(
  "@stakekit/widget/features/portfolio/RetryPositions",
  { args: { owner: WalletScopeOwnerArgs, borrow: Schema.Boolean } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      // The Widget Instance's query cache, where the entries refresh.
      const cache = yield* Effect.context<Query.Cache>();
      return ({ owner, borrow }) =>
        Effect.all(
          [
            YieldPositions.invalidate(owner),
            ...(borrow
              ? [
                  BorrowIntegrations.invalidate({}),
                  BorrowPositionData.invalidate(owner),
                ]
              : []),
          ],
          { discard: true }
        ).pipe(Effect.provide(cache));
    })
  );
}

export const PositionsPageMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  PressedRetry: {},
  PressedReveal: {},
  PressedHide: {},
  EndedReveal: { outcome: RevealOutcome },
  PressedStartEarning: {},
  ApproachedPage: PageIntent,
  PressedPosition: {
    integrationId: YieldId,
    balanceId: BalanceDataKey,
    visit: PositionsVisit,
  },
  PressedBorrowPosition: { marketId: MarketId, visit: PositionsVisit },
});

const PositionsPageEvents = UiSchema.TaggedEnum({
  OpenedPosition: { visit: PositionsVisit },
});

/** How often the page's presentation clock ticks: campaigns start and end. */
const clockInterval = "1 minute";

export const positionsPage = Html.component({
  name: "PositionsPage",
  props: Schema.Struct({
    visit: Schema.optionalKey(Schema.NullOr(PositionsVisit)),
  }),
  events: PositionsPageEvents,
  model: Schema.Struct({
    /** The presentation clock; null until it first ticked. */
    now: Schema.NullOr(Schema.DateTimeUtc),
    reveal: RevealState,
  }),
  message: PositionsPageMessage,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
  queries: positionsQueries,
});

const navigation = Router.navigable(PositionsRoute);

export const positionsPageInit = () => ({
  now: null,
  reveal: "idle" as const,
});

export const positionsPageUpdate = positionsPage.update({
  Ticked: ($, { now }) => $.evolve({ now }),
  PressedRetry: ($) => {
    const { scope } = positionsSources({
      queries: $.queries,
      reads: $.reads,
      now: $.model.now,
    });
    return scope === null
      ? $.model
      : $.run(
          RetryPositions.make({
            owner: walletScopeOwnerArgs(scope),
            borrow: $.reads.instance.configuration.borrowEnabled,
          }).pipe(Command.asNoop)
        );
  },
  PressedReveal: ($) => {
    const sources = positionsSources({
      queries: $.queries,
      reads: $.reads,
      now: $.model.now,
    });
    return sources.scope === null || $.model.reveal === "revealing"
      ? $.model
      : $.evolve({ reveal: "revealing" }).run(
          ConfidentialBalances.make({
            scope: sources.scope,
            reveal: revealPositions(sources),
          }).pipe(
            Command.map((outcome) =>
              PositionsPageMessage.EndedReveal({ outcome })
            )
          )
        );
  },
  PressedHide: ($) => {
    const { scope } = positionsSources({
      queries: $.queries,
      reads: $.reads,
      now: $.model.now,
    });
    return scope === null
      ? $.model
      : $.evolve({ reveal: "idle" }).run(
          ConfidentialBalances.make({ scope, reveal: null }).pipe(
            Command.map((outcome) =>
              PositionsPageMessage.EndedReveal({ outcome })
            )
          )
        );
  },
  EndedReveal: ($, { outcome }) =>
    // Hiding interrupts a reveal, so only a reveal that ran to its end says
    // how it went.
    outcome !== "hidden" && $.model.reveal === "revealing"
      ? $.evolve({ reveal: outcome === "failed" ? "failed" : "idle" })
      : $.model,
  PressedStartEarning: ($) =>
    $.run(navigation.Earn.push().pipe(Command.asNoop)),
  ApproachedPage: ($, message) => $.send(PageIntentKey, message),
  PressedPosition: ($, { integrationId, balanceId, visit }) =>
    $.emit(PositionsPageEvents.OpenedPosition({ visit })).run(
      navigation.PositionDetails.push({
        params: { integrationId, balanceId },
      }).pipe(Command.asNoop)
    ),
  PressedBorrowPosition: ($, { marketId, visit }) =>
    $.emit(PositionsPageEvents.OpenedPosition({ visit })).run(
      navigation.BorrowPosition.push({ params: { marketId } }).pipe(
        Command.asNoop
      )
    ),
});

export const positionsPageSubscriptions = positionsPage.subscriptions(() => [
  trackPage("Positions"),
  Subscription.make("clock", clockInterval, (interval) =>
    Stream.fromEffectSchedule(DateTime.now, Schedule.spaced(interval)).pipe(
      Stream.map((now) => PositionsPageMessage.Ticked({ now }))
    )
  ),
]);

export const positionsPageLayer = [
  RetryPositions.layer,
  ConfidentialBalances.layer,
] as const;
