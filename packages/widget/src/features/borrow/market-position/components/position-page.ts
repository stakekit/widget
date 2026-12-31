import { Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Route, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { prepareClosedMarketExit } from "../../../../domain/borrow-flow/closed-market-exit.ts";
import type { UnmanagedBalance } from "../../../../domain/borrow/borrow-positions.ts";
import { MarketId, TokenAddress } from "../../../../domain/borrow/ids.ts";
import type { MarketPosition } from "../../../../domain/borrow/market-position.ts";
import { BorrowPositionActionKey } from "../../../../domain/borrow/position-action-key.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  walletScopeOwnerId,
} from "../../../../domain/wallet/wallet-scope.ts";
import {
  type BorrowOwner,
  borrowOwnerOf,
  type BorrowPositionsResults,
  borrowPositionsOf,
  borrowPositionsQueries,
  retryBorrowPositions,
} from "../../../../queries/borrow-positions/borrow-positions.ts";
import { WalletScopeOwnerArgs } from "../../../../queries/conventions.ts";
import { TokenBalances } from "../../../../queries/token-balances/token-balances.ts";
import type { WidgetConfig } from "../../../../services/config/widget-config-model.ts";
import {
  borrowRoutes,
  yieldRoutes,
} from "../../../../services/navigation/routes.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import { walletScopeFromState } from "../../../../services/wallet/wallet-scope-adapter.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../../shared/effect/async-result.ts";
import {
  EmptyState,
  ErrorState,
  LoadingRegion,
  Notice,
  PaneTransition,
  SplitView,
  Stack,
  Tabs,
  Text,
} from "../../../../ui/index.ts";
import type { BorrowTransactionFlowReview } from "../../../borrow-transaction-flow/index.ts";
import {
  BorrowFlow,
  BorrowFlowRoute,
} from "../../../borrow-transaction-flow/views.ts";
import {
  PositionPageHeader,
  UnmanagedBalanceListItem,
} from "../../../portfolio/views.ts";
import { trackPage } from "../../../tracking/views.ts";
import type { WalletShare } from "../../../wallet/index.ts";
import { WalletKey } from "../../../wallet/views.ts";
import { WidgetInstanceKey } from "../../../widget-instance/index.ts";
import {
  borrowPositionOf,
  currentBorrowPositions,
} from "../../positions/index.ts";
import { projectBorrowWalletView } from "../../wallet/index.ts";
import {
  type BorrowCollateralToggleFormView,
  type BorrowRepayFormView,
  type BorrowWithdrawFormView,
  canFillWithdrawMax,
  resolveBorrowCollateralToggleFormView,
  resolveBorrowRepayFormView,
  resolveBorrowWithdrawFormView,
  withdrawInput,
} from "../model/action-form.ts";
import {
  type BorrowPositionAction,
  type BorrowPositionDetailsModel,
  getBorrowPositionActionDescriptors,
  getBorrowPositionActions,
  getBorrowPositionDetailsModel,
} from "../model/details.ts";
import {
  type BorrowPositionFormKey,
  type BorrowPositionIntent,
  changedRepayIntent,
  changedWithdrawIntent,
  repayIntentOf,
  withdrawIntentOf,
} from "../model/position-intent.ts";
import { repayActionForm, withdrawActionForm } from "./action-forms.ts";
import {
  BorrowPositionEntryKey,
  ChangedBorrowPositionIntent,
} from "./position-entry-key.ts";
import {
  borrowPositionActionsSkeleton,
  borrowPositionDetails,
  borrowPositionHeader,
  borrowPositionInfoSkeleton,
  borrowPositionNotUpToDate,
  borrowPositionRiskAlert,
  borrowPositionSummary,
} from "./position-info.ts";

/** Where the page sends the user: off a position it cannot show. */
const PositionPageRoute = Route.union({
  Positions: yieldRoutes.Positions,
  Borrow: borrowRoutes.Borrow,
  BorrowPosition: borrowRoutes.BorrowPosition,
  BorrowPositionAction: borrowRoutes.BorrowPositionAction,
});

