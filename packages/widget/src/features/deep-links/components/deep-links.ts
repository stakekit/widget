/**
 * The Widget Instance's deep links (spec §7), above a Layout's routes: a
 * Subscription observes the wallet, maintenance, the pending action a deep
 * link names and the mount animation's end, and hands each observation to
 * the `DeepLinkCoordinator`. Each link it leads to is pushed through the
 * Layout's Router, at most once per mount: a pending action to its Review
 * with the Manage intake in its search, or to its position's page with the
 * validator selection open; a position-only link to its position's page
 * once the wallet is on its yield's network. A link to a yield the host
 * closes to entering leads to the position the wallet holds in it, or to plain
 * Earn.
 */
import { Effect, Option, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import {
  Command,
  Component,
  Route,
  Router,
  Subscription,
  UiSchema,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { YieldPendingActionType } from "../../../domain/earn/action-models.ts";
import {
  ValidatorAddress,
  YieldId,
} from "../../../domain/identity/identifiers.ts";
import {
  BalanceDataKey,
  toPositionsData,
} from "../../../domain/portfolio/positions.ts";
import {
  sameWalletScopeOwner,
  WalletScopeKeySchema,
} from "../../../domain/wallet/wallet-scope.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import {
  heldEarnPositions,
  heldInYield,
} from "../../../queries/earn-positions/earn-positions.ts";
import { SingleYieldBalances } from "../../../queries/single-yield-balances/single-yield-balances.ts";
import {
  isUnderMaintenance,
  WidgetHealth,
} from "../../../queries/widget-health/widget-health.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import { DeepLinkCoordinator } from "../../../services/navigation/deep-link-coordinator.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
import { toPositionItems } from "../../portfolio/index.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  type DeepLinkTarget,
  deepLinkObservation,
  isOnYieldNetwork,
  pendingActionTarget,
} from "../model/deep-link-observation.ts";

/** Where deep links lead. */
const DeepLinkRoute = Route.union({
  PositionDetails: yieldRoutes.PositionDetails,
  PositionManageReview: yieldRoutes.PositionManageReview,
});

const DeepLinksMessage = UiSchema.TaggedEnum({
  /** The coordinator leads to `route`; `key` settles its claim. */
  Linked: { key: Schema.String, route: DeepLinkRoute },
  Settled: { key: Schema.String, followed: Schema.Boolean },
  ReadPositions: {},
});

/** The route a deep link's target is. */
const routeOf = (target: DeepLinkTarget): typeof DeepLinkRoute.Type => {
  switch (target._tag) {
    case "Position":
      return DeepLinkRoute.PositionDetails({ params: target.position });
    case "ValidatorSelection":
      return DeepLinkRoute.PositionDetails({
        params: target.position,
        search: { selectValidator: target.pendingActionType },
      });
    case "ManageReview":
      return DeepLinkRoute.PositionManageReview({
        params: target.position,
        search: { intake: target.intake },
      });
  }
};

/** Releases or keeps a deep link's claim once the Router answered. */
class SettleDeepLink extends Command.Service<SettleDeepLink>()(
  "@stakekit/widget/features/deep-links/SettleDeepLink",
  { args: { key: Schema.String, followed: Schema.Boolean } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      DeepLinkCoordinator,
      (coordinator) =>
        ({ key, followed }) =>
          coordinator.settle(key, followed)
    )
  );
}

/**
 * What the deep links read from the Layout: the init params a link names,
 * the connected Wallet Scope and whether the mount animation is done.
 */
export const DeepLinksProps = Schema.Struct({
  link: Schema.Struct({
    yieldId: Schema.NullOr(YieldId),
    balanceId: Schema.NullOr(BalanceDataKey),
    pendingaction: Schema.NullOr(YieldPendingActionType),
    validator: Schema.NullOr(ValidatorAddress),
  }),
  /** Whether the host, not the API, closes the link's yield to entering. */
  closedYield: Schema.Boolean,
  wallet: Schema.NullOr(WalletScopeKeySchema),
  ready: Schema.Boolean,
});
export type DeepLinksProps = typeof DeepLinksProps.Type;

