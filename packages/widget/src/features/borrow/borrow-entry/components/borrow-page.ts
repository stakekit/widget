import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BorrowEntryReviewIntake } from "../../../../domain/borrow-flow/review-intake.ts";
import {
  decodeTokenId,
  MarketId,
  TokenId,
} from "../../../../domain/borrow/ids.ts";
import { exactDecimal } from "../../../../domain/finance/exact.ts";
import type { WalletScopeKey } from "../../../../domain/wallet/wallet-scope.ts";
import { BorrowIntegrations } from "../../../../queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../../queries/borrow-markets/borrow-markets.ts";
import {
  BorrowPositionData,
  borrowPositionsOf,
  positionMarketsArgs,
} from "../../../../queries/borrow-positions/borrow-positions.ts";
import { TokenBalances } from "../../../../queries/token-balances/token-balances.ts";
import type { WidgetConfig } from "../../../../services/config/widget-config-model.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import { walletScopeFromState } from "../../../../services/wallet/wallet-scope-adapter.ts";
import {
  formatNumber,
  formatTokenAmount,
} from "../../../../shared/lib/number-format.ts";
import { EmptyState, Notice, SplitView, Stack } from "../../../../ui/index.ts";
import { getBorrowReviewTrackingProperties } from "../../../borrow-transaction-flow/index.ts";
import {
  BorrowFlow,
  BorrowFlowRoute,
  borrowEntryReviewIntakeOf,
} from "../../../borrow-transaction-flow/views.ts";
import { trackEvent, trackPage } from "../../../tracking/views.ts";
import type { WalletShare } from "../../../wallet/index.ts";
import { WalletKey } from "../../../wallet/views.ts";
import { WidgetInstanceKey } from "../../../widget-instance/index.ts";
import { PageCtaButton } from "../../../widget-shell/views.ts";
import { borrowAmountField } from "../../amount-input/views.ts";
import {
  type BorrowOwner,
  borrowOwnerOf,
  currentBorrowPositions,
} from "../../positions/index.ts";
import { projectBorrowWalletView } from "../../wallet/index.ts";
import {
  type BorrowEntryView,
  BorrowEntryKey as BorrowEntryViewKey,
  type BorrowFormAction,
  resolveBorrowEntryView,
} from "../model/borrow-entry.ts";
import {
  borrowFormForCatalog,
  borrowFormOf,
  changedBorrowForm,
} from "../model/borrow-form.ts";
import { borrowFlowDetailsOf } from "../model/flow-details.ts";
import { BorrowEntryKey, ChangedBorrowForm } from "./borrow-entry-key.ts";
import { collateralSelect } from "./collateral-select.ts";
import { borrowEntryDetails, borrowMarketDetails } from "./details-panel.ts";
import { borrowFormDetails } from "./form-details.ts";
import { marketSelect } from "./market-select.ts";
import { BorrowNetworkRecovery, borrowConnectCta } from "./network-recovery.ts";
import { borrowDetailsSkeleton, borrowFormSkeleton } from "./skeletons.ts";

const DetailsSectionSchema = Schema.Literals(["about", "stats", "protocol"]);

export const BorrowPageMessage = UiSchema.TaggedEnum({
  ChangedBorrowAmount: { amount: Schema.String },
  ChangedCollateralAmount: { amount: Schema.String },
  PressedCollateralMax: {},
  ToggledBalance: {},
  OpenedSheet: { sheet: Schema.Literals(["market", "collateral"]) },
  ClosedSheet: {},
  ChangedSheetQuery: { query: Schema.String },
  ChoseMarket: { marketId: MarketId },
  ChoseCollateral: { tokenId: TokenId },
  ToggledDetails: { section: DetailsSectionSchema, open: Schema.Boolean },
  PressedRetryCatalog: {},
  SettledMarkets: {},
  PressedReview: {},
  ShowedReview: { intake: Schema.toType(BorrowEntryReviewIntake) },
});
type BorrowPageMessage = typeof BorrowPageMessage.Type;

/** What the page tells its Layout. */
export const BorrowPageEvents = UiSchema.TaggedEnum({
  /** The wallet's Borrow markets loaded: the other tabs may warm. */
  MarketsReady: {},
});