export const BorrowPositionPageMessage = UiSchema.TaggedEnum({
  SelectedAction: { actionId: BorrowPositionActionKey },
  FollowedLink: { actionId: BorrowPositionActionKey },
  PressedRiskRepay: {},
  ChangedRepayAmount: { amount: Schema.String },
  ToggledRepayAll: { repayAll: Schema.Boolean },
  ChangedWithdrawAmount: { amount: Schema.String },
  PressedWithdrawMax: {},
  OpenedWithdrawTokens: {},
  ClosedWithdrawTokens: {},
  ChoseWithdrawToken: { tokenAddress: TokenAddress },
  PressedReview: {},
  PressedCollateralToggle: { actionId: BorrowPositionActionKey },
  ToggledDetails: { open: Schema.Boolean },
  PressedRetry: {},
  ChangedPosition: {},
  ChangedWallet: {},
});
type BorrowPositionPageMessage = typeof BorrowPositionPageMessage.Type;

/** Loads the owner's Borrow Positions again after a failure. */
export class RetryBorrowPosition extends Command.Service<RetryBorrowPosition>()(
  "@stakekit/widget/features/borrow/RetryBorrowPosition",
  {
    args: WalletScopeOwnerArgs,
    invalidates: retryBorrowPositions,
  }
) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

type Reads = Readonly<{
  instance: Readonly<{ configuration: WidgetConfig }>;
  wallet: WalletShare;
  entry: Readonly<{ intent: BorrowPositionIntent | null }>;
}>;

type Results = BorrowPositionsResults &
  Readonly<{
    tokenBalances: AsyncResult.AsyncResult<
      typeof TokenBalances.success.Type,
      typeof TokenBalances.error.Type
    >;
  }>;

const ownerOf = (reads: Reads) =>
  borrowOwnerOf({
    borrowEnabled: reads.instance.configuration.borrowEnabled,
    scope: walletScopeFromState(reads.wallet.connection),
  });

/** The market's position as the page shows it, keeping the last one shown. */
const positionOf = (reads: Reads, queries: Results, marketId: MarketId) =>
  toPresentable(
    borrowPositionOf(
      currentBorrowPositions(ownerOf(reads), borrowPositionsOf(queries)),
      marketId
    )
  );

/** What the wallet still has in the market while the API has it closed. */
const closedBalancesOf = (reads: Reads, queries: Results, marketId: MarketId) =>
  Option.match(
    AsyncResult.value(
      currentBorrowPositions(ownerOf(reads), borrowPositionsOf(queries))
    ),
    {
      onNone: () => [],
      onSome: ({ unmanagedBalances }) =>
        unmanagedBalances.filter(
          ({ balance }) => balance.marketId === marketId
        ),
    }
  );

/** An open position, the wallet's scope and owner it belongs to. */
type Held = Readonly<{
  scope: WalletScopeKey;
  owner: BorrowOwner;
  position: MarketPosition;
}>;

const heldOf = (
  reads: Reads,
  queries: Results,
  marketId: MarketId
): Held | null => {
  const scope = walletScopeFromState(reads.wallet.connection);
  const owner = ownerOf(reads);
  const shown = positionOf(reads, queries, marketId);
  return scope === null ||
    owner === undefined ||
    shown._tag !== "Ready" ||
    shown.value === null
    ? null
    : { scope, owner, position: shown.value };
};

const formKeyOf = (
  { owner }: Held,
  marketId: MarketId,
  action: Pick<BorrowPositionAction, "id">
): BorrowPositionFormKey => ({ owner, marketId, actionId: action.id });

/** The amount actions the page offers as tabs: no collateral switch. */
const amountActions = <A extends Omit<BorrowPositionAction, "label">>(
  actions: ReadonlyArray<A>
) =>
  actions.filter(
    (action) =>
      action.type !== "enableCollateral" && action.type !== "disableCollateral"
  );

/**
 * The action the page shows: the chosen one, else Repay, the way out,
 * else the first.
 */
const selectedActionOf = <A extends Omit<BorrowPositionAction, "label">>(
  actions: ReadonlyArray<A>,
  actionId: string | null
) =>
  actions.find((candidate) => candidate.id === actionId) ??
  actions.find((candidate) => candidate.type === "repay") ??
  actions[0];

const tokenBalancesOf = (queries: Results) =>
  Option.getOrNull(AsyncResult.value(queries.tokenBalances));

const repayFormOf = (
  held: Held,
  action: Omit<BorrowPositionAction, "label">,
  reads: Reads,
  queries: Results,
  marketId: MarketId
): BorrowRepayFormView | null =>
  action.pendingContext.type === "repay"
    ? resolveBorrowRepayFormView({
        address: held.scope.address,
        context: action.pendingContext,
        intent: repayIntentOf(
          reads.entry.intent,
          formKeyOf(held, marketId, action)
        ),
        tokenBalances: tokenBalancesOf(queries),
      })
    : null;

