import { DateTime, Schedule, Schema, Stream } from "effect";
import { memoize } from "effect/Function";
import { AsyncResult } from "effect/reactivity";
import {
  Command,
  Component,
  Route,
  Router,
  Subscription,
  UiSchema,
  type View,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { isDepositYieldType } from "../../../domain/earn/yield.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { tokenString } from "../../../domain/token/token.ts";
import { EnterReviewIntake } from "../../../domain/yield-flow/enter-review-intake.ts";
import { WalletCampaignRewards } from "../../../queries/campaign-rewards/campaign-rewards.ts";
import { loadedCampaignsByYield } from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  YieldCategorySchema,
  yieldRoutes,
} from "../../../services/navigation/routes.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import { compositeKey } from "../../../shared/lib/composite-key.ts";
import {
  formatRequiredTokenAmount,
  formatUsd,
  getRoundedPercentParts,
  unavailableFigure,
} from "../../../shared/lib/number-format.ts";
import {
  AnimatedNumber,
  Box,
  Card,
  Divider,
  ErrorState,
  LoadingRegion,
  Notice,
  PaneTransition,
  Skeleton,
  SplitView,
  Stack,
  StandIn,
  Text,
} from "../../../ui/index.ts";
import { yieldCampaignView } from "../../campaigns/index.ts";
import {
  CampaignDetailsRequestKey,
  CampaignOfferBanner,
  CampaignSection,
  campaignFooterNote,
  RequestedCampaignDetails,
} from "../../campaigns/views.ts";
import type { KycStatusResult } from "../../kyc/index.ts";
import { KycGate } from "../../kyc/views.ts";
import { MountAnimationKey } from "../../mount-animation/index.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import { RetryValidatorReads } from "../../validator-selection/views.ts";
import { showsChainPickerSlot, type WalletShare } from "../../wallet/index.ts";
import {
  ChainPickerSlot,
  ConnectButton,
  WalletKey,
} from "../../wallet/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { PageIntentKey } from "../../widget-shell/index.ts";
import {
  PageContainer,
  PageCtaButton,
  type PageCta,
} from "../../widget-shell/views.ts";
import {
  type YieldEntryContext,
  blockerLabel,
  blockerRetry,
  EntryBalanceReveal,
} from "../../yield-entry/index.ts";
import {
  EntryAmountPanel,
  TronResourceSelection,
} from "../../yield-entry/views.ts";
import {
  getYieldFigures,
  getYieldTypeLabels,
} from "../../yield-presentation/index.ts";
import { MetaInfo, YieldRiskRatingSummary } from "../../yield-summary/views.ts";
import { earnEntry, earnValidationKey } from "../model/earn-page.ts";
import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";
import {
  selectCatalogYield,
  selectCategory,
  selectProviderOption,
  selectToken,
  selectTronResource,
  selectYield,
  setAmount,
} from "../model/earn-selection/transitions.ts";
import type { EarnSelection } from "../model/earn-selection/types.ts";
import { getYieldPercent } from "../model/yield-percent.ts";
import {
  campaignOffers,
  type CampaignOfferQueries,
} from "./campaign-offers.ts";
import {
  CatalogState,
  catalogPickers,
  initialCatalog,
  changeCatalog,
} from "./catalog-pickers.ts";
import { changedEarnEntry, EarnEntryKey } from "./earn-entry-key.ts";
import { EarnPageMessage as Msg, Sheet } from "./earn-message.ts";
import { EarnPaneDetails } from "./earn-pane-details.ts";
import type { EarnQueryResults } from "./earn-reads.ts";
import {
  answeredSearchYieldId,
  entryState,
  ownerArgs,
  resolve,
  tokensReady,
  validatorSheetOf,
  RetryEarn,
  selectionQueries,
  settle,
  ShownDirectorySchema,
  shownEntryState,
} from "./earn-reconciliation.ts";
import { entryProviders, providerOptions } from "./entry-providers.ts";
import { NoYields } from "./no-yields.ts";
import {
  ProviderState,
  initialProviders,
  validatorChange,
} from "./provider-intent.ts";
import { rewardDetails } from "./reward-details.ts";

const EarnPageModel = Schema.Struct({
  /** The directory shown: a wider one loads behind it, and a default keeps its token. */
  previous: Schema.NullOr(ShownDirectorySchema),
  /** The token the user last switched to: its details wait on their own. */
  switchedToken: Schema.NullOr(Schema.String),
  /** The presentation clock: what is earning now. */
  now: Schema.NullOr(Schema.DateTimeUtc),
  sheet: Schema.NullOr(Sheet),
  ...CatalogState.fields,
  balanceExpanded: Schema.Boolean,
  riskTipOpen: Schema.Boolean,
  /** The selection whose submit last failed validation. */
  submittedValidationKey: Schema.NullOr(Schema.String),
  /** Whether the Earn token catalog was reported ready. */
  tokensReady: Schema.Boolean,
  ...ProviderState.fields,
  tronOpen: Schema.Boolean,
  /** Where revealing `revealKey`'s confidential balance stands. */
  reveal: EntryBalanceReveal,
  /** The owner and token of the last reveal asked for. */
  revealKey: Schema.NullOr(Schema.String),
});
type EarnPageModel = typeof EarnPageModel.Type;

