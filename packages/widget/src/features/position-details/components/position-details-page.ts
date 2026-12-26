/**
 * A position's page, its Model, messages and logic shared by both Layouts:
 * `components/compact/` and `components/dashboard/` give it their views. It
 * is keyed by its route's position (Yield and balance), shows the position's
 * overview, reveals or hides its confidential balances, loads a failed page
 * again, leaves for the positions list once the wallet no longer holds the
 * position, and reports its page view with the Yield's name once it loads.
 */
import { DateTime, Effect, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import {
  Command,
  Query,
  Route,
  Router,
  Subscription,
  UiSchema,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { YieldPendingActionType } from "../../../domain/earn/action-models.ts";
import { YieldId } from "../../../domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../domain/portfolio/positions.ts";
import { walletScopeOwnerId } from "../../../domain/wallet/wallet-scope.ts";
import {
  WalletScopeOwnerArgs,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import {
  onRichError,
  presentRichError,
  richErrorArgs,
} from "../../../queries/rich-error.ts";
import { TokenPrices } from "../../../queries/token-prices/token-prices.ts";
import { YieldOpportunity } from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import { ApiRequestError } from "../../../services/api/resource-sources.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import {
  ConfidentialBalances,
  RevealOutcome,
  RevealState,
} from "../../portfolio/views.ts";
import { trackPageOf } from "../../tracking/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  formsForPosition,
  type PositionDraft,
} from "../model/position-draft.ts";
import { PositionActions } from "./position-actions.ts";
import {
  type PositionActionFacts,
  positionDetailsQueries,
  positionDetailsSources,
  walletScope,
} from "./position-details-source.ts";
import { PositionDraftKey } from "./position-draft-key.ts";

/**
 * Loads the position's page again after it failed: its Yield and the
 * wallet's positions. What still shows keeps its value while it reloads.
 */
export class RetryPositionDetails extends Command.Service<RetryPositionDetails>()(
  "@stakekit/widget/features/position-details/RetryPositionDetails",
  {
    args: { yieldId: YieldId, owner: Schema.NullOr(WalletScopeOwnerArgs) },
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      // The Widget Instance's query cache, where the entries refresh.
      const cache = yield* Effect.context<Query.Cache>();
      return ({ yieldId, owner }) =>
        Effect.all(
          [
            YieldOpportunity.invalidate({ yieldId }),
            ...(owner === null ? [] : [YieldPositions.invalidate(owner)]),
          ],
          { discard: true }
        ).pipe(Effect.provide(cache));
    })
  );
}

/** Presents the Yield's failed load in the rich-error modal. */
export class PresentYieldError extends Command.Service<PresentYieldError>()(
  "@stakekit/widget/features/position-details/PresentYieldError",
  { args: richErrorArgs(YieldOpportunity) }
) {
  static readonly layer = this.toLayer(presentRichError(YieldOpportunity));
}

/** Presents the positions' failed load in the rich-error modal. */
class PresentPositionsError extends Command.Service<PresentPositionsError>()(
  "@stakekit/widget/features/position-details/PresentPositionsError",
  { args: richErrorArgs(YieldPositions) }
) {
  static readonly layer = this.toLayer(presentRichError(YieldPositions));
}

/** Presents the prices' failed load in the rich-error modal. */
class PresentPricesError extends Command.Service<PresentPricesError>()(
  "@stakekit/widget/features/position-details/PresentPricesError",
  { args: richErrorArgs(TokenPrices) }
) {
  static readonly layer = this.toLayer(presentRichError(TokenPrices));
}

export const PositionDetailsMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  PressedRetry: {},
  PressedReveal: {},
  PressedHide: {},
  EndedReveal: { outcome: RevealOutcome },
  ToggledDetails: { open: Schema.Boolean },
  ToggledFacts: { open: Schema.Boolean },
  ToggledValidator: { key: Schema.String, open: Schema.Boolean },
  ToggledFactTip: { id: Schema.String, open: Schema.Boolean },
  ToggledEarnedInfo: { open: Schema.Boolean },
  LostPosition: {},
  FailedYield: { error: ApiRequestError },
  FailedPositions: { error: ApiRequestError },
  FailedPrices: { error: ApiRequestError },
});
export type PositionDetailsMessage = typeof PositionDetailsMessage.Type;