const withdrawFormOf = (
  held: Held,
  action: Omit<BorrowPositionAction, "label">,
  reads: Reads,
  marketId: MarketId
): BorrowWithdrawFormView | null =>
  action.pendingContext.type === "withdraw"
    ? resolveBorrowWithdrawFormView({
        address: held.scope.address,
        context: action.pendingContext,
        intent: withdrawIntentOf(
          reads.entry.intent,
          formKeyOf(held, marketId, action)
        ),
      })
    : null;

const toggleFormOf = (
  held: Held,
  action: Omit<BorrowPositionAction, "label">
): BorrowCollateralToggleFormView | null =>
  action.pendingContext.type === "disableCollateral" ||
  action.pendingContext.type === "enableCollateral"
    ? resolveBorrowCollateralToggleFormView({
        address: held.scope.address,
        context: action.pendingContext,
      })
    : null;

const Selection = Schema.Struct({
  /** The chosen action; null, the page shows Repay or the first. */
  actionId: Schema.NullOr(BorrowPositionActionKey),
  /**
   * A request to focus the chosen action's amount: each new value above
   * zero asks for it, as the risk alert's Repay does. Choosing an action's
   * tab leaves it at zero.
   */
  focusRequest: Schema.Number,
});

const BorrowPositionPageModel = Schema.Struct({
  selection: Selection,
  /** The wallet owner the page opened for; another one leaves it. */
  owner: Schema.NullOr(WalletScopeOwnerArgs),
  withdrawTokensOpen: Schema.Boolean,
  detailsOpen: Schema.Boolean,
});

/**
 * A market position's own page (spec §4), laid out as the Earn tab is: on
 * the left the trail back to the positions list, the header and the
 * position's actions with the chosen one's form; on the right the position,
 * its summary, a risk alert and the details with the collateral. The forms'
 * intent belongs to the market position entry's owner, which the page sends
 * each change; the chosen action is the page's. A link to an action chooses
 * it whenever the link changes. A flow's Review, Steps or Complete runs in
 * the left column while the right keeps the position. A closed market has no
 * position: only a flow leaving it shows here, beside what is still there.
 * The header with the
 * actions, and the position's column, load in a Loading Region each, per
 * market and wallet owner.
 */