/** What the page tells its Layout. */
export const EarnPageEvents = UiSchema.TaggedEnum({
  /** The Earn token catalog settled: the other tabs may warm. */
  TokensReady: {},
  /** The `category` asked for is the user's choice now, and asked for no more. */
  TookCategory: { category: YieldCategorySchema },
});

/** Where submitting the entry goes: its Review, with the intake. */
const EarnFlowRoute = Route.union({ EarnReview: yieldRoutes.EarnReview });

type GateQueries = CampaignOfferQueries &
  Readonly<{ kycStatus: KycStatusResult }>;

type Current = Readonly<{
  model: EarnPageModel;
  queries: Partial<EarnQueryResults & GateQueries> &
    YieldEntryContext["queries"];
  reads: Readonly<{
    instance: WidgetInstanceShare;
    wallet: WalletShare;
    earnEntry: EarnEntryState | null;
  }>;
}>;

/**
 * `derive` once per query context. Effect UI gives every query's args and
 * the view of one model, props, results and reads the same `queries` object,
 * so what they derive from `Current` is computed once for all of them.
 */
const perContext = <A>(derive: (current: Current) => A) => {
  const cached = identityMemo(
    (
      queries: Current["queries"],
      model: EarnPageModel,
      instance: WidgetInstanceShare,
      wallet: WalletShare,
      earnEntry: EarnEntryState | null
    ) => derive({ queries, model, reads: { instance, wallet, earnEntry } })
  );
  return ({ queries, model, reads }: Current) =>
    cached(queries, model, reads.instance, reads.wallet, reads.earnEntry);
};

const campaignsLoading: EarnQueryResults["campaigns"] =
  AsyncResult.initial(true);
const campaignsByYieldMemo = memoize(loadedCampaignsByYield);

/**
 * The project's campaigns by yield, as far as they have loaded; the same
 * list gives the same map.
 */
const campaignsByYieldOf = ({ queries }: Current) =>
  campaignsByYieldMemo(queries.campaigns ?? campaignsLoading);

const earnKyc = KycGate((current: Current) => {
  const { connection } = current.reads.wallet;
  return {
    address: connection.status === "connected" ? connection.address : null,
    yieldDto: resolve(current).selection.yield,
  };
});

const kycOf = perContext(earnKyc.resolve);

const entryProjection = perContext((current) => {
  const view = resolve(current);
  const selected = view.selection.yield;
  return earnEntry({
    view,
    submittedValidationKey: current.model.submittedValidationKey,
    configuration: current.reads.instance.configuration,
    wallet: current.reads.wallet,
    kyc: kycOf(current),
    campaign: selected
      ? yieldCampaignView(
          campaignsByYieldOf(current),
          selected.id,
          current.model.now
        )
      : null,
    queries: current.queries,
  });
});

const offers = campaignOffers((current: Current) => ({
  selectedYield: resolve(current).selection.yield,
  categoryGrouping: current.reads.instance.configuration.earnCategoryGrouping,
  now: current.model.now,
}));

/** Tells one confidential balance from another: its owner's, of its token. */
const revealKeyOf = (
  target: ReturnType<typeof entryProjection>["form"]["revealTarget"]
) => target && compositeKey([target.owner, tokenString(target.token)]);

const providerOptionsOf = perContext((current) =>
  providerOptions(
    resolve(current).selection.yield,
    current.queries.providers,
    entryProjection(current).form.selectedProviderOption
  )
);

/**
 * The Earn page (spec §4): the Earn form over the entry state its owner
 * keeps above the routes. The user's changes go to the owner with the
 * selection they were made on. Failures show in place with a retry, never in
 * the rich-error modal. It reports its page view.
 *
 * `stacked`, the form holds every control in one column and stands in a
 * skeleton while the mount animation runs. `split`, the form sits beside the
 * details of its selection, where the provider and validators are chosen,
 * under the Campaign Offer.
 */