const PositionDetailsModel = Schema.Struct({
  /** The presentation clock; null until it first ticked. */
  now: Schema.NullOr(Schema.DateTimeUtc),
  reveal: RevealState,
  /** The Details card, open at first. */
  detailsOpen: Schema.Boolean,
  /** The info tip on what the position earned all time. */
  earnedInfoOpen: Schema.Boolean,
  /** The Yield's facts, open at first. */
  factsOpen: Schema.Boolean,
  /** The validators whose facts are open, by key. */
  openValidators: Schema.Array(Schema.String),
  /** The Yield facts' open info tip, by the fact it explains. */
  factTip: Schema.NullOr(Schema.String),
});
export type PositionDetailsModel = typeof PositionDetailsModel.Type;

const PositionDetailsProps = Schema.Struct({
  integrationId: YieldId,
  balanceId: BalanceDataKey,
  /** A deep-linked pending action whose validators are to be chosen. */
  selectValidator: Schema.NullOr(YieldPendingActionType),
  /**
   * A flow started from the position runs in the page (the Dashboard's left
   * column, `flow` slot): the page keeps its pane meanwhile.
   */
  flowActive: Schema.Boolean,
});
type PositionDetailsProps = typeof PositionDetailsProps.Type;

/** The routes a position's page leaves for. */
const PositionDetailsRoute = Route.union({ Positions: yieldRoutes.Positions });

/** How often the page's presentation clock ticks: campaigns start and end. */
const clockInterval = "1 minute";

export const positionDetailsPage = Html.component({
  name: "PositionDetailsPage",
  props: PositionDetailsProps,
  slots: ["flow"],
  model: PositionDetailsModel,
  message: PositionDetailsMessage,
  reads: {
    wallet: WalletKey,
    instance: WidgetInstanceKey,
    draft: PositionDraftKey,
  },
  queries: {
    ...positionDetailsQueries,
    opportunity: {
      ...positionDetailsQueries.opportunity,
      onChange: onRichError((error) =>
        PositionDetailsMessage.FailedYield({ error })
      ),
    },
    positions: {
      ...positionDetailsQueries.positions,
      onChange: onRichError((error) =>
        PositionDetailsMessage.FailedPositions({ error })
      ),
    },
    prices: {
      ...positionDetailsQueries.prices,
      onChange: onRichError((error) =>
        PositionDetailsMessage.FailedPrices({ error })
      ),
    },
  },
});

export const positionDetailsPageInit = () => ({
  now: null,
  reveal: "idle" as const,
  detailsOpen: true,
  factsOpen: true,
  openValidators: [],
  factTip: null,
  earnedInfoOpen: false,
});