export const BorrowPositionPageNoDeps = Html.component({
  name: "BorrowPositionPage",
  props: Schema.Struct({
    marketId: MarketId,
    /** The action a link chose, from the route. */
    actionId: Schema.NullOr(BorrowPositionActionKey),
    /** The route of the position's Borrow flow; null off a flow. */
    flow: Schema.NullOr(BorrowFlowRoute),
  }),
  model: BorrowPositionPageModel,
  message: BorrowPositionPageMessage,
  reads: {
    instance: WidgetInstanceKey,
    wallet: {
      provider: WalletKey,
      onChange: () => BorrowPositionPageMessage.ChangedWallet(),
    },
    entry: BorrowPositionEntryKey,
  },
  queries: {
    ...borrowPositionsQueries(
      ({ reads }: Readonly<{ reads: Reads }>) => ownerOf(reads),
      () => BorrowPositionPageMessage.ChangedPosition()
    ),
    tokenBalances: {
      query: TokenBalances,
      dropPrevious: true,
      args: ({ reads }) => ownerOf(reads),
    },
  },
}).make({
  init: ($) => ({
    selection: { actionId: $.props.actionId, focusRequest: 0 },
    owner: null,
    withdrawTokensOpen: false,
    detailsOpen: true,
  }),
  onPropsChange: (props, previous) => {
    if (props.actionId !== null && props.actionId !== previous.actionId) {
      return BorrowPositionPageMessage.FollowedLink({
        actionId: props.actionId,
      });
    }
    // The flow may have closed the position, which kept the page for it.
    return previous.flow !== null && props.flow === null
      ? BorrowPositionPageMessage.ChangedPosition()
      : undefined;
  },
  update: ($, message: BorrowPositionPageMessage) => {
    const { marketId } = $.props;
    const held = () => heldOf($.reads, $.queries, marketId);
    const leave = (route: typeof PositionPageRoute.Type) =>
      $.run(Router.replace(PositionPageRoute, route).pipe(Command.asNoop));
    /**
     * A closed position (e.g. after a full repay) has nothing to manage; a
     * flow stays, so Complete can show the settled result.
     */
    const isClosed = (shown: Presentable<MarketPosition | null, unknown>) =>
      $.props.flow === null &&
      shown._tag === "Ready" &&
      !shown.refreshing &&
      shown.value === null;
    /** The selected amount action's form, for the change it takes. */
    const selected = () => {
      const current = held();
      if (current === null) return null;
      const action = selectedActionOf(
        amountActions(getBorrowPositionActionDescriptors(current.position)),
        $.model.selection.actionId
      );
      return action === undefined ? null : { current, action };
    };
    // Review of a prepared action, in the left column, beside the position.
    const review = (intake: BorrowTransactionFlowReview) =>
      $.run(
        Router.push(
          BorrowFlowRoute,
          BorrowFlowRoute.BorrowPositionReview({
            params: { marketId },
            search: { intake },
          })
        ).pipe(Command.asNoop)
      );
    const sendIntent = (intent: BorrowPositionIntent) =>
      $.send(
        BorrowPositionEntryKey,
        ChangedBorrowPositionIntent.make({ intent })
      );
    const changeRepay = (action: Parameters<typeof changedRepayIntent>[2]) => {
      const form = selected();
      return form === null || form.action.type !== "repay"
        ? $.model
        : sendIntent(
            changedRepayIntent(
              $.reads.entry.intent,
              formKeyOf(form.current, marketId, form.action),
              action
            )
          );
    };
    const changeWithdraw = (amount: string | null) => {
      const form = selected();
      if (form === null || form.action.pendingContext.type !== "withdraw")
        return $.model;
      const key = formKeyOf(form.current, marketId, form.action);
      const intent = withdrawIntentOf($.reads.entry.intent, key);
      const { selectedToken } = withdrawInput(
        form.action.pendingContext,
        intent
      );
      if (
        !selectedToken ||
        (amount === null &&
          !canFillWithdrawMax(form.action.pendingContext, selectedToken))
      ) {
        return $.model;
      }
      // Pin even the implicit first token when the user starts editing.
      return sendIntent(
        changedWithdrawIntent(key, {
          type: "amount/set",
          tokenAddress: selectedToken.action.args.tokenAddress,
          amount: amount ?? selectedToken.availableAmount,
        })
      );
    };

    switch (message._tag) {
      case "SelectedAction":
        return $.evolve({
          selection: { actionId: message.actionId, focusRequest: 0 },
        });
      case "FollowedLink":
        if (isClosed(positionOf($.reads, $.queries, marketId))) {
          return leave(PositionPageRoute.Positions());
        }
        return $.evolve({
          selection: { actionId: message.actionId, focusRequest: 0 },
        });
      case "PressedRiskRepay": {
        const current = held();
        const repay = current
          ? getBorrowPositionActionDescriptors(current.position).find(
              (action) => action.type === "repay"
            )
          : undefined;
        if (repay === undefined) return $.model;
        // From a flow, it opens the position on Repay.
        if ($.props.flow !== null) {
          return $.run(
            Router.push(
              PositionPageRoute,
              PositionPageRoute.BorrowPositionAction({
                params: { marketId, actionId: repay.id },
              })
            ).pipe(Command.asNoop)
          );
        }
        return $.evolve({
          selection: {
            actionId: repay.id,
            focusRequest: $.model.selection.focusRequest + 1,
          },
        });
      }
      case "ChangedRepayAmount":
        return changeRepay({ type: "amount/set", amount: message.amount });
      case "ToggledRepayAll":
        return changeRepay({
          type: "repayAll/set",
          repayAll: message.repayAll,
        });
      case "ChangedWithdrawAmount":
        return changeWithdraw(message.amount);
      case "PressedWithdrawMax":
        return changeWithdraw(null);
      case "OpenedWithdrawTokens":
        return $.evolve({ withdrawTokensOpen: true });
      case "ClosedWithdrawTokens":
        return $.evolve({ withdrawTokensOpen: false });
      case "ChoseWithdrawToken": {
        const closed = $.evolve({ withdrawTokensOpen: false });
        const form = selected();
        if (form === null || form.action.pendingContext.type !== "withdraw") {
          return closed;
        }
        const key = formKeyOf(form.current, marketId, form.action);
        const { selectedToken } = withdrawInput(
          form.action.pendingContext,
          withdrawIntentOf($.reads.entry.intent, key)
        );
        // Confirming the token shown keeps the amount typed for it.
        return selectedToken?.action.args.tokenAddress === message.tokenAddress
          ? closed
          : closed.send(
              BorrowPositionEntryKey,
              ChangedBorrowPositionIntent.make({
                intent: changedWithdrawIntent(key, {
                  type: "token/select",
                  tokenAddress: message.tokenAddress,
                }),
              })
            );
      }
      case "PressedReview": {
        const form = selected();
        if (form === null) return $.model;
        const view =
          form.action.type === "repay"
            ? repayFormOf(
                form.current,
                form.action,
                $.reads,
                $.queries,
                marketId
              )
            : withdrawFormOf(form.current, form.action, $.reads, marketId);
        return view?.canSubmit === true && view.preparation._tag === "Ready"
          ? review(view.preparation.review)
          : $.model;
      }
      case "PressedCollateralToggle": {
        const current = held();
        const action =
          current === null
            ? undefined
            : getBorrowPositionActionDescriptors(current.position).find(
                (candidate) => candidate.id === message.actionId
              );
        const view =
          current === null || action === undefined
            ? null
            : toggleFormOf(current, action);
        return view?.canSubmit === true && view.preparation._tag === "Ready"
          ? review(view.preparation.review)
          : $.model;
      }
      case "ToggledDetails":
        return $.evolve({ detailsOpen: message.open });
      case "PressedRetry": {
        const owner = ownerOf($.reads);
        return owner === undefined
          ? $.model
          : $.run(RetryBorrowPosition.make(owner));
      }
      case "ChangedPosition": {
        const shown = positionOf($.reads, $.queries, marketId);
        if (isClosed(shown)) return leave(PositionPageRoute.Positions());
        if (
          shown._tag !== "Ready" ||
          shown.refreshing ||
          shown.value === null
        ) {
          return $.model;
        }
        // A collateral switch has no form, so its link lands on the position.
        const linked = getBorrowPositionActionDescriptors(shown.value).find(
          (action) => action.id === $.props.actionId
        );
        if (
          linked?.type === "enableCollateral" ||
          linked?.type === "disableCollateral"
        ) {
          return leave(
            PositionPageRoute.BorrowPosition({ params: { marketId } })
          );
        }
        const owner = ownerOf($.reads);
        return $.model.owner === null && owner !== undefined
          ? $.evolve({ owner })
          : $.model;
      }
      case "ChangedWallet": {
        const { configuration } = $.reads.instance;
        const scope = walletScopeFromState($.reads.wallet.connection);
        const { owner } = $.model;
        // Without the wallet, or for another owner, the position is gone.
        if (scope === null || (owner && !sameWalletScopeOwner(owner, scope))) {
          return leave(PositionPageRoute.Positions());
        }
        // A chain switch passes through connecting; keep the page until then.
        const { status } = projectBorrowWalletView(
          $.reads.wallet.connection,
          configuration.initialChain
        );
        if (status === "ready" || status === "connecting") return $.model;
        return leave(PositionPageRoute.Borrow());
      }
    }
  },
  subscriptions: () => [trackPage("Position details")],
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t } = translator;
    const { marketId, flow } = h.props;
    const walletView = projectBorrowWalletView(
      h.reads.wallet.connection,
      configuration.initialChain
    );
    const shown =
      walletView.status === "connecting"
        ? ({ _tag: "Loading" } as const)
        : positionOf(h.reads, h.queries, marketId);
    const held = heldOf(h.reads, h.queries, marketId);
    const scope = walletScopeFromState(h.reads.wallet.connection);
    const ownerKey = walletScopeOwnerId(scope);
    const loading = shown._tag === "Loading";
    const header = PositionPageHeader(h, {
      key: "position-page-header",
      props: { back: "PositionsList", title: null },
    });
    const loadFailed = ErrorState(h, {
      fill: true,
      testId: "borrow-position-load-failed",
      title: t("position_details.load_failed_title"),
      body: t("shared.load_failed_description"),
      action: {
        label: t("shared.retry"),
        onPress: BorrowPositionPageMessage.PressedRetry(),
      },
    });

    // Without a flow the error and its retry take the whole page.
    if (shown._tag === "Failed" && flow === null) {
      return SplitView(h, {
        secondaryLabel: t("split_view.details"),
        secondary: Stack(h, { grow: true, gap: 16 }).children(
          header,
          loadFailed
        ),
      });
    }

    const content = () => {
      if (shown._tag === "Failed") {
        return { actions: null, info: loadFailed };
      }
      if (held === null) {
        const closed = closedBalancesOf(h.reads, h.queries, marketId);
        return {
          actions: null,
          info:
            closed.length > 0 && scope !== null
              ? closedMarketInfo(h, {
                  address: scope.address,
                  closed,
                  configuration,
                  onReview: flow?._tag === "BorrowPositionReview",
                  tokenBalances: tokenBalancesOf(h.queries),
                  translator,
                })
              : EmptyState(h, { title: t("borrow.position_details.empty") }),
        };
      }
      const { position } = held;
      const detailsModel = getBorrowPositionDetailsModel({
        locale: translator.language,
        position,
        t,
      });
      const actions = getBorrowPositionActions({ position, t });
      return {
        actions: flow === null && [
          borrowPositionHeader(h, {
            configuration,
            translator,
            model: detailsModel,
            position,
          }),
          actionsPane(h, {
            configuration,
            translator,
            held,
            actions,
            detailsModel,
            model,
            reads: h.reads,
            queries: h.queries,
            marketId,
          }),
        ],
        info: positionInfo(h, {
          translator,
          held,
          actions,
          detailsModel,
          detailsOpen: model.detailsOpen,
        }),
      };
    };
    // While the position loads, the Loading Regions show their placeholders.
    const { actions, info } = content();

    return SplitView(h, {
      secondaryLabel: t("split_view.details"),
      primary: PaneTransition(h, {
        pageKey: flow === null ? "actions" : "flow",
        content:
          flow === null
            ? Stack(h, { gap: 16 }).children(
                header,
                LoadingRegion(h, {
                  key: `borrow-position-actions:${marketId}:${ownerKey}`,
                  loading,
                  placeholder: () => borrowPositionActionsSkeleton(h),
                  content: () => Stack(h, { gap: 16 }).children(actions),
                })
              )
            : BorrowFlow(h, {
                key: "flow:MarketPosition",
                props: { route: flow, owner: scope },
              }),
      }),
      secondary: LoadingRegion(h, {
        key: `borrow-position-info:${marketId}:${ownerKey}`,
        loading,
        placeholder: () => borrowPositionInfoSkeleton(h, translator),
        content: () => Stack(h, { gap: 16 }).children(info),
      }),
    });
  },
});