const DeepLinksNoDeps = Html.component({
  name: "DeepLinks",
  props: DeepLinksProps,
  /** The Layout's pages, which the deep links lead between. */
  slots: ["pages"],
  model: Schema.Struct({
    /**
     * The link names a yield, alone, that the host closed as it was followed.
     * One the host closes later leads nowhere: the user is past the link.
     */
    toClosedYield: Schema.Boolean,
    /** The position `scope`'s wallet holds in it; null before it is read. */
    held: Schema.NullOr(
      Schema.Struct({
        scope: WalletScopeKeySchema,
        balanceId: Schema.NullOr(BalanceDataKey),
      })
    ),
  }),
  message: DeepLinksMessage,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
  queries: {
    health: { query: WidgetHealth, args: () => ({}) },
    providers: {
      query: YieldProviders,
      args: ({ props }) => (props.link.pendingaction === null ? undefined : {}),
    },
    opportunity: {
      query: YieldOpportunity,
      onChange: () => DeepLinksMessage.ReadPositions(),
      args: ({ model, props }) => {
        const { balanceId, pendingaction, yieldId } = props.link;
        return yieldId === null ||
          (balanceId === null && pendingaction === null && !model.toClosedYield)
          ? undefined
          : { yieldId };
      },
    },
    balances: {
      query: SingleYieldBalances,
      // Another account's balances never stand in for the connected one's.
      dropPrevious: true,
      // An action the wallet can't sign leads nowhere, as one not offered.
      args: ({ props, reads }) => {
        const { pendingaction, yieldId } = props.link;
        return pendingaction === null ||
          yieldId === null ||
          props.wallet === null ||
          !yieldActionSupport(reads.wallet.connection).pendingAction(
            { id: yieldId, network: props.wallet.network },
            pendingaction
          )
          ? undefined
          : { owner: walletScopeOwnerArgs(props.wallet), yieldId };
      },
    },
    // Read as Manage reads them, which lists the position this leads to.
    positions: {
      query: YieldPositions,
      dropPrevious: true,
      onChange: () => DeepLinksMessage.ReadPositions(),
      args: ({ model, props }) =>
        model.toClosedYield && props.wallet !== null
          ? walletScopeOwnerArgs(props.wallet)
          : undefined,
    },
  },
}).make({
  init: ({ props: { closedYield, link } }) => ({
    toClosedYield:
      closedYield && link.balanceId === null && link.pendingaction === null,
    held: null,
  }),
  update: {
    Linked: ($, { key, route }) =>
      $.run(
        Router.push(DeepLinkRoute, route).pipe(
          Command.map((outcome) =>
            DeepLinksMessage.Settled({ key, followed: outcome === "navigated" })
          )
        )
      ),
    ReadPositions: ($) => {
      const { link, wallet: scope } = $.props;
      const { opportunity, positions } = $.queries;
      if (scope === null || positions === undefined) return $.model;
      const held = heldEarnPositions(positions).filter(
        ({ yieldId }) => yieldId === link.yieldId
      );
      // Of several positions in the yield, the one Manage lists first.
      const [first] = toPositionItems(
        toPositionsData(held),
        $.reads.instance.configuration.hostProfile.prioritizePendingClaims,
        yieldActionSupport($.reads.wallet.connection)
      );
      return $.evolve({
        // Without a position on the yield's network, plain Earn it is: an
        // account chosen later doesn't follow the link.
        toClosedYield:
          first !== undefined ||
          link.yieldId === null ||
          !heldInYield(positions, link.yieldId).upToDate ||
          !isOnYieldNetwork(opportunity, scope),
        held: { scope, balanceId: first?.balanceId ?? null },
      });
    },
    Settled: ($, { key, followed }) =>
      $.run(SettleDeepLink.make({ key, followed }).pipe(Command.asNoop)),
  },
  subscriptions: ({ model, props, queries }) => {
    const { link: initParams, wallet } = props;
    const integration =
      queries.opportunity === undefined || queries.providers === undefined
        ? null
        : Option.getOrNull(
            AsyncResult.value(
              enrichedYieldOpportunity(queries.opportunity, queries.providers)
            )
          );
    const balances =
      queries.balances === undefined
        ? null
        : Option.getOrNull(AsyncResult.value(queries.balances));
    const target =
      wallet !== null && integration !== null && balances !== null
        ? pendingActionTarget({
            balances: balances.balances,
            initParams,
            integration,
            walletScope: wallet,
          })
        : null;
    const observation = deepLinkObservation({
      heldBalanceId:
        wallet !== null &&
        model.held !== null &&
        sameWalletScopeOwner(model.held.scope, wallet)
          ? model.held.balanceId
          : null,
      initParams,
      maintenance: isUnderMaintenance(queries.health),
      opportunity: queries.opportunity,
      pendingAction:
        target === null || wallet === null
          ? null
          : { target, walletScope: wallet },
      ready: props.ready,
      wallet,
    });
    // Each observation is looked at once: a new one restarts the
    // Subscription, and the coordinator leads to each link only once.
    return [
      Subscription.make(
        "deep-links",
        [
          observation.maintenance,
          observation.ready,
          observation.wallet?.address ?? null,
          observation.wallet?.network ?? null,
          observation.position?.target._tag ?? null,
          observation.pendingAction?.target._tag ?? null,
        ],
        () =>
          Stream.unwrap(
            Effect.map(DeepLinkCoordinator, (coordinator) =>
              coordinator.observe(Stream.make(observation))
            )
          ).pipe(
            Stream.map(({ key, target: linked }) =>
              DeepLinksMessage.Linked({ key, route: routeOf(linked) })
            )
          )
      ),
    ];
  },
  view: (h) => h.slots.pages,
});

/** The deep links' owner, around the Layout's pages. */
export const DeepLinks = Component.provide(
  DeepLinksNoDeps,
  SettleDeepLink.layer
);