/** The wallet's scope, and its owner on a Borrow network. */
type BorrowScope = Readonly<{ scope: WalletScopeKey; owner: BorrowOwner }>;

/** Whose form the page shows: the wallet's owner on a Borrow network. */
const borrowScopeOf = (
  configuration: WidgetConfig,
  wallet: WalletShare
): BorrowScope | undefined => {
  const scope = walletScopeFromState(wallet.connection);
  const owner = borrowOwnerOf({
    borrowEnabled: configuration.borrowEnabled,
    scope,
  });
  return scope === null || owner === undefined ? undefined : { scope, owner };
};

const ownerOf = (configuration: WidgetConfig, wallet: WalletShare) =>
  borrowScopeOf(configuration, wallet)?.owner;

type Reads = Readonly<{
  instance: Readonly<{ configuration: WidgetConfig }>;
  wallet: WalletShare;
  entry: Readonly<{ form: typeof ChangedBorrowForm.Type.form | null }>;
}>;

type Results = Readonly<{
  markets: AsyncResult.AsyncResult<
    typeof BorrowMarkets.success.Type,
    typeof BorrowMarkets.error.Type
  >;
  integrations: AsyncResult.AsyncResult<
    typeof BorrowIntegrations.success.Type,
    typeof BorrowIntegrations.error.Type
  >;
  positionData: AsyncResult.AsyncResult<
    typeof BorrowPositionData.success.Type,
    typeof BorrowPositionData.error.Type
  >;
  positionMarkets: AsyncResult.AsyncResult<
    typeof BorrowMarkets.success.Type,
    typeof BorrowMarkets.error.Type
  >;
  tokenBalances: AsyncResult.AsyncResult<
    typeof TokenBalances.success.Type,
    typeof TokenBalances.error.Type
  >;
}>;

/** The entry form as it shows, for the form's owner. */
const entryView = (
  { owner, scope }: BorrowScope,
  reads: Reads,
  queries: Results
): BorrowEntryView => {
  const form = borrowFormOf(reads.entry.form, owner);
  const tokenBalances = AsyncResult.isSuccess(queries.tokenBalances)
    ? queries.tokenBalances.value
    : null;
  return {
    ...resolveBorrowEntryView({
      integrationsResult: queries.integrations,
      intent: form.intent,
      key: new BorrowEntryViewKey({
        network: owner.network,
        scope,
      }),
      marketsResult: queries.markets,
      positionsResult: currentBorrowPositions(
        owner,
        borrowPositionsOf(queries.positionData, queries.positionMarkets)
      ),
      tokenBalances: tokenBalances ?? [],
      tokenBalancesAvailable: tokenBalances !== null,
    }),
    catalogResetNotice: form.catalogResetNotice,
  };
};

const BorrowPageModel = Schema.Struct({
  /** The open sheet, choosing the market or the collateral. */
  sheet: Schema.NullOr(Schema.Literals(["market", "collateral"])),
  /** What is searched in the open sheet. */
  query: Schema.String,
  /** Whether the collateral balance shows at full precision. */
  balanceExpanded: Schema.Boolean,
  closedSections: Schema.Array(DetailsSectionSchema),
  /**
   * What the flow's Review started from: the market its details describe
   * while the flow shows, never the form's current selection.
   */
  flowIntake: Schema.NullOr(Schema.toType(BorrowEntryReviewIntake)),
});

/** Loads the entry's markets and integrations again after they failed. */
export class RetryBorrowCatalog extends Command.Service<RetryBorrowCatalog>()(
  "@stakekit/widget/features/borrow/RetryBorrowCatalog",
  {
    args: BorrowMarkets.args,
    invalidates: (args) => [BorrowMarkets.entry(args), BorrowIntegrations],
  }
) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

/**
 * The Borrow page (spec §4): the entry form beside the details of its
 * market, once a wallet is on a Borrow network; otherwise what gets it
 * there. The form's state is the Borrow entry owner's, which the page sends
 * each change. On a Borrow flow's route the flow takes the form's place,
 * beside the market it started on.
 */