export const EarnPageNoDeps = Html.component({
  name: "EarnPage",
  props: Schema.Struct({
    arrangement: Schema.Literals(["stacked", "split"]),
    /** A Yield Category the user asks for, until the page takes it. */
    category: Schema.NullOr(YieldCategorySchema),
    /** The submitted selection through the flow; a reload can lack the intake. */
    review: Schema.optional(
      Schema.Struct({
        intake: Schema.NullOr(Schema.toType(EnterReviewIntake)),
      })
    ),
  }),
  slots: ["flow"],
  model: EarnPageModel,
  message: Msg,
  events: EarnPageEvents,
  reads: {
    // A live configuration can leave nothing of what the sheet lists.
    instance: { provider: WidgetInstanceKey, onChange: () => Msg.Settled() },
    wallet: WalletKey,
    earnEntry: EarnEntryKey,
    mountAnimation: MountAnimationKey,
  },
  queries: {
    ...selectionQueries(() => Msg.Settled()),
    // The wallet's rewards, for its standing in the selected yield's
    // campaign.
    campaignRewards: {
      query: WalletCampaignRewards,
      dropPrevious: true,
      args: (current) => {
        const selectedYield = resolve(current).selection.yield;
        return selectedYield &&
          yieldCampaignView(
            campaignsByYieldOf(current),
            selectedYield.id,
            current.model.now
          )
          ? ownerArgs(current)
          : undefined;
      },
    },
    ...earnKyc.queries,
    // Estimates belong to the form. Review validates its own submitted selection.
    ...EntryAmountPanel.queries<
      Current & { readonly props: { readonly review?: unknown } }
    >(entryProjection, ({ props }) => props.review === undefined),
    ...offers.queries,
  },
}).make({
  init: () => ({
    previous: null,
    switchedToken: null,
    now: null,
    sheet: null,
    ...initialCatalog,
    balanceExpanded: false,
    riskTipOpen: false,
    submittedValidationKey: null,
    tokensReady: false,
    ...initialProviders,
    tronOpen: false,
    reveal: "idle",
    revealKey: null,
  }),
  update: ($, message) => {
    const current = $ as Current;
    const changeEntry = (
      change: (entry: EarnEntryState, shown: EarnSelection) => EarnEntryState
    ) => {
      const entry = shownEntryState(current);
      const shown = resolve(current).selection;
      const next = change(entry, shown);
      if (next === entry) return $.evolve({});
      const sent = $.send(EarnEntryKey, changedEarnEntry(next));
      const tokenKey = next.chosen?.tokenKey ?? null;
      return shown.token && tokenString(shown.token.token) === tokenKey
        ? sent
        : sent.evolve({ switchedToken: tokenKey });
    };
    switch (message._tag) {
      case "Settled": {
        const previous = settle(current);
        const ready = $.model.tokensReady || tokensReady(current);
        const settled = $.evolve({
          previous,
          tokensReady: ready,
          validatorSearchYieldId: answeredSearchYieldId(current),
        });
        const reported =
          ready === $.model.tokensReady
            ? settled
            : settled.emit(EarnPageEvents.TokensReady());
        const entry = shownEntryState(current);
        const next =
          entry === entryState(current)
            ? reported
            : reported.send(EarnEntryKey, changedEarnEntry(entry));
        const { missingPage } = validatorSheetOf(current);
        return missingPage ? next.loadMore(missingPage) : next;
      }
      case "Ticked":
        return $.evolve({ now: message.now });
      case "ChangedAmount":
        return changeEntry((entry, shown) =>
          setAmount(entry, shown, message.value)
        );
      case "PressedMax":
      case "PressedMin": {
        const form = entryProjection(current).form;
        const fill =
          message._tag === "PressedMax" ? form.fillMax : form.fillMin;
        if (!fill) return $.model;
        return changeEntry((entry, shown) =>
          setAmount(entry, shown, fill.amount, fill.useMax)
        ).run(
          trackEvent(
            fill.useMax ? "Earn page max clicked" : "Earn page min clicked"
          )
        );
      }
      case "ToggledBalancePrecision":
        return $.evolve({ balanceExpanded: !$.model.balanceExpanded });
      case "OpenedSheet": {
        const opened = $.evolve({ sheet: message.sheet });
        const event = sheetOpenedEvents[message.sheet];
        return event === null ? opened : opened.run(trackEvent(event));
      }
      case "ClosedSheet": {
        // The sheet clears its own search as it closes.
        const closed = $.evolve({
          sheet: null,
          sortOpen: false,
          validatorsViewMore: false,
        });
        return $.model.sheet === "validator"
          ? closed.run(trackEvent("Select validator modal closed"))
          : closed;
      }
      case "SearchedValidator": {
        const searched = $.evolve({ validatorSearch: message.value });
        // What a search read so far is an earlier one's: its own answer settles.
        if (message.value.trim()) return searched;
        const { missingPage } = validatorSheetOf({
          ...current,
          model: searched.model,
        });
        return missingPage ? searched.loadMore(missingPage) : searched;
      }
      case "PressedViewAllValidators": {
        const viewed = $.evolve({ validatorsViewMore: true }).run(
          trackEvent("Select validator view more clicked")
        );
        return validatorSheetOf(current).nextPage === "directoryValidators"
          ? viewed.loadMore("directoryValidators")
          : viewed;
      }
      case "PressedRetryValidators": {
        const { failed } = validatorSheetOf(current);
        if (!failed) return $.model;
        const retried = failed.page ? $.loadMore(failed.page) : $.evolve({});
        return failed.reads
          ? retried.run(
              RetryValidatorReads.make(failed.reads).pipe(Command.asNoop)
            )
          : retried;
      }
      case "ReachedValidatorsEnd": {
        const { nextPage } = validatorSheetOf(current);
        return nextPage ? $.loadMore(nextPage) : $.model;
      }
      case "SelectedValidator":
      case "RemovedValidator": {
        const change = validatorChange(message, resolve(current), () =>
          validatorSheetOf(current)
        );
        if (!change) return $.model;
        const event =
          message._tag === "SelectedValidator"
            ? "Validator selected"
            : "Validator removed";
        const changed = changeEntry(change.apply).run(
          trackEvent(event, change.details)
        );
        return change.close
          ? changed
              .evolve({ sheet: null, validatorsViewMore: false })
              .run(trackEvent("Select validator modal closed"))
          : changed;
      }
      case "SelectedProvider": {
        const option = providerOptionsOf(current).items.find(
          (item) => item.value === message.id
        );
        if (!option) return $.evolve({ sheet: null });
        const value = option.value;
        return changeEntry((entry, shown) =>
          selectProviderOption(entry, shown, value)
        ).evolve({ sheet: null });
      }
      case "ChangedTronOpen":
        return $.evolve({ tronOpen: message.open });
      case "SelectedTron": {
        const value = message.value;
        return changeEntry((entry, shown) =>
          selectTronResource(entry, shown, value)
        ).evolve({ tronOpen: false });
      }
      case "SearchedToken":
      case "SearchedYield":
      case "ChangedSortOpen":
        return $.evolve(changeCatalog(message));
      case "ChangedSort":
        return $.evolve({ sortOpen: false }).send(
          EarnEntryKey,
          changedEarnEntry({ ...shownEntryState(current), sort: message.sort })
        );
      case "SelectedToken": {
        const option = resolve(current).resources.tokenOptions.items.find(
          (item) => tokenString(item.token) === message.id
        );
        if (!option) return $.evolve({ sheet: null });
        const key = tokenString(option.token);
        return changeEntry((entry, shown) => selectToken(entry, shown, key))
          .evolve({ sheet: null })
          .run(trackEvent("Token selected", { token: option.token.symbol }));
      }
      case "SelectedYield": {
        const item = resolve(current).resources.yields.items.find(
          (candidate) => candidate.id === message.id
        );
        if (!item) return $.evolve({ sheet: null });
        const yieldId: YieldId = item.id;
        return changeEntry((entry, shown) =>
          selectYield(entry, shown, yieldId)
        ).evolve({
          sheet: null,
        });
      }
      case "ChangedRiskTip":
        return $.evolve({ riskTipOpen: message.open });
      case "ApproachedPage":
        return $.send(PageIntentKey, message);
      case "PressedCta": {
        const decision = entryProjection(current).form.submission;
        switch (decision._tag) {
          case "Invalid":
            return $.evolve({
              submittedValidationKey: earnValidationKey(
                resolve(current).selection
              ),
            });
          case "StartYieldFlow": {
            return $.run(
              Router.push(
                EarnFlowRoute,
                EarnFlowRoute.EarnReview({
                  search: { intake: decision.intake },
                })
              ).pipe(Command.asNoop)
            );
          }
          // The CTA connects a wallet through `ConnectButton` meanwhile.
          case "AddLedgerAccount":
          case "ConnectWallet":
          case "KycBlocked":
          case "WrongNetwork":
          case "Unavailable":
            return $.model;
        }
      }
      case "PressedCampaignDetails": {
        const selectedYield = resolve(current).selection.yield;
        return selectedYield
          ? $.send(
              CampaignDetailsRequestKey,
              RequestedCampaignDetails.make({ yieldId: selectedYield.id })
            )
          : $.model;
      }
      case "PressedCampaignOffer": {
        const offer = offers.resolve(current);
        return offer
          ? changeEntry((entry, shown) =>
              selectCatalogYield(entry, shown, offer.target)
            )
          : $.model;
      }
      case "PressedRevealBalance":
      case "PressedHideBalance": {
        const { revealTarget } = entryProjection(current).form;
        const change = EntryAmountPanel.changeBalance(
          revealTarget,
          message._tag === "PressedHideBalance",
          (reveal) => Msg.EndedReveal({ reveal })
        );
        return change
          ? $.evolve({
              reveal: change.reveal,
              revealKey: revealKeyOf(revealTarget),
            }).run(change.command)
          : $.model;
      }
      case "EndedReveal":
        return $.model.reveal === "revealing"
          ? $.evolve({ reveal: message.reveal })
          : $.model;
      case "PressedRetry":
        return $.run(
          RetryEarn.make({ owner: ownerArgs(current) ?? null }).pipe(
            Command.asNoop
          )
        );
      case "RequestedCategory": {
        const { category } = message;
        return changeEntry((entry, shown) =>
          selectCategory(entry, shown, category)
        ).emit(EarnPageEvents.TookCategory({ category }));
      }
    }
  },
  subscriptions: ({ props }) => [
    props.review === undefined && trackPage("Earn"),
    props.category !== null &&
      Subscription.make("category", props.category, (category) =>
        Stream.make(Msg.RequestedCategory({ category }))
      ),
    Subscription.make(
      "presentation-clock",
      Stream.fromEffectSchedule(DateTime.now, Schedule.spaced("1 minute")).pipe(
        Stream.map((now) => Msg.Ticked({ now }))
      )
    ),
  ],
  view: (h, model) => {
    const current: Current = {
      model,
      queries: h.queries,
      reads: h.reads,
    };
    const { configuration, translator } = h.reads.instance;
    const { t } = translator;
    const locale = translator.language;
    const { earnPresentation } = configuration.hostProfile;
    const split = h.props.arrangement === "split";
    const { review } = h.props;
    const selectionPane = <P, S, B = never, T = never>(parts: {
      primary: View.Input<typeof Msg.Type, P>;
      secondary: View.Input<typeof Msg.Type, S>;
      banner?: View.Input<typeof Msg.Type, B>;
      sheet?: View.Input<typeof Msg.Type, T>;
    }) =>
      Stack(h, { gap: 16, grow: true }).children(
        parts.banner,
        SplitView(h, {
          secondaryLabel: t("split_view.details"),
          primary: PaneTransition(h, {
            pageKey: review === undefined ? "entry" : "flow",
            content: parts.primary,
          }),
          secondary: parts.secondary,
        }).key("split"),
        parts.sheet
      );
    if (review !== undefined) {
      return selectionPane({
        primary: Stack(h, { gap: 8, grow: true }).children(h.slots.flow),
        secondary: EarnPaneDetails(h, {
          key: "selection",
          props: { intake: review.intake },
        }),
      });
    }
    const view = resolve(current);
    const entry = entryProjection(current).form;
    const campaignsByYield = campaignsByYieldOf(current);
    const campaignOf = (yieldId: YieldId) =>
      yieldCampaignView(campaignsByYield, yieldId, model.now);
    const { owner, chosen, sort } = shownEntryState(current);
    const {
      tokenSelection,
      yieldSelection,
      tokenSheet,
      tokenTrigger,
      yieldTrigger,
      yieldSheet,
    } = catalogPickers(
      h,
      view,
      entry.token,
      h.reads.instance,
      campaignsByYield,
      sort,
      model
    );
    const { providerSummary, validatorSection, detailsProviders } =
      entryProviders(h, {
        entry,
        translator,
        model,
        optionsOf: () => providerOptionsOf(current),
        choices: () => validatorSheetOf(current),
      });
    /**
     * The form waits as one region until its amount, yield and action can
     * all show, so the first load never draws one skeleton after another.
     * Once the user has chosen a token, a new token's yields load in the
     * yield's own region, under the amount and action they already use.
     */
    const formLoading =
      entry.appLoading ||
      tokenSelection.isLoading ||
      (yieldSelection.isLoading && !chosen?.tokenKey);
    // A new wallet owner is a new form: its wait starts over.
    const formKey = compositeKey([
      "earn-form",
      owner?.network ?? null,
      owner?.address ?? null,
    ]);
    /** The amount's title above a card with the amount and the token. */
    const amountSkeleton = () =>
      Stack(h, { gap: 8 })
        .attr("aria-busy", "true")
        .children(
          Skeleton(h, { shape: "line", width: "quarter" }),
          Card(h, { variant: "field", padding: 16 }).children(
            Stack(h, { gap: 8 }).children(
              Stack(h, {
                direction: "row",
                align: "center",
                justify: "between",
                gap: 12,
              }).children(
                Skeleton(h, {
                  shape: "line",
                  variant: "display",
                  width: "half",
                }),
                Skeleton(h, { shape: "rect", width: "quarter" })
              ),
              Skeleton(h, { shape: "line", variant: "caption", width: "half" }),
              Stack(h, {
                direction: "row",
                align: "center",
                justify: "between",
                gap: 8,
              }).children(
                Skeleton(h, {
                  shape: "line",
                  variant: "caption",
                  width: "quarter",
                }),
                Skeleton(h, {
                  shape: "line",
                  variant: "caption",
                  width: "quarter",
                })
              )
            )
          )
        );

    /** The Earn card's title above a card with the rate and the yield. */
    const earnCardSkeleton = () =>
      Stack(h, { gap: 8 })
        .attr("aria-busy", "true")
        .children(
          Skeleton(h, { shape: "line", width: "quarter" }),
          Card(h, { padding: 16 }).children(
            Stack(h, { gap: 12 }).children(
              Stack(h, {
                direction: "row",
                align: "center",
                justify: "between",
                gap: 8,
              }).children(
                Skeleton(h, {
                  shape: "line",
                  variant: "title",
                  width: "quarter",
                }),
                Skeleton(h, { shape: "rect", width: "quarter" })
              ),
              Stack(h, { gap: 8 }).children(
                Skeleton(h, {
                  shape: "line",
                  variant: "caption",
                  width: "threeQuarters",
                }),
                Skeleton(h, {
                  shape: "line",
                  variant: "caption",
                  width: "half",
                })
              )
            )
          )
        );

    const loadingCta: PageCta<typeof Msg.Type> = {
      disabled: true,
      loading: false,
      label: "",
      onPress: Msg.PressedCta(),
      standIn: true,
    };

    const amountSection = () =>
      EntryAmountPanel(h, {
        key: "amount",
        shrink: !configuration.disableResizingInputFontSize,
        // The amount's title above its card; Zerion names it inside.
        labelPlacement: earnPresentation.zerion ? "inside" : "above",
        // The yield type names the amount; while a yield resolves a
        // placeholder holds the title.
        labelPending: entry.selectedStake === null && yieldSelection.isLoading,
        label: entry.selectedStake
          ? getYieldTypeLabels(entry.selectedStake, t).title
          : t("shared.amount"),
        onChange: (value) => Msg.ChangedAmount({ value }),
        token: tokenTrigger(),
        fiatValue: entry.priceUsd ? formatUsd(entry.priceUsd, locale) : "",
        entry,
        translator,
        reveal:
          model.revealKey === revealKeyOf(entry.revealTarget)
            ? model.reveal
            : "idle",
        expanded: model.balanceExpanded,
        fillFromBalance: earnPresentation.zerion,
        warnBeforeTyping: true,
        onMax: Msg.PressedMax(),
        onMin: Msg.PressedMin(),
        onToggle: Msg.ToggledBalancePrecision(),
        onReveal: Msg.PressedRevealBalance(),
        onHide: Msg.PressedHideBalance(),
        testIds: {
          root: "stake-token-section",
          input: "number-input",
          minimum: "stake-token-section-min-button",
          max: "stake-token-section-max-button",
        },
      });

    /**
     * Under the amount, what it means for the selected yield's earning
     * Campaign: how much more reaches its Campaign Minimum, worded as the
     * yield enters, or that the campaign excludes the wallet. Either way the
     * entry goes ahead at the yield's own rate.
     */
    const campaignNotice = () => {
      const notice = entry.campaignNotice;
      if (!notice) return null;
      if (notice._tag === "NotEligible") {
        return Notice(h, {
          tone: "neutral",
          title: t("campaign.rewards.notice.not_eligible_title"),
          body: t("campaign.rewards.notice.not_eligible_earn"),
          testId: "earn-campaign-notice",
        });
      }
      const { symbol } = notice.token;
      return Notice(h, {
        tone: "info",
        testId: "earn-campaign-notice",
        body: t("campaign.entry.below_minimum", {
          ...(entry.yieldType && isDepositYieldType(entry.yieldType)
            ? { context: "deposit" }
            : {}),
          shortfall: `${formatRequiredTokenAmount(notice.shortfall, locale)} ${symbol}`,
          minimum: `${formatRequiredTokenAmount(notice.minimum, locale)} ${symbol}`,
        }),
      });
    };

    const yieldContent = () => {
      if (yieldSelection.all.length === 0) {
        return Stack(h, { align: "center" }).children(
          Text(h).children(t("details.no_opportunities"))
        );
      }
      const selected = entry.selectedStake;
      const rate = selected
        ? getYieldFigures({
            yieldDto: selected,
            selectedValidators: entry.selectedValidators,
            locale,
            t,
          }).rate
        : null;
      const percent = (() => {
        if (!selected) return null;
        if (!rate) return unavailableFigure;
        const shown = getYieldPercent(rate);
        if (shown._tag === "Static") return shown.text;
        return AnimatedNumber(h, {
          key: "rate",
          value: shown.ratio,
          ...getRoundedPercentParts(locale),
        });
      })();
      const inside = earnPresentation.yieldTitle === "inside";
      const title = Text(h, {
        variant: inside ? "label" : "body",
        tone: inside ? "muted" : "default",
        weight: "medium",
      }).children(t("details.earn"));
      return Stack(h, { gap: 12 }).children(
        Stack(h, { gap: 8 }).children(
          earnPresentation.yieldTitle === "above" && title,
          Card(h, { padding: 16 }).children(
            Stack(h, { gap: 6 }).children(
              inside && title,
              Stack(h, {
                direction: "row",
                align: "center",
                justify: "between",
                gap: 8,
              }).children(
                Stack(h, {
                  direction: "row",
                  align: "baseline",
                  gap: 6,
                  wrap: true,
                }).children(
                  Box(h)
                    .attr("data-testid", "estimated-reward__percent")
                    .children(
                      Text(h, {
                        variant: "title",
                        as: "p",
                        // A zero or missing rate reads muted.
                        tone: rate?.ratio.isPositive() ? "default" : "muted",
                        numeric: true,
                      }).children(percent)
                    ),
                  rate &&
                    Text(h, { variant: "caption", tone: "muted" }).children(
                      rate.label
                    )
                ),
                selected && yieldTrigger(selected)
              ),
              selected &&
                rewardDetails(h, {
                  selected,
                  entry,
                  split,
                  earnPresentation,
                  translator,
                  campaign: campaignOf(selected.id),
                  positions: h.queries.positions,
                })
            )
          )
        ),
        selected &&
          !split &&
          YieldRiskRatingSummary(h, {
            yieldDto: selected,
            tip: {
              open: model.riskTipOpen,
              onOpenChange: (open) => Msg.ChangedRiskTip({ open }),
            },
            translator,
          }),
        selected && yieldSheet(selected)
      );
    };

    // A chosen token's yields load here, while its amount stays in use.
    const yieldSection = () =>
      LoadingRegion(h, {
        key: compositeKey([
          "earn-yield",
          entry.token ? tokenString(entry.token) : null,
        ]),
        loading: yieldSelection.isLoading,
        placeholder: earnCardSkeleton,
        content: yieldContent,
      });

    const cta = (): PageCta<typeof Msg.Type> | "connect" => {
      if (view.blockingFailure || entry.cta._tag === "Hidden") return null;
      if (entry.cta._tag !== "Submit") return "connect";
      if (!entry.selectedStake) return loadingCta;
      return {
        disabled: entry.cta.disabled,
        loading: entry.cta.loading,
        label: entry.cta.blocker
          ? blockerLabel(entry.cta.blocker, entry.symbol, t)
          : getYieldTypeLabels(entry.selectedStake, t).cta,
        onIntent:
          entry.submission._tag === "StartYieldFlow"
            ? Msg.ApproachedPage({ page: "YieldFlow" })
            : undefined,
        onPress: Msg.PressedCta(),
      };
    };

    /**
     * The yield's provider option: its logo, name, TVL and website, with a
     * change control and a sheet when there are several.
     */
    const providerSection = () => {
      if (providerOptionsOf(current).items.length === 0) return null;
      return providerSummary();
    };

    const failedPage = () =>
      PageContainer(h).children(
        ErrorState(h, {
          fill: true,
          title: t("details.load_failed_title"),
          body: t("shared.load_failed_description"),
          action: { label: t("shared.retry"), onPress: Msg.PressedRetry() },
          testId: "earn-load-failed",
        })
      );

    /** What both arrangements show, each where it places it. */
    const pageParts = () => {
      const action = cta();
      const offer = offers.resolve(current);
      const offerView = offer && campaignOf(offer.yieldDto.id);
      const selectedCampaign = entry.selectedStake
        ? campaignOf(entry.selectedStake.id)
        : null;
      const offerBanner =
        offer &&
        offerView &&
        CampaignOfferBanner(h, {
          view: offerView,
          yieldDto: offer.yieldDto,
          onSwitch: Msg.PressedCampaignOffer(),
          translator,
        });
      const kycGate = earnKyc.Notice(h, kycOf(current).notice);
      const tron = TronResourceSelection(h, {
        selectedYield: entry.selectedStake,
        value: entry.tronResource,
        invalid:
          entry.validation.submitted && entry.validation.errors.tronResource,
        open: model.tronOpen,
        onOpenChange: (open) => Msg.ChangedTronOpen({ open }),
        onSelect: (value) => Msg.SelectedTron({ value }),
        translator,
      });
      const metaInfo = MetaInfo(h, {
        notes: selectedCampaign
          ? [campaignFooterNote(selectedCampaign, translator)]
          : [],
        loading: view.loading.yields,
        now: model.now,
        selectedStake: entry.selectedStake,
        selectedToken: entry.token,
        selectedValidators: [...entry.selectedValidators.values()],
        translator,
      });
      const callToAction =
        action === "connect"
          ? Stack(h, {
              grow: true,
              justify: "end",
              actionFooter: true,
            }).children(
              ConnectButton(h, { key: "connect", props: { size: "cta" } })
            )
          : PageCtaButton(h, {
              cta: action,
              secondary: blockerRetry(entry.cta, t, Msg.PressedRetry()),
            });
      return {
        offerBanner,
        kycGate,
        tron,
        metaInfo,
        callToAction,
        selectedCampaign,
      };
    };

    /** The form's controls and its action, as they stand in while it loads. */
    const formPlaceholder = (gap: 16 | "gutter") =>
      Stack(h, { gap, grow: true }).children(
        Stack(h, { gap: 12 }).children(amountSkeleton(), earnCardSkeleton()),
        PageCtaButton(h, { cta: loadingCta })
      );

    const splitPage = () => {
      const { offerBanner, kycGate, tron, metaInfo, callToAction } =
        pageParts();
      return selectionPane({
        banner: offerBanner,
        sheet: tokenSheet(),
        secondary: EarnPaneDetails(h, {
          key: "selection",
          props: {
            intake: null,
            entry: {
              yieldDto: entry.selectedStake,
              selectionKey: compositeKey([formKey, model.switchedToken]),
              selectedValidators: [...entry.selectedValidators.values()],
              loading: entry.appLoading || yieldSelection.isLoading,
            },
          },
          slots: { providers: detailsProviders() },
        }),
        primary: LoadingRegion(h, {
          key: formKey,
          loading: formLoading,
          fill: true,
          placeholder: () => formPlaceholder(16),
          content: () =>
            Stack(h, { gap: 16, grow: true }).children(
              Stack(h, { gap: 12 }).children(
                amountSection(),
                campaignNotice(),
                yieldSection(),
                kycGate,
                tron
              ),
              earnPresentation.condensed && Divider(h),
              metaInfo,
              callToAction
            ),
        }),
      });
    };

    const stackedForm = () => {
      const {
        offerBanner,
        kycGate,
        tron,
        metaInfo,
        callToAction,
        selectedCampaign,
      } = pageParts();
      return Stack(h, { gap: "gutter", grow: true }).children(
        Stack(h, { gap: 12 }).children(
          offerBanner,
          amountSection(),
          campaignNotice(),
          yieldSection(),
          kycGate,
          providerSection(),
          validatorSection(),
          tron,
          entry.selectedStake &&
            selectedCampaign &&
            CampaignSection(h, {
              key: `campaign-section:${entry.selectedStake.id}`,
              props: {
                yieldDto: entry.selectedStake,
                view: selectedCampaign,
                defaultOpen: false,
              },
            })
        ),
        metaInfo,
        callToAction,
        tokenSheet()
      );
    };

    const noYields =
      !formLoading && (view.empty.tokens || view.empty.categories);
    const emptyPage = () =>
      NoYields(h, {
        wallet: h.reads.wallet,
        initialChain: configuration.initialChain,
        pickerBeside:
          !split && showsChainPickerSlot(h.reads.wallet, configuration),
        translator,
      });

    // The host's chain picker stays in place while the form loads.
    const stackedPage = () =>
      PageContainer(h).children(
        Stack(h, { gap: 12, grow: true }).children(
          ChainPickerSlot(h, {
            key: "chain-picker",
            props: { networkInHeader: false },
          }),
          LoadingRegion(h, {
            key: formKey,
            loading: formLoading,
            fill: true,
            placeholder: () => formPlaceholder("gutter"),
            content: noYields ? emptyPage : stackedForm,
          })
        )
      );

    // Split, the Dashboard's frame opening ends its mount animation: no
    // stand-in holds the form's place.
    if (split) {
      if (view.blockingFailure) return failedPage();
      return noYields ? PageContainer(h).children(emptyPage()) : splitPage();
    }
    return StandIn(h, {
      show: !h.reads.mountAnimation.finished,
      standIn: PageContainer(h).children(
        Stack(h, { gap: 12 }).children(amountSkeleton(), earnCardSkeleton()),
        PageCtaButton(h, { cta: loadingCta })
      ),
      content: view.blockingFailure ? failedPage() : stackedPage(),
      testIds: {
        standIn: "earn-mount-skeleton",
        content: "earn-live-presentation",
      },
    });
  },
});

/** What opening each sheet reports; the provider sheet reports nothing. */
const sheetOpenedEvents = {
  token: "Select token modal opened",
  yield: "Select yield modal opened",
  validator: "Select validator modal opened",
  provider: null,
} as const satisfies Record<typeof Sheet.Type, string | null>;

/** The Earn page with its Commands. */
export const EarnPage = Component.provide(EarnPageNoDeps, [
  RetryEarn.layer,
  RetryValidatorReads.layer,
  EntryAmountPanel.layer,
] as const);