export const positionDetailsPageUpdate = positionDetailsPage.update({
  Ticked: ($, { now }) => $.evolve({ now }),
  PressedRetry: ($) => {
    const scope = walletScope($.reads.wallet);
    return $.run(
      RetryPositionDetails.make({
        yieldId: $.props.integrationId,
        owner: scope === null ? null : walletScopeOwnerArgs(scope),
      }).pipe(Command.asNoop)
    );
  },
  PressedReveal: ($) => {
    const scope = walletScope($.reads.wallet);
    const { integration, balances } = positionDetailsSources({
      props: $.props,
      queries: $.queries,
      now: $.model.now,
    });
    return scope === null || $.model.reveal === "revealing"
      ? $.model
      : $.evolve({ reveal: "revealing" }).run(
          ConfidentialBalances.make({
            scope,
            reveal:
              integration === null
                ? []
                : [
                    {
                      balances,
                      yieldDto: integration,
                    },
                  ],
          }).pipe(
            Command.map((outcome) =>
              PositionDetailsMessage.EndedReveal({ outcome })
            )
          )
        );
  },
  PressedHide: ($) => {
    const scope = walletScope($.reads.wallet);
    return scope === null
      ? $.model
      : $.evolve({ reveal: "idle" }).run(
          ConfidentialBalances.make({ scope, reveal: null }).pipe(
            Command.map((outcome) =>
              PositionDetailsMessage.EndedReveal({ outcome })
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
  ToggledDetails: ($, { open }) => $.evolve({ detailsOpen: open }),
  ToggledFacts: ($, { open }) => $.evolve({ factsOpen: open }),
  ToggledValidator: ($, { key, open }) =>
    $.evolve({
      openValidators: [
        ...$.model.openValidators.filter((shown) => shown !== key),
        ...(open ? [key] : []),
      ],
    }),
  // A tip closing leaves another that opened since alone.
  ToggledFactTip: ($, { id, open }) =>
    open || $.model.factTip === id
      ? $.evolve({ factTip: open ? id : null })
      : $.model,
  ToggledEarnedInfo: ($, { open }) => $.evolve({ earnedInfoOpen: open }),
  LostPosition: ($) =>
    $.run(
      Router.replace(
        PositionDetailsRoute,
        PositionDetailsRoute.Positions()
      ).pipe(Command.asNoop)
    ),
  FailedYield: ($, { error }) =>
    $.run(
      PresentYieldError.make({
        error,
        args: { yieldId: $.props.integrationId },
      }).pipe(Command.asNoop)
    ),
  FailedPositions: ($, { error }) => {
    const scope = walletScope($.reads.wallet);
    return scope === null
      ? $.model
      : $.run(
          PresentPositionsError.make({
            error,
            args: walletScopeOwnerArgs(scope),
          }).pipe(Command.asNoop)
        );
  },
  FailedPrices: ($, { error }) => {
    const args = positionDetailsQueries.prices.args($);
    return args === undefined
      ? $.model
      : $.run(PresentPricesError.make({ error, args }).pipe(Command.asNoop));
  },
});

export const positionDetailsPageSubscriptions =
  positionDetailsPage.subscriptions(({ props, model, queries }) => {
    const sources = positionDetailsSources({ props, queries, now: model.now });
    // The page reports once its Yield's name is known, once per Yield: a
    // refetch that renames it reports nothing again.
    const yieldName = Option.getOrUndefined(
      Option.map(
        AsyncResult.value(queries.opportunity),
        (yieldDto) => yieldDto.metadata.name
      )
    );
    return [
      yieldName !== undefined &&
        trackPageOf(props.integrationId, "Position details", {
          yield: yieldName,
        }),
      Subscription.make("clock", clockInterval, (interval) =>
        Stream.fromEffectSchedule(DateTime.now, Schedule.spaced(interval)).pipe(
          Stream.map((now) => PositionDetailsMessage.Ticked({ now }))
        )
      ),
      sources.page._tag === "PositionLost" &&
        !props.flowActive &&
        Subscription.make(
          "position-lost",
          `${props.integrationId}/${props.balanceId}`,
          () => Stream.make(PositionDetailsMessage.LostPosition())
        ),
    ];
  });

/**
 * The key of a part of the position's page that loads in a Loading Region:
 * one per position and Wallet Scope Owner, so another owner's position
 * loads afresh while a refresh of the same owner keeps what shows.
 */
export const positionDetailsRegionKey = (
  {
    integrationId,
    balanceId,
  }: Pick<PositionDetailsProps, "integrationId" | "balanceId">,
  wallet: WalletShare,
  part: "page" | "actions" | "overview"
) => {
  const ownerKey = walletScopeOwnerId(walletScope(wallet));
  return `position-${part}:${integrationId}:${balanceId}:${ownerKey}`;
};

/**
 * The position's actions as its page places them: they tick with the page's
 * clock and reveal confidential balances through the page. Typed amounts
 * and an open validator selection belong to the Wallet Scope Owner they
 * were entered for: another owner starts the actions afresh, while a
 * refresh of the same owner's additional addresses keeps them.
 */
export const positionActionsOf = (
  h: Html.H<PositionDetailsMessage>,
  props: PositionDetailsProps,
  model: PositionDetailsModel,
  wallet: WalletShare,
  draft: PositionDraft | null,
  position: PositionActionFacts,
  placement: "inline" | "pane" = "inline"
) => {
  const scope = walletScope(wallet);
  const owner = scope === null ? null : walletScopeOwnerArgs(scope);
  return PositionActions(h, {
    key:
      owner === null
        ? "position-actions"
        : `position-actions:${owner.network}:${owner.address}`,
    props: {
      integrationId: props.integrationId,
      balanceId: props.balanceId,
      transitionTabs: placement === "pane",
      draft: formsForPosition(draft, props, owner),
      position,
      selectValidator: props.selectValidator,
      revealing: model.reveal === "revealing",
      revealFailed: model.reveal === "failed",
    },
    onEmit: { PressedReveal: () => PositionDetailsMessage.PressedReveal() },
  });
};

export const positionDetailsPageLayer = [
  RetryPositionDetails.layer,
  ConfidentialBalances.layer,
  PresentYieldError.layer,
  PresentPositionsError.layer,
  PresentPricesError.layer,
] as const;