export const BorrowEntryPageNoDeps = Html.component({
  name: "BorrowEntryPage",
  props: Schema.Struct({
    /** The Borrow flow's route; null on the form's. */
    flow: Schema.NullOr(BorrowFlowRoute),
  }),
  model: BorrowPageModel,
  message: BorrowPageMessage,
  events: BorrowPageEvents,
  reads: {
    instance: WidgetInstanceKey,
    wallet: WalletKey,
    entry: BorrowEntryKey,
  },
  queries: {
    markets: {
      query: BorrowMarkets,
      args: ({ reads }) => {
        const owner = ownerOf(reads.instance.configuration, reads.wallet);
        return owner === undefined
          ? undefined
          : {
              network: owner.network,
              scope: reads.instance.configuration.borrowMarketsScope,
            };
      },
      onChange: (result) =>
        AsyncResult.isSuccess(result) && !result.waiting
          ? BorrowPageMessage.SettledMarkets()
          : undefined,
    },
    integrations: {
      query: BorrowIntegrations,
      args: ({ reads }) =>
        ownerOf(reads.instance.configuration, reads.wallet) === undefined
          ? undefined
          : {},
    },
    positionData: {
      query: BorrowPositionData,
      args: ({ reads }) => ownerOf(reads.instance.configuration, reads.wallet),
    },
    positionMarkets: {
      query: BorrowMarkets,
      args: ({ reads }) => {
        const owner = ownerOf(reads.instance.configuration, reads.wallet);
        return owner === undefined
          ? undefined
          : positionMarketsArgs(owner.network);
      },
    },
    tokenBalances: {
      query: TokenBalances,
      args: ({ reads }) => ownerOf(reads.instance.configuration, reads.wallet),
    },
  },
}).make({
  init: ($) => ({
    sheet: null,
    query: "",
    balanceExpanded: false,
    closedSections: [],
    flowIntake:
      $.props.flow === null ? null : borrowEntryReviewIntakeOf($.props.flow),
  }),
  onPropsChange: (props) => {
    const intake =
      props.flow === null ? null : borrowEntryReviewIntakeOf(props.flow);
    return intake === null
      ? undefined
      : BorrowPageMessage.ShowedReview({ intake });
  },
  update: ($, message) => {
    const borrowScope = borrowScopeOf(
      $.reads.instance.configuration,
      $.reads.wallet
    );
    const owner = borrowScope?.owner;
    const changeForm = (action: BorrowFormAction) =>
      owner === undefined
        ? $.set($.model)
        : $.send(
            BorrowEntryKey,
            ChangedBorrowForm.make({
              form: changedBorrowForm({
                action,
                form: $.reads.entry.form,
                markets: $.queries.markets,
                owner,
                tokenBalances: $.queries.tokenBalances,
              }),
            })
          );
    const view = () =>
      borrowScope === undefined
        ? null
        : entryView(borrowScope, $.reads, $.queries);

    switch (message._tag) {
      case "ChangedBorrowAmount":
        return changeForm({ type: "borrowAmount/set", amount: message.amount });
      case "ChangedCollateralAmount":
        return changeForm({
          type: "collateralAmount/set",
          amount: message.amount,
        });
      case "PressedCollateralMax": {
        const current = view();
        if (
          current === null ||
          !current.canSelectCollateralMaxAmount ||
          current.selectedMarket === null
        ) {
          return $.model;
        }
        return changeForm({
          type: "collateralAmount/set",
          amount: current.projection.collateralMaxAmount,
        }).run(
          trackEvent("Borrow page max clicked", {
            collateralTokenAddress:
              current.selectedCollateralToken?.token.address,
            collateralTokenSymbol:
              current.selectedCollateralToken?.token.symbol,
            field: "collateral",
            marketId: current.selectedMarket.id,
          })
        );
      }
      case "ToggledBalance":
        return $.evolve({ balanceExpanded: !$.model.balanceExpanded });
      case "OpenedSheet":
        return $.evolve({ sheet: message.sheet, query: "" });
      case "ClosedSheet":
        return $.evolve({ sheet: null, query: "" });
      case "ChangedSheetQuery":
        return $.evolve({ query: message.query });
      case "ChoseMarket":
        return changeForm({ type: "market/select", marketId: message.marketId })
          .evolve({ sheet: null, query: "" })
          .run(
            trackEvent("Borrow market selected", { marketId: message.marketId })
          );
      case "ChoseCollateral": {
        const current = view();
        const collateralToken = current?.collateralOptions.find(
          (option) =>
            decodeTokenId(option.collateralToken.token) === message.tokenId
        )?.collateralToken;
        if (current === null || collateralToken === undefined) {
          return $.evolve({ sheet: null, query: "" });
        }
        return changeForm({
          type: "collateralToken/select",
          tokenId: message.tokenId,
        })
          .evolve({ sheet: null, query: "" })
          .run(
            trackEvent("Borrow collateral selected", {
              collateralTokenAddress: collateralToken.token.address,
              collateralTokenSymbol: collateralToken.token.symbol,
              marketId: current.selectedMarket?.id,
            })
          );
      }
      case "ToggledDetails":
        return $.evolve({
          closedSections: message.open
            ? $.model.closedSections.filter(
                (section) => section !== message.section
              )
            : [...$.model.closedSections, message.section],
        });
      case "PressedRetryCatalog": {
        if (owner === undefined) return $.model;
        return $.run(
          RetryBorrowCatalog.make({
            network: owner.network,
            scope: $.reads.instance.configuration.borrowMarketsScope,
          })
        );
      }
      case "SettledMarkets": {
        const markets = $.queries.markets;
        if (owner === undefined || !AsyncResult.isSuccess(markets)) {
          return $.model;
        }
        const form = borrowFormForCatalog({
          form: $.reads.entry.form,
          markets: markets.value,
          owner,
        });
        const ready = $.emit(BorrowPageEvents.MarketsReady());
        return form === null
          ? ready
          : ready.send(BorrowEntryKey, ChangedBorrowForm.make({ form }));
      }
      case "PressedReview": {
        const current = view();
        const preparation = current?.preparation;
        if (
          current === null ||
          !current.isActionReady ||
          preparation?._tag !== "Ready" ||
          current.selectedMarket === null
        ) {
          return $.model;
        }
        // The flow checks on arrival that this wallet still owns the intake.
        return $.run(
          Router.push(
            BorrowFlowRoute,
            BorrowFlowRoute.BorrowReview({
              search: {
                intake: {
                  review: preparation.review,
                  details: {
                    collateralToken: current.selectedCollateralToken,
                    integration: current.selectedIntegration,
                    market: current.selectedMarket,
                  },
                },
              },
            })
          ).pipe(Command.asNoop)
        ).run(
          trackEvent(
            "Borrow review clicked",
            getBorrowReviewTrackingProperties(preparation.review)
          )
        );
      }
      case "ShowedReview":
        return $.evolve({ flowIntake: message.intake });
    }
  },
  // The form's page view; a flow reports its own pages.
  subscriptions: ({ props }) => [props.flow === null && trackPage("Borrow")],
  view: (h, model) => {
    const { instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const { t } = translator;
    const walletView = projectBorrowWalletView(
      wallet.connection,
      configuration.initialChain
    );
    const borrowScope = borrowScopeOf(configuration, wallet);
    const { flow } = h.props;
    if (flow !== null) {
      return SplitView(h, {
        secondaryLabel: t("split_view.details"),
        primary: Stack(h, { gap: 8, grow: true }).children(
          BorrowFlow(h, {
            key: "flow:BorrowEntry",
            props: {
              route: flow,
              owner: walletScopeFromState(wallet.connection),
            },
          })
        ),
        secondary: flowDetails(h, {
          configuration,
          translator,
          intake: model.flowIntake,
          queries: h.queries,
          sections: {
            closed: model.closedSections,
            onToggle: (section, open) =>
              BorrowPageMessage.ToggledDetails({ section, open }),
          },
        }),
      });
    }
    const view =
      walletView.status === "ready" && borrowScope !== undefined
        ? entryView(borrowScope, h.reads, h.queries)
        : null;

    const primary = () => {
      if (view !== null) {
        return borrowForm(h, { configuration, translator, model, view });
      }
      switch (walletView.status) {
        case "ready":
        case "connecting":
          return borrowFormSkeleton(h);
        case "connection-required":
          return Stack(h, { gap: 8, grow: true }).children(
            Notice(h, {
              title: t("borrow.connect_title"),
              body: t("borrow.connect_description"),
            }),
            borrowConnectCta(h)
          );
        case "unsupported-network":
          return BorrowNetworkRecovery(h, {
            props: { recovery: walletView.recovery },
          });
      }
    };
    const details = () => {
      if (view !== null) {
        return borrowEntryDetails(h, {
          configuration,
          translator,
          view,
          sections: {
            closed: model.closedSections,
            onToggle: (section, open) =>
              BorrowPageMessage.ToggledDetails({ section, open }),
          },
          onRetry: BorrowPageMessage.PressedRetryCatalog(),
        });
      }
      return walletView.status === "connecting"
        ? borrowDetailsSkeleton(h)
        : EmptyState(h, {
            title: t("borrow.details.empty_title"),
            body: t("borrow.details.empty_description"),
          });
    };

    return SplitView(h, {
      secondaryLabel: t("split_view.details"),
      primary: Stack(h, { gap: 8, grow: true }).children(primary()),
      secondary: details(),
    });
  },
});

/**
 * The details beside a Borrow flow: the market it started on, as the live
 * catalog has it, with the max LTV the flow projected so they read the same
 * limit as Review's LTV meter.
 */
const flowDetails = (
  h: Html.H<BorrowPageMessage>,
  {
    configuration,
    translator,
    intake,
    queries,
    sections,
  }: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    intake: BorrowEntryReviewIntake | null;
    queries: Pick<Results, "markets" | "integrations">;
    sections: Parameters<
      typeof borrowMarketDetails<BorrowPageMessage>
    >[1]["sections"];
  }>
) => {
  if (intake === null) return null;
  const { summary } = intake.review;
  const details = borrowFlowDetailsOf(
    intake.details,
    AsyncResult.isSuccess(queries.markets) ? queries.markets.value : null,
    AsyncResult.isSuccess(queries.integrations)
      ? queries.integrations.value
      : null
  );
  return borrowMarketDetails(h, {
    configuration,
    translator,
    ...details,
    projectedMaxLtv:
      summary.riskStatus === "available" && summary.maxLtv !== undefined
        ? exactDecimal(summary.maxLtv)
        : undefined,
    sections,
  });
};