/**
 * What is still in a closed market. Review came without the wallet's
 * balances, so its warning about them shows here.
 */
const closedMarketInfo = (
  h: Html.H<BorrowPositionPageMessage>,
  {
    address,
    closed,
    configuration,
    onReview,
    tokenBalances,
    translator: { t, language: locale },
  }: Readonly<{
    address: WalletScopeKey["address"];
    closed: ReadonlyArray<UnmanagedBalance>;
    configuration: WidgetConfig;
    onReview: boolean;
    tokenBalances: ReturnType<typeof tokenBalancesOf>;
    translator: Translator;
  }>
) =>
  closed.flatMap((unmanaged) => [
    UnmanagedBalanceListItem(h, { t, locale, configuration }, unmanaged),
    ...(onReview
      ? (prepareClosedMarketExit({ address, tokenBalances, unmanaged })?.summary
          .warnings ?? [])
      : []
    ).map((warning) =>
      Notice(h, {
        tone: "warning",
        title: t("borrow.review_page.warning_title"),
        body: t(`borrow.review_page.warnings.${warning}`),
      })
    ),
  ]);

/**
 * The position's summary, its risk alert and its details, under a notice
 * while they are as last read.
 */
const positionInfo = (
  h: Html.H<BorrowPositionPageMessage>,
  {
    translator,
    held,
    actions,
    detailsModel,
    detailsOpen,
  }: Readonly<{
    translator: Translator;
    held: Held;
    actions: ReadonlyArray<BorrowPositionAction>;
    detailsModel: BorrowPositionDetailsModel;
    detailsOpen: boolean;
  }>
) => [
  !held.position.upToDate &&
    borrowPositionNotUpToDate(
      h,
      translator,
      BorrowPositionPageMessage.PressedRetry()
    ),
  borrowPositionSummary(h, translator, detailsModel),
  borrowPositionRiskAlert(h, {
    translator,
    model: detailsModel,
    canRepay: actions.some((action) => action.type === "repay"),
    onRepay: BorrowPositionPageMessage.PressedRiskRepay(),
  }),
  borrowPositionDetails(h, {
    translator,
    model: detailsModel,
    position: held.position,
    actions,
    toggleOf: (action) => {
      const form = toggleFormOf(held, action);
      return {
        action,
        // Until its form resolves, a switch stays usable, as today.
        canSubmit: form === null || form.canSubmit,
        riskBlock: form?.riskBlock ?? null,
      };
    },
    open: detailsOpen,
    onOpenChange: (open) => BorrowPositionPageMessage.ToggledDetails({ open }),
    onToggle: (action) =>
      BorrowPositionPageMessage.PressedCollateralToggle({
        actionId: action.id,
      }),
  }),
];