/** The entry form, once its wallet is on a Borrow network. */
const borrowForm = (
  h: Html.H<BorrowPageMessage>,
  {
    configuration,
    translator,
    model,
    view,
  }: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    model: typeof BorrowPageModel.Type;
    view: BorrowEntryView;
  }>
) => {
  const { t, language } = translator;
  const { selectedCollateralToken, selectedMarket, validation } = view;
  const content = () => {
    if (view.marketsView._tag === "Loading") return [borrowFormSkeleton(h)];
    if (view.marketsView._tag === "Failed") {
      return [
        Notice(h, {
          tone: "danger",
          title: t("borrow.error_title"),
          body: t("borrow.error_description"),
        }),
      ];
    }
    if (selectedMarket === null || selectedCollateralToken === null) {
      return [
        Notice(h, {
          title: t("borrow.empty_title"),
          body: t("borrow.empty_description"),
        }),
      ];
    }
    const borrowWarning = () => {
      if (validation.borrowAmountGreaterThanAvailable) {
        return t("borrow.form.validation.available_liquidity");
      }
      if (validation.projectedDebtBelowMinimum) {
        return t("borrow.form.validation.minimum_loan");
      }
      return null;
    };
    const collateralBalance = view.selectedCollateralBalance?.amount ?? "0";
    const collateralSymbol = selectedCollateralToken.token.symbol;
    const shrink = !configuration.disableResizingInputFontSize;
    const sheet = (kind: "market" | "collateral") => ({
      open: model.sheet === kind,
      query: model.sheet === kind ? model.query : "",
    });
    const sheetMessages = (kind: "market" | "collateral") => ({
      onOpen: BorrowPageMessage.OpenedSheet({ sheet: kind }),
      onClose: BorrowPageMessage.ClosedSheet(),
      onQuery: (query: string) =>
        BorrowPageMessage.ChangedSheetQuery({ query }),
    });

    return [
      borrowAmountField(h, {
        key: "borrow-amount",
        translator,
        shrink,
        testId: "borrow-amount-section",
        accessory: marketSelect(h, {
          configuration,
          translator,
          integrations: view.integrations,
          markets: view.markets,
          selectedMarketId: view.selectedMarketId,
          sheet: sheet("market"),
          ...sheetMessages("market"),
          onSelect: (marketId) => BorrowPageMessage.ChoseMarket({ marketId }),
        }),
        amount: view.borrowAmount,
        label: t("borrow.form.borrow"),
        onAmountChange: (amount) =>
          BorrowPageMessage.ChangedBorrowAmount({
            amount: amount.toString(10),
          }),
        usdValue: view.borrowAmount.multipliedBy(
          selectedMarket.loanTokenPriceUsd
        ),
        warning: borrowWarning(),
      }),
      borrowAmountField(h, {
        key: "collateral-amount",
        translator,
        shrink,
        accessory: collateralSelect(h, {
          configuration,
          translator,
          collateralOptions: view.collateralOptions,
          marketNetwork: selectedMarket.network,
          selectedCollateralTokenId: view.selectedCollateralTokenId,
          sheet: sheet("collateral"),
          ...sheetMessages("collateral"),
          onSelect: (collateralToken) =>
            BorrowPageMessage.ChoseCollateral({
              tokenId: decodeTokenId(collateralToken.token),
            }),
        }),
        amount: view.collateralAmount,
        balance: {
          short: t("borrow.form.wallet_balance", {
            amount: formatTokenAmount(collateralBalance, language, "down"),
            symbol: collateralSymbol,
          }),
          full: {
            text: t("borrow.form.wallet_balance", {
              amount: formatNumber(collateralBalance, language),
              symbol: collateralSymbol,
            }),
            expanded: model.balanceExpanded,
            onToggle: BorrowPageMessage.ToggledBalance(),
          },
        },
        label: t("borrow.form.collateral"),
        onAmountChange: (amount) =>
          BorrowPageMessage.ChangedCollateralAmount({
            amount: amount.toString(10),
          }),
        max: view.canSelectCollateralMaxAmount
          ? BorrowPageMessage.PressedCollateralMax()
          : undefined,
        usdValue: view.collateralAmount.multipliedBy(
          selectedCollateralToken.priceUsd
        ),
        warning: validation.collateralAmountGreaterThanBalance
          ? t("borrow.form.validation.wallet_balance")
          : null,
      }),
      borrowFormDetails(h, {
        translator,
        borrowAmount: view.borrowAmount,
        collateralAmount: view.collateralAmount,
        market: selectedMarket,
        projection: view.projection,
        riskBlock: validation.riskBlock,
        riskWarning: validation.riskWarning,
        walletBalances: view.walletBalances,
      }),
    ];
  };
  const ctaLabel = () => {
    if (!view.isActionReady && validation.riskBlock === null) {
      return t("borrow.enter_amounts");
    }
    // Collateral without a borrow amount opens a supply-only action.
    return view.borrowAmount.isZero()
      ? t("borrow.review_actions.supply")
      : t("borrow.review_actions.borrow");
  };

  return [
    view.catalogResetNotice &&
      Notice(h, {
        title: t("borrow.form_reset.title"),
        body: t("borrow.form_reset.description"),
      }),
    ...content(),
    PageCtaButton(h, {
      cta: {
        disabled: !view.isActionReady,
        loading: false,
        label: ctaLabel(),
        onPress: BorrowPageMessage.PressedReview(),
      },
    }),
  ];
};

export const BorrowEntryPage = Component.provide(
  BorrowEntryPageNoDeps,
  RetryBorrowCatalog.layer
);