/**
 * A market position's amount actions as tabs, Repay and Withdraw as the
 * position offers them, the selected one's form in their panel; with one
 * action, its form alone, and with none, why. The collateral switches stay
 * with the collateral in the details. The API offers no borrow or supply
 * action on an open position, so there is no Borrow more or Add collateral.
 */
const actionsPane = (
  h: Html.H<BorrowPositionPageMessage>,
  {
    configuration,
    translator,
    held,
    actions: positionActions,
    detailsModel,
    model,
    reads,
    queries,
    marketId,
  }: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    held: Held;
    actions: ReadonlyArray<BorrowPositionAction>;
    detailsModel: BorrowPositionDetailsModel;
    model: typeof BorrowPositionPageModel.Type;
    reads: Reads;
    queries: Results;
    marketId: MarketId;
  }>
) => {
  const { t } = translator;
  const actions = amountActions(positionActions);
  const action = selectedActionOf(actions, model.selection.actionId);
  if (action === undefined) {
    const reasons = detailsModel.collateralItems.flatMap(
      ({ withdrawUnavailable }) => withdrawUnavailable ?? []
    );
    return Text(h, { as: "p", tone: "muted" }).children(
      reasons.length > 0
        ? reasons.join(" ")
        : t("borrow.position_details.no_actions")
    );
  }
  const form = () => {
    const { pendingContext } = action;
    if (pendingContext.type === "repay") {
      const view = repayFormOf(held, action, reads, queries, marketId);
      return (
        view &&
        repayActionForm(h, {
          configuration,
          translator,
          context: pendingContext,
          view,
          focusRequest: model.selection.focusRequest,
          onAmountChange: (amount) =>
            BorrowPositionPageMessage.ChangedRepayAmount({
              amount: amount.toString(10),
            }),
          onRepayAllChange: (repayAll) =>
            BorrowPositionPageMessage.ToggledRepayAll({ repayAll }),
          onReview: BorrowPositionPageMessage.PressedReview(),
        })
      );
    }
    if (pendingContext.type === "withdraw") {
      const view = withdrawFormOf(held, action, reads, marketId);
      return (
        view &&
        withdrawActionForm(h, {
          configuration,
          translator,
          context: pendingContext,
          view,
          sheet: {
            open: model.withdrawTokensOpen,
            onOpen: BorrowPositionPageMessage.OpenedWithdrawTokens(),
            onClose: BorrowPositionPageMessage.ClosedWithdrawTokens(),
            onSelect: (tokenAddress) =>
              BorrowPositionPageMessage.ChoseWithdrawToken({ tokenAddress }),
          },
          onAmountChange: (amount) =>
            BorrowPositionPageMessage.ChangedWithdrawAmount({
              amount: amount.toString(10),
            }),
          onMax: BorrowPositionPageMessage.PressedWithdrawMax(),
          onReview: BorrowPositionPageMessage.PressedReview(),
        })
      );
    }
    return null;
  };
  const panel = Stack(h, {}).key(action.id).children(form());

  if (actions.length === 1) return panel;
  return Tabs(h, {
    key: "borrow-position-actions",
    transitionContent: true,
    tabs: actions.map((candidate) => ({
      value: candidate.id,
      label: candidate.label,
    })),
    value: action.id,
    onChange: (actionId) =>
      BorrowPositionPageMessage.SelectedAction({ actionId }),
    label: t("position_details.actions_label"),
    content: panel,
  });
};

export const BorrowPositionPage = Component.provide(
  BorrowPositionPageNoDeps,
  RetryBorrowPosition.layer
);
