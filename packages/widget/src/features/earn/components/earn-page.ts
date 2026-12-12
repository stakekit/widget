import type BigNumber from "bignumber.js";
import {
  DateTime,
  Effect,
  Option,
  Schedule,
  Schema,
  Stream,
  Predicate,
} from "effect";
import { memoize } from "effect/Function";
import { AsyncResult, Reactivity } from "effect/reactivity";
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

import type { WalletCampaignStanding } from "../../../domain/earn/campaign-rewards.ts";
import {
  getConfidentialAssetToken,
  getConfidentialChainId,
} from "../../../domain/earn/confidential.ts";
import { getKycProviderName } from "../../../domain/earn/kyc.ts";
import { getEffectiveYieldRewardRateDetails } from "../../../domain/earn/reward-rate.ts";
import { TronResource } from "../../../domain/earn/tron-resource.ts";
import {
  type EarnValidator,
  getMaxSelectedValidators,
} from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { type YieldSort, yieldSorts } from "../../../domain/earn/yield-sort.ts";
import {
  getYieldOutputToken,
  getYieldProviderOptions,
  getYieldRiskDisplay,
  isDepositYieldType,
  isDisplayOnlyYield,
  isYieldActionArgRequired,
  isYieldValidatorSelectionRequired,
  rankedByRewardRate,
  rankedEligibleValidators,
} from "../../../domain/earn/yield.ts";
import { ProviderId, YieldId } from "../../../domain/identity/identifiers.ts";
import {
  equalTokens,
  Token,
  tokenString,
} from "../../../domain/token/token.ts";
import { EnterReviewIntake } from "../../../domain/yield-flow/enter-review-intake.ts";
import { ActionSimulation } from "../../../queries/action-simulation/action-simulation.ts";
import { WalletCampaignRewards } from "../../../queries/campaign-rewards/campaign-rewards.ts";
import {
  type ApiReadError,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import {
  EarnTokenCatalog,
  EarnTokenOffers,
} from "../../../queries/earn-token-catalog/earn-token-catalog.ts";
import {
  earningCampaigns,
  liveCampaignRate,
  loadedCampaignsByYield,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import { RevealedValues } from "../../../queries/revealed-balances/revealed-balances.ts";
import { TokenBalances } from "../../../queries/token-balances/token-balances.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../queries/token-prices/token-prices.ts";
import {
  PreferredValidators,
  Validators,
  ValidatorsAtAddresses,
  validatorsArgs,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import {
  YieldDirectory,
  yieldDirectoryArgs,
} from "../../../queries/yield-directory/yield-directory.ts";
import { YieldKycStatus } from "../../../queries/yield-insights/yield-insights.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import {
  YieldCategorySchema,
  yieldRoutes,
} from "../../../services/navigation/routes.ts";
import { resourceInvalidationKeys } from "../../../services/resource-invalidation.ts";
import { config } from "../../../shared/config/widget-defaults.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import { amountSeparators } from "../../../shared/lib/amount-value.ts";
import { capitalizeFirstLetters } from "../../../shared/lib/formatters.ts";
import {
  formatCompactNumber,
  formatNumber,
  formatRequiredTokenAmount,
  formatRoundedPercent,
  formatTokenAmount,
  formatUsd,
  getRoundedPercentParts,
  unavailableFigure,
} from "../../../shared/lib/number-format.ts";
import {
  AmountPanel,
  AnimatedNumber,
  Avatar,
  Badge,
  Box,
  Card,
  Divider,
  ErrorState,
  ExternalLink,
  IconButton,
  MorphoMark,
  Notice,
  PaneTransition,
  PickerTrigger,
  RichText,
  Select,
  SelectSheet,
  Skeleton,
  SplitView,
  Stack,
  StandIn,
  Text,
  TextStrong,
  TokenAvatar,
} from "../../../ui/index.ts";
import {
  getCampaignBadge,
  getCampaignSelectorNote,
  yieldCampaignView,
} from "../../campaigns/index.ts";
import {
  CampaignDetailsRequestKey,
  CampaignOfferBanner,
  CampaignRateBreakdown,
  CampaignSection,
  CampaignStrip,
  campaignFooterNote,
  RequestedCampaignDetails,
} from "../../campaigns/views.ts";
import { MountAnimationKey } from "../../mount-animation/index.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import {
  ChainPickerSlot,
  ConnectButton,
  WalletKey,
} from "../../wallet/views.ts";
import {
  tokenLogo,
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { PageIntent, PageIntentKey } from "../../widget-shell/index.ts";
import {
  PageContainer,
  PageCtaButton,
  type PageCta,
} from "../../widget-shell/views.ts";
import {
  getNetworkFeeNotes,
  isHiddenTokenBalance,
  resolveYieldEntrySubmission,
  type YieldEntryCtaBlocker,
} from "../../yield-entry/index.ts";
import {
  ConfidentialEntryBalance,
  SelectValidator,
  TronResourceSelection,
} from "../../yield-entry/views.ts";
import {
  getEstimatedRewardsUsd,
  getRiskRatingTone,
  getYieldFigures,
  getYieldRiskSourceLabel,
  formatProviderWebsite,
  formatProviderWebsiteHref,
  getYieldTypeLabels,
} from "../../yield-presentation/index.ts";
import { yieldKycGate } from "../../yield-summary/index.ts";
import {
  CheckKycStatus,
  EstimatedRewardAmounts,
  isMorphoProvider,
  KycGateCard,
  kycVerification,
  KycVerificationModal,
  MetaInfo,
  OpenKycVerification,
  RewardTokenSymbols,
  YieldRiskRatingSummary,
} from "../../yield-summary/views.ts";
import { firstCampaignOffer } from "../model/campaign-offer.ts";
import {
  earnEntry,
  earnEntryPricesRequest,
  earnEntrySimulations,
  earnTokenSelection,
  earnValidationKey,
  earnYieldSelection,
  type EarnEntryGates,
} from "../model/earn-page.ts";
import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";
import type {
  EarnReads,
  EarnStage,
} from "../model/earn-selection/resolution.ts";
import {
  removeValidator,
  selectCatalogYield,
  selectCategory,
  selectProviderOption,
  selectToken,
  selectTronResource,
  selectValidator,
  selectYield,
  setAmount,
  setMaxAmount,
} from "../model/earn-selection/transitions.ts";
import type { EarnTokenOption } from "../model/earn-selection/types.ts";
import type { EarnSelectionView } from "../model/earn-selection/types.ts";
import {
  formatEntryFigure,
  formatEstimatedRewards,
} from "../model/entry-figure.ts";
import { getYieldPercent } from "../model/yield-percent.ts";
import { changedEarnIntent, EarnEntryKey } from "./earn-entry-key.ts";
import { earnEntryGates, kycRequired } from "./earn-gates.ts";
import { EarnPaneDetails } from "./earn-pane-details.ts";
import {
  categoryCatalogQueries,
  earnEntryStateOf,
  earnEntryWalletOf,
  type EarnQueryResults,
  resolveEarnFromQueries,
  type SettledSelection,
} from "./earn-reads.ts";
import {
  providerCard,
  providerCardItems,
  providerOptionCardItem,
  validatorCards,
} from "./provider-cards.ts";

/** A held settled selection, compared by reference. */
const SettledSelectionSchema = opaque(
  "SettledSelection",
  (value: unknown): value is SettledSelection =>
    Predicate.isObjectOrArray(value) && "view" in value && "owner" in value
);

const Sheet = Schema.Literals(["token", "yield", "validator", "provider"]);

const EarnPageModel = Schema.Struct({
  /** The selection last resolved, which keeps a default from jumping. */
  previous: Schema.NullOr(SettledSelectionSchema),
  /** The presentation clock: what is earning now. */
  now: Schema.NullOr(Schema.DateTimeUtc),
  sheet: Schema.NullOr(Sheet),
  tokenSearch: Schema.String,
  yieldSearch: Schema.String,
  sort: Schema.Literals(yieldSorts),
  sortOpen: Schema.Boolean,
  balanceExpanded: Schema.Boolean,
  riskTipOpen: Schema.Boolean,
  /** The selection whose submit last failed validation. */
  submittedValidationKey: Schema.NullOr(Schema.String),
  /** Whether the Earn token catalog was reported ready. */
  tokensReady: Schema.Boolean,
  validatorSearch: Schema.String,
  /** The user asked to see every validator, past the preferred ones. */
  validatorsViewMore: Schema.Boolean,
  tronOpen: Schema.Boolean,
  /** The KYC provider's verification shows in a dialog. */
  kycVerificationOpen: Schema.Boolean,
  /** Where revealing a confidential entry token's balance stands. */
  reveal: Schema.Literals(["idle", "revealing", "failed"]),
});
type EarnPageModel = typeof EarnPageModel.Type;

export const EarnPageMessage = UiSchema.TaggedEnum({
  Settled: {},
  Ticked: { now: Schema.DateTimeUtc },
  ChangedAmount: { value: Schema.String },
  PressedMax: {},
  PressedMin: {},
  ToggledBalancePrecision: {},
  OpenedSheet: { sheet: Sheet },
  ClosedSheet: {},
  SearchedToken: { value: Schema.String },
  SearchedYield: { value: Schema.String },
  SelectedToken: { id: Schema.String },
  SelectedYield: { id: Schema.String },
  ChangedSortOpen: { open: Schema.Boolean },
  ChangedSort: { sort: Schema.Literals(yieldSorts) },
  ChangedRiskTip: { open: Schema.Boolean },
  ApproachedPage: PageIntent,
  PressedCta: {},
  PressedRetry: {},
  SearchedValidator: { value: Schema.String },
  PressedViewAllValidators: {},
  ReachedValidatorsEnd: {},
  SelectedValidator: { id: Schema.String },
  RemovedValidator: { id: Schema.String },
  SelectedProvider: { id: Schema.String },
  ChangedTronOpen: { open: Schema.Boolean },
  SelectedTron: { value: TronResource },
  PressedCampaignDetails: {},
  PressedCampaignOffer: {},
  PressedKycVerify: {},
  PressedKycCheckStatus: {},
  ClosedKycVerification: {},
  PressedRevealBalance: {},
  PressedHideBalance: {},
  EndedReveal: { revealed: Schema.Boolean },
  RequestedCategory: { category: YieldCategorySchema },
});
const Msg = EarnPageMessage;

/** What the page tells its Layout. */
export const EarnPageEvents = UiSchema.TaggedEnum({
  /** The Earn token catalog settled: the other tabs may warm. */
  TokensReady: {},
});

/**
 * Loads what the Earn page reads again after it failed to load: the yields
 * catalog (yields, the tokens that earn in them and their validators) and
 * the wallet's balances and positions. What still shows keeps its value
 * while it reloads.
 */
export class RetryEarn extends Command.Service<RetryEarn>()(
  "@stakekit/widget/features/earn/RetryEarn"
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const reactivity = yield* Reactivity.Reactivity;
      return () =>
        reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
    })
  );
}

/** Where submitting the entry goes: its Review, with the intake. */
const EarnFlowRoute = Route.union({ EarnReview: yieldRoutes.EarnReview });

type GateQueries = Readonly<{
  campaignRewards: AsyncResult.AsyncResult<
    typeof WalletCampaignRewards.success.Type,
    ApiReadError
  >;
  kycStatus: AsyncResult.AsyncResult<
    typeof YieldKycStatus.success.Type,
    ApiReadError
  >;
  revealed: AsyncResult.AsyncResult<typeof RevealedValues.success.Type, never>;
  offerYields: ReadonlyArray<
    Readonly<{
      result: AsyncResult.AsyncResult<
        typeof YieldOpportunity.success.Type,
        ApiReadError
      >;
    }>
  >;
}>;

type Current = Readonly<{
  model: EarnPageModel;
  queries: Partial<EarnQueryResults & GateQueries>;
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

const resolutionsOf = perContext(
  () =>
    new Map<
      EarnStage,
      Readonly<{ view: EarnSelectionView; reads: EarnReads }>
    >()
);

/**
 * Earn's selection from the page's state and the reads it has, through
 * `through` (see `EarnStage`).
 */
const resolved = (current: Current, through: EarnStage = "all") => {
  const resolutions = resolutionsOf(current);
  const found = resolutions.get(through);
  if (found !== undefined) return found;
  const { model, queries, reads } = current;
  const resolution = resolveEarnFromQueries({
    through,
    configuration: reads.instance.configuration,
    initParams: reads.instance.initParams,
    wallet: reads.wallet,
    state: reads.earnEntry,
    previous: model.previous,
    now: model.now,
    queries,
  });
  resolutions.set(through, resolution);
  return resolution;
};

const entryStateOf = ({ reads }: Current) =>
  earnEntryStateOf({
    configuration: reads.instance.configuration,
    initParams: reads.instance.initParams,
    wallet: reads.wallet,
    state: reads.earnEntry,
  });

const ownerArgs = ({ reads }: Current) => {
  const { address, network } = reads.wallet.connection;
  return address && network
    ? walletScopeOwnerArgs({ address, network })
    : undefined;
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

/** The yields that show a campaign at `now`; the same for the same reads. */
const campaignYieldIdsOf = identityMemo(
  (
    campaignsByYield: ReturnType<typeof loadedCampaignsByYield>,
    now: DateTime.Utc | null
  ): ReadonlySet<YieldId> =>
    new Set(
      [...campaignsByYield.keys()].filter(
        (id) => yieldCampaignView(campaignsByYield, id, now) !== null
      )
    )
);

/** The KYC gate of the selected yield. */
const kycOf = perContext((current) => {
  const yieldDto = resolved(current).view.selection.yield;
  return yieldKycGate({
    enabled: kycRequired(
      yieldDto,
      current.reads.wallet.connection.status === "connected"
    ),
    result: current.queries.kycStatus,
    yieldDto,
  });
});

/** What gates and enriches the entry: campaign, standing, KYC. */
const gatesOf = perContext((current): EarnEntryGates =>
  earnEntryGates({
    campaignsByYield: campaignsByYieldOf(current),
    connected: current.reads.wallet.connection.status === "connected",
    kyc: kycOf(current),
    now: current.model.now,
    positions: current.queries.positions,
    revealed: current.queries.revealed
      ? AsyncResult.value(current.queries.revealed).pipe(Option.getOrNull)
      : null,
    rewards: current.queries.campaignRewards,
    yieldDto: resolved(current).view.selection.yield,
  })
);

/** The earning campaigns at the presentation clock's time. */
const earningOf = (current: Current) =>
  current.model.now === null
    ? new Map()
    : earningCampaigns(
        current.queries.campaigns ?? AsyncResult.initial(true),
        current.model.now
      );

/**
 * The yields whose earning campaigns Earn may offer: none while the selected
 * yield earns a campaign itself.
 */
const offerCandidatesOf = (current: Current) => {
  const selectedYield = resolved(current).view.selection.yield;
  const earning = earningOf(current);
  return selectedYield && !earning.has(selectedYield.id)
    ? [...earning.keys()]
    : [];
};

/** The Campaign Offer beside a selected yield without an earning one. */
const campaignOfferOf = (current: Current) => {
  const selectedYield = resolved(current).view.selection.yield;
  if (!selectedYield || offerCandidatesOf(current).length === 0) return null;
  const { queries } = current;
  const grouping = current.reads.instance.configuration.earnCategoryGrouping;
  const providers = queries.providers ?? AsyncResult.initial(true);
  const rate = liveCampaignRate(earningOf(current));
  return firstCampaignOffer({
    candidates: (queries.offerYields ?? []).map(({ result }) =>
      enrichedYieldOpportunity(result, providers, rate)
    ),
    categoryGrouping: grouping,
    catalogOf: (category) =>
      (grouping
        ? queries.categoryCatalogs?.find(
            (entry) => entry.args.category === category
          )?.result
        : queries.tokenCatalog) ?? AsyncResult.initial(true),
    selectedYield,
  });
};

/** What the wallet held toward the campaign, as Review's intake carries it. */
const intakeStanding = (
  standing: WalletCampaignStanding
): EnterReviewIntake["campaignStanding"] =>
  standing._tag === "Counted"
    ? { _tag: "Counted", held: standing.held.toString(10) }
    : standing;

/** The Earn token catalog has settled: tokens to list or none to list. */
const tokensReadyOf = (view: EarnSelectionView) =>
  !view.loading.wallet &&
  !view.loading.categories &&
  !view.loading.tokens &&
  (view.empty.tokens || view.resources.tokenOptions.items.length > 0);

const entrySimulations = perContext((current) =>
  earnEntrySimulations({
    externalProviders:
      current.reads.instance.configuration.externalProviders !== undefined,
    gates: gatesOf(current),
    view: resolved(current).view,
    wallet: earnEntryWalletOf(current.reads.wallet),
  })
);

/**
 * Estimates belong to the form. The flow validates its own submitted selection.
 */
const simulationArgs = (
  current: Current & { readonly props: { readonly review?: unknown } },
  kind: "fee" | "reserve"
) => {
  if (current.props.review !== undefined) return undefined;
  const command = entrySimulations(current)[kind];
  return command ? { command, intent: "enter" as const } : undefined;
};

/**
 * A token sheet row: the token, its funded balance and its yields. Each
 * token draws its row once, so neither typing an amount nor a search formats
 * a row again.
 */
const tokenSheetOption = identityMemo(
  (
    item: EarnTokenOption,
    configuration: WidgetInstanceShare["configuration"],
    { t, language: locale }: WidgetInstanceShare["translator"]
  ) => {
    const yieldsCount = t("select_token.yields_count", {
      count: item.availableYields.length,
    });
    return {
      id: tokenString(item.token),
      title: item.token.symbol,
      subtitle: item.token.name,
      logo: tokenLogo(configuration, item.token),
      // Only a funded balance shows, with its value once priced.
      value:
        item.funded && item.amount
          ? formatTokenAmount(item.amount, locale, "down")
          : undefined,
      subvalue:
        item.funded && item.valueUsd
          ? `${formatUsd(item.valueUsd, locale)} · ${yieldsCount}`
          : yieldsCount,
    };
  }
);

/** The token sheet's rows; the same tokens give the same list. */
const tokenSheetOptions = identityMemo(
  (
    items: ReadonlyArray<EarnTokenOption>,
    configuration: WidgetInstanceShare["configuration"],
    translator: WidgetInstanceShare["translator"]
  ) => items.map((item) => tokenSheetOption(item, configuration, translator))
);

const sheetTestIds = {
  container: "select-modal__container",
  title: "select-modal__title",
  search: "select-modal__search-input",
};

/** The token sheet over its rows; `h.lazy` keys it by `_key`. */
const tokenSheetView = (
  h: Html.H<typeof Msg.Type>,
  _key: "token-sheet",
  open: boolean,
  search: string,
  options: ReturnType<typeof tokenSheetOptions>,
  selectedId: string | undefined,
  t: WidgetInstanceShare["translator"]["t"]
) =>
  SelectSheet(h, {
    key: "token-sheet",
    title: t("select_token.title"),
    closeLabel: t("shared.close"),
    listLabel: t("select_token.title"),
    open,
    onClose: Msg.ClosedSheet(),
    search: {
      value: search,
      onChange: (value) => Msg.SearchedToken({ value }),
      label: t("shared.search"),
      placeholder: t("shared.search_tokens"),
      clearLabel: t("shared.clear_search"),
    },
    empty: { title: t("select_token.no_results") },
    options,
    selectedId,
    onSelect: (id) => Msg.SelectedToken({ id }),
    testIds: sheetTestIds,
  });

/**
 * The yield sheet's rows: each yield's rate, TVL, risk rating and campaign.
 * In the recommended order each run of yields of one type is a group;
 * another sort lists them as one run, in its order. The same yields, order
 * and campaigns give the same rows.
 */
const yieldSheetOptions = identityMemo(
  (
    filtered: ReadonlyArray<EarnYieldWithProvider>,
    sort: YieldSort,
    campaignsByYield: ReturnType<typeof loadedCampaignsByYield>,
    now: DateTime.Utc | null,
    configuration: WidgetInstanceShare["configuration"],
    { t, language: locale }: WidgetInstanceShare["translator"]
  ) => {
    const optionOf = (
      item: EarnYieldWithProvider,
      index: number,
      figures: ReturnType<typeof getYieldFigures>,
      sharedRateLabel: string | undefined
    ) => {
      const { rate, tvl } = figures;
      const risk = getYieldRiskDisplay(item);
      const campaign = yieldCampaignView(campaignsByYield, item.id, now);
      const campaignBadge = campaign
        ? getCampaignBadge(campaign.lifecycle, t)
        : null;
      const campaignNote = campaign
        ? getCampaignSelectorNote(campaign, item, t, locale)
        : null;
      // A campaign yield's note stands under its rate, as the campaign is
      // why it leads its group; other rows keep their rate type, and a
      // campaign row without a group's shared type puts its own first.
      const rateLabel = sharedRateLabel ? undefined : rate?.label;
      const via = item.provider?.name
        ? t("details.opportunity_item_subtitle_no_network", {
            provider: item.provider.name,
          })
        : capitalizeFirstLetters(item.token.network);
      return {
        id: item.id,
        testId: `select-opportunity__item_${item.id}-${index}`,
        title: item.metadata.name,
        subtitle: tvl
          ? `${via} · ${t("details.opportunity_item_tvl", { amount: tvl.usd })}`
          : via,
        value: rate?.value ?? unavailableFigure,
        ...(campaignNote
          ? {
              subvalue: rateLabel
                ? `${rateLabel} · ${campaignNote}`
                : campaignNote,
              subvalueTone: "accent" as const,
            }
          : { subvalue: rateLabel }),
        badges:
          campaignBadge || risk
            ? [
                ...(campaignBadge ? [campaignBadge] : []),
                ...(risk
                  ? [
                      {
                        label: t("details.risk.badge", {
                          rating: risk.rating,
                        }),
                        tone: getRiskRatingTone(risk),
                        // Read with the row, and shown over the badge on
                        // hover and while the keys reach the row.
                        hint: t("details.risk.rated_by", {
                          source: getYieldRiskSourceLabel(risk.source, t),
                        }),
                      },
                    ]
                  : []),
              ]
            : undefined,
        logo: tokenLogo(configuration, item.token, {
          badge: "provider",
          metadata: {
            logoURI: item.metadata.logoURI,
            name: item.metadata.name,
            provider: item.provider,
          },
        }),
      };
    };
    const runs = filtered.reduce<
      Array<{
        key: string;
        label: string;
        items: Array<{ item: EarnYieldWithProvider; index: number }>;
      }>
    >((acc, item, index) => {
      const label = getYieldTypeLabels(item, t).title;
      const run = acc.at(-1);
      if (run?.label === label) run.items.push({ item, index });
      else
        acc.push({
          key: `${label}-${index}`,
          label,
          items: [{ item, index }],
        });
      return acc;
    }, []);
    const figuresOf = (item: EarnYieldWithProvider) =>
      getYieldFigures({ yieldDto: item, locale, t });
    return sort === "recommended"
      ? {
          groups: runs.map((run) => {
            const figures = run.items.map(({ item }) => figuresOf(item));
            const rateLabels = new Set(
              figures.flatMap((figure) =>
                figure.rate ? [figure.rate.label] : []
              )
            );
            // A rate label every row shares heads the group.
            const [sharedRateLabel] =
              rateLabels.size === 1 ? [...rateLabels] : [];
            return {
              key: run.key,
              label: run.label,
              caption: sharedRateLabel,
              options: run.items.map(({ item, index }, position) =>
                optionOf(
                  item,
                  index,
                  figures[position] ?? { rate: null, tvl: null },
                  sharedRateLabel
                )
              ),
            };
          }),
        }
      : {
          options: filtered.map((item, index) =>
            optionOf(item, index, figuresOf(item), undefined)
          ),
        };
  }
);

/** The yield sheet with its sort; `h.lazy` keys it by `_key`. */
const yieldSheetView = (
  h: Html.H<typeof Msg.Type>,
  _key: "yield-sheet",
  open: boolean,
  search: string,
  sort: YieldSort,
  sortOpen: boolean,
  list: ReturnType<typeof yieldSheetOptions>,
  selectedId: YieldId,
  t: WidgetInstanceShare["translator"]["t"]
) => {
  const sortLabels = {
    recommended: t("details.yield_sort.recommended"),
    rewardRate: t("details.yield_sort.reward_rate"),
    tvl: t("details.yield_sort.tvl"),
    risk: t("details.yield_sort.risk"),
  } satisfies Record<YieldSort, string>;
  return SelectSheet(h, {
    key: "yield-sheet",
    title: t("details.opportunity_search_title"),
    closeLabel: t("shared.close"),
    listLabel: t("details.opportunity_search_title"),
    open,
    onClose: Msg.ClosedSheet(),
    search: {
      value: search,
      onChange: (value) => Msg.SearchedYield({ value }),
      label: t("shared.search"),
      placeholder: t("shared.search_yields"),
      clearLabel: t("shared.clear_search"),
      action: Select(h, {
        key: "yield-sort",
        label: t("details.yield_sort.label"),
        iconTrigger: {
          icon: "SortIcon",
          marked: sort !== "recommended",
        },
        options: yieldSorts.map((sort) => ({
          value: sort,
          label: sortLabels[sort],
        })),
        value: sort,
        open: sortOpen,
        onOpenChange: (open) => Msg.ChangedSortOpen({ open }),
        onValueChange: (sort) => Msg.ChangedSort({ sort }),
      }),
    },
    empty: { title: t("details.opportunities_no_results") },
    ...list,
    selectedId,
    onSelect: (id) => Msg.SelectedYield({ id }),
    testIds: sheetTestIds,
  });
};

/** The prices request of the balances to price; the same for the same tokens. */
const balancePricesArgs = memoize((tokenList: ReadonlyArray<Token>) =>
  tokenPricesArgs({ currency: config.currency, tokenList })
);

const settled = () => Msg.Settled();

/**
 * Offers can notify the page before the wider directory replaces the old
 * query result. Don't settle new IDs against that old snapshot: the new
 * directory accounts for every requested ID, even when it returned no items.
 */
const awaitingWiderDirectory = (
  { model, queries }: Current,
  { view, reads }: Readonly<{ view: EarnSelectionView; reads: EarnReads }>
) => {
  const previous = model.previous?.view.selection;
  const before = previous?.token;
  const after = view.selection.token;
  if (
    !before ||
    !after ||
    previous?.category !== view.selection.category ||
    before.availableYields.length >= after.availableYields.length ||
    !equalTokens(before.token, after.token)
  )
    return false;
  const directory = reads.movedTokenYields
    ? queries.movedTokenYields
    : queries.tokenYields;
  if (!directory) return false;
  const snapshot = AsyncResult.value(directory).pipe(Option.getOrNull);
  if (!snapshot) return false;
  const { items, missingYieldIds } = snapshot;
  return after.availableYields.some(
    (id, index) =>
      index >= before.availableYields.length &&
      isDisplayOnlyYield(id) &&
      !missingYieldIds.includes(id) &&
      !items.some((item) => item.id === id)
  );
};

/** A CTA blocker, said in place of the action. */
const blockerLabel = (
  blocker: YieldEntryCtaBlocker,
  symbol: string,
  t: WidgetInstanceShare["translator"]["t"]
) => {
  switch (blocker) {
    case "AboveMaximum":
      return t("details.cta_blocker.above_maximum");
    case "BelowMinimum":
      return t("details.cta_blocker.below_minimum");
    case "EnterAmount":
      return t("details.cta_blocker.enter_amount");
    case "InsufficientBalance":
      return t("details.cta_blocker.insufficient_token", { symbol });
    case "SelectProvider":
      return t("details.cta_blocker.select_provider");
    case "SelectValidator":
      return t("details.cta_blocker.select_validator");
    case "VerifyIdentity":
      return t("details.cta_blocker.verify_identity");
    case "YieldClosed":
      return t("details.cta_blocker.yield_closed");
  }
};

/**
 * The Earn page (spec §4): the Earn form over the entry state its owner
 * keeps above the routes. It reads the catalog stage by stage (category,
 * tokens, the token's yields, their validators) and resolves the selection
 * from it; the user's choices go to the owner as a new intent. Its failures
 * show in its place with a retry, never in the rich-error modal. It reports
 * its page view.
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
    /** A Yield Category the user chose to open Earn on, selected on mount. */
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
  message: EarnPageMessage,
  events: EarnPageEvents,
  reads: {
    instance: WidgetInstanceKey,
    wallet: WalletKey,
    earnEntry: EarnEntryKey,
    mountAnimation: MountAnimationKey,
  },
  queries: {
    positions: {
      query: YieldPositions,
      args: (current) => ownerArgs(current),
      onChange: settled,
    },
    balances: {
      query: TokenBalances,
      args: (current) => ownerArgs(current),
      onChange: settled,
    },
    ...categoryCatalogQueries(settled),
    tokenCatalog: {
      query: EarnTokenCatalog,
      args: (current) => resolved(current, "category").reads.tokenCatalog,
      onChange: settled,
    },
    tokenOffers: {
      query: EarnTokenOffers,
      args: (current) => resolved(current, "category").reads.tokenCatalog,
      onChange: settled,
    },
    balancePrices: {
      query: TokenPrices,
      args: (current) => {
        const tokenList = resolved(current, "tokens").reads.balancePrices;
        return tokenList ? balancePricesArgs(tokenList) : undefined;
      },
      onChange: settled,
    },
    providers: { query: YieldProviders, args: () => ({}), onChange: settled },
    campaigns: {
      query: ProjectCampaigns,
      args: () => ({}),
      onChange: settled,
    },
    // The wallet's rewards, for its standing in the selected yield's
    // campaign.
    campaignRewards: {
      query: WalletCampaignRewards,
      args: (current) => {
        const selectedYield = resolved(current).view.selection.yield;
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
    kycStatus: {
      query: YieldKycStatus,
      args: (current) => {
        const { connection } = current.reads.wallet;
        const yieldDto = resolved(current).view.selection.yield;
        return yieldDto &&
          connection.address &&
          kycRequired(yieldDto, connection.status === "connected")
          ? { address: connection.address, yieldId: yieldDto.id }
          : undefined;
      },
    },
    // What the owner revealed of a confidential entry token's balance.
    revealed: {
      query: RevealedValues,
      args: (current) => {
        const { view } = resolved(current);
        return isHiddenTokenBalance(
          view.selection.yield,
          view.selection.token?.token ?? null
        )
          ? {}
          : undefined;
      },
    },
    // The yields of the campaigns Earn may offer, in the API's order.
    offerYields: {
      queryMany: YieldOpportunity,
      args: (current) =>
        offerCandidatesOf(current).map((yieldId) => ({ yieldId })),
    },
    tokenYields: {
      query: YieldDirectory,
      args: (current) => {
        const read = resolved(current, "token").reads.tokenYields;
        return read && yieldDirectoryArgs(read);
      },
      onChange: settled,
    },
    reachableYields: {
      query: YieldDirectory,
      args: (current) => {
        const read = resolved(current, "catalog").reads.reachableYields;
        return read && yieldDirectoryArgs(read);
      },
      onChange: settled,
    },
    movedTokenYields: {
      query: YieldDirectory,
      args: (current) => {
        const read = resolved(current, "moved").reads.movedTokenYields;
        return read && yieldDirectoryArgs(read);
      },
      onChange: settled,
    },
    preferredValidators: {
      query: PreferredValidators,
      args: (current) => {
        const read = resolved(current, "yield").reads.validators;
        return read && read.fromDirectory !== "none"
          ? { yieldId: read.yieldId }
          : undefined;
      },
      onChange: settled,
    },
    directoryValidators: {
      query: Validators,
      args: (current) => {
        const read = resolved(current, "yield").reads.validators;
        return read && read.fromDirectory === "all"
          ? validatorsArgs({
              preferred: false,
              status: "active",
              yieldId: read.yieldId,
            })
          : undefined;
      },
      onChange: settled,
    },
    namedValidators: {
      queryMany: ValidatorsAtAddresses,
      args: (current) => {
        const read = resolved(current, "yield").reads.validators;
        return read
          ? validatorsAtAddressesArgs({
              addresses: read.named,
              status: "active",
              yieldId: read.yieldId,
            })
          : [];
      },
      onChange: settled,
    },
    requestedValidators: {
      query: Validators,
      args: (current) => {
        const read = resolved(current, "listed").reads.validators;
        return read?.requested
          ? validatorsArgs({
              search: read.requested,
              status: "active",
              yieldId: read.yieldId,
            })
          : undefined;
      },
      onChange: settled,
    },
    entryPrices: {
      query: TokenPrices,
      args: (current) => {
        const request = earnEntryPricesRequest(resolved(current).view);
        return request ? tokenPricesArgs(request) : undefined;
      },
    },
    feeSimulation: {
      query: ActionSimulation,
      args: (current) => {
        return simulationArgs(current, "fee");
      },
    },
    reserveSimulation: {
      query: ActionSimulation,
      args: (current) => {
        return simulationArgs(current, "reserve");
      },
    },
    // The validator sheet's search, a pause after typing stops.
    searchedValidators: {
      query: Validators,
      debounce: "300 millis",
      args: (current) => {
        const search = current.model.validatorSearch.trim();
        const read = search
          ? resolved(current, "yield").reads.validators
          : undefined;
        return read
          ? validatorsArgs({ search, status: "active", yieldId: read.yieldId })
          : undefined;
      },
    },
  },
}).make({
  init: () => ({
    previous: null,
    now: null,
    sheet: null,
    tokenSearch: "",
    yieldSearch: "",
    sort: "recommended",
    sortOpen: false,
    balanceExpanded: false,
    riskTipOpen: false,
    submittedValidationKey: null,
    tokensReady: false,
    validatorSearch: "",
    validatorsViewMore: false,
    tronOpen: false,
    kycVerificationOpen: false,
    reveal: "idle",
  }),
  update: ($, message) => {
    const current = $ as Current;
    const changeIntent = (
      change: (
        intent: ReturnType<typeof entryStateOf>["intent"]
      ) => ReturnType<typeof entryStateOf>["intent"]
    ) => {
      const { intent } = entryStateOf(current);
      const next = change(intent);
      return next === intent
        ? $.evolve({})
        : $.send(EarnEntryKey, changedEarnIntent(next));
    };
    switch (message._tag) {
      case "Settled": {
        const resolution = resolved(current);
        if (awaitingWiderDirectory(current, resolution)) return $.model;
        const { view } = resolution;
        const previous = { owner: entryStateOf(current).owner, view };
        return !$.model.tokensReady && tokensReadyOf(view)
          ? $.evolve({ previous, tokensReady: true }).emit(
              EarnPageEvents.TokensReady()
            )
          : $.evolve({ previous });
      }
      case "Ticked":
        return $.evolve({ now: message.now });
      case "ChangedAmount":
        return changeIntent((intent) => setAmount(intent, message.value));
      case "PressedMax": {
        const amount = entryOf(current).maxAmount;
        if (amount === null) return $.model;
        return changeIntent((intent) =>
          setMaxAmount(intent, amount.toString(10))
        ).run(trackEvent("Earn page max clicked"));
      }
      case "PressedMin": {
        const entry = entryOf(current);
        const amount = entry.minAmount;
        if (!entry.canFillMin || amount === null) return $.model;
        return changeIntent((intent) =>
          setAmount(intent, amount.toString(10))
        ).run(trackEvent("Earn page min clicked"));
      }
      case "ToggledBalancePrecision":
        return $.evolve({ balanceExpanded: !$.model.balanceExpanded });
      case "OpenedSheet": {
        const opened = $.evolve({ sheet: message.sheet });
        const event = sheetOpenedEvents[message.sheet];
        return event === null ? opened : opened.run(trackEvent(event));
      }
      case "ClosedSheet": {
        // The validator search stays for the next time the sheet opens, as the
        // old widget's page-wide search did; "view all" is forgotten.
        const closed = $.evolve({
          sheet: null,
          sortOpen: false,
          validatorsViewMore: false,
        });
        return $.model.sheet === "validator"
          ? closed.run(trackEvent("Select validator modal closed"))
          : closed;
      }
      case "SearchedValidator":
        return $.evolve({ validatorSearch: message.value });
      case "PressedViewAllValidators": {
        const viewed = $.evolve({ validatorsViewMore: true }).run(
          trackEvent("Select validator view more clicked")
        );
        return validatorSheetOf(current).pages === "directory"
          ? viewed.loadMore("directoryValidators")
          : viewed;
      }
      case "ReachedValidatorsEnd": {
        const { pages } = validatorSheetOf(current);
        if (pages === "searched") return $.loadMore("searchedValidators");
        return pages === "directory"
          ? $.loadMore("directoryValidators")
          : $.model;
      }
      case "SelectedValidator": {
        const { view } = resolved(current);
        const selectedYield = view.selection.yield;
        const validator = validatorSheetOf(current).items.find(
          (candidate) => candidate.key === message.id
        );
        if (!selectedYield || !validator) return $.model;
        const multiselect = isYieldActionArgRequired(
          selectedYield,
          "enter",
          "validatorAddresses"
        );
        const changed = changeIntent((intent) =>
          selectValidator({
            fallbackSelection: view.selection.validators,
            intent,
            maxSelected: getMaxSelectedValidators(selectedYield.token.network),
            multiselect,
            validator,
          })
        ).run(
          trackEvent("Validator selected", {
            validatorName: validator.name,
            validatorAddress: validator.address,
          })
        );
        // One choice closes the sheet; several stay open to add to.
        return multiselect
          ? changed
          : changed
              .evolve({ sheet: null, validatorsViewMore: false })
              .run(trackEvent("Select validator modal closed"));
      }
      case "RemovedValidator": {
        const { view } = resolved(current);
        const validator = [
          ...view.selection.validators,
          ...validatorSheetOf(current).items,
        ].find((candidate) => candidate.key === message.id);
        if (!validator) return $.model;
        return changeIntent((intent) =>
          removeValidator({
            fallbackSelection: view.selection.validators,
            intent,
            validatorKey: validator.key,
          })
        ).run(
          trackEvent("Validator removed", {
            validatorName: validator.name,
            validatorAddress: validator.address,
          })
        );
      }
      case "SelectedProvider": {
        const option = providerOptionsOf(current).items.find(
          (item) => item.value === message.id
        );
        if (!option) return $.evolve({ sheet: null });
        const value = option.value;
        return changeIntent((intent) =>
          selectProviderOption(intent, value)
        ).evolve({ sheet: null });
      }
      case "ChangedTronOpen":
        return $.evolve({ tronOpen: message.open });
      case "SelectedTron": {
        const value = message.value;
        return changeIntent((intent) =>
          selectTronResource(intent, value)
        ).evolve({ tronOpen: false });
      }
      case "SearchedToken":
        return $.evolve({ tokenSearch: message.value });
      case "SearchedYield":
        return $.evolve({ yieldSearch: message.value });
      case "SelectedToken": {
        const option = resolved(current).view.resources.tokenOptions.items.find(
          (item) => tokenString(item.token) === message.id
        );
        if (!option) return $.evolve({ sheet: null });
        const key = tokenString(option.token);
        return changeIntent((intent) => selectToken(intent, key))
          .evolve({ sheet: null })
          .run(trackEvent("Token selected", { token: option.token.symbol }));
      }
      case "SelectedYield": {
        const item = resolved(current).view.resources.yields.items.find(
          (candidate) => candidate.id === message.id
        );
        if (!item) return $.evolve({ sheet: null });
        const yieldId: YieldId = item.id;
        return changeIntent((intent) => selectYield(intent, yieldId)).evolve({
          sheet: null,
        });
      }
      case "ChangedSortOpen":
        return $.evolve({ sortOpen: message.open });
      case "ChangedSort":
        return $.evolve({ sort: message.sort, sortOpen: false });
      case "ChangedRiskTip":
        return $.evolve({ riskTipOpen: message.open });
      case "ApproachedPage":
        return $.send(PageIntentKey, message);
      case "PressedCta": {
        const { view } = resolved(current);
        const wallet = earnEntryWalletOf(current.reads.wallet);
        const entry = entryOf(current);
        const decision = resolveYieldEntrySubmission({
          connected: wallet.connected,
          externalProviders:
            current.reads.instance.configuration.externalProviders !==
            undefined,
          isLedgerAccountPlaceholder:
            wallet.connected && wallet.isLedgerLiveAccountPlaceholder,
          isWalletConnecting: wallet.connecting,
          kycBlocked: kycOf(current).blocking,
          preparationAvailable:
            entry.cta._tag === "Submit" && !entry.cta.disabled,
          validationHasErrors: entry.validation.hasErrors,
          walletScopeAvailable: wallet.connected && wallet.address !== null,
        });
        switch (decision._tag) {
          case "Invalid":
            return $.evolve({
              submittedValidationKey: earnValidationKey(view.selection),
            });
          case "StartYieldFlow": {
            const { preparation } = entry;
            const { network } = current.reads.wallet.connection;
            if (!preparation || !network) return $.model;
            const intake: EnterReviewIntake = {
              request: preparation.command,
              selectedToken: preparation.selectedToken,
              network,
              selectedProviderOption: preparation.selectedProviderOption,
              campaignStanding: intakeStanding(
                gatesOf(current).campaignStanding
              ),
            };
            return $.run(
              Router.push(
                EarnFlowRoute,
                EarnFlowRoute.EarnReview({ search: { intake } })
              ).pipe(Command.asNoop)
            );
          }
          // The CTA connects a wallet through `ConnectButton` meanwhile.
          case "AddLedgerAccount":
          case "ConnectWallet":
          case "KycBlocked":
          case "Unavailable":
            return $.model;
        }
      }
      case "PressedCampaignDetails": {
        const selectedYield = resolved(current).view.selection.yield;
        return selectedYield
          ? $.send(
              CampaignDetailsRequestKey,
              RequestedCampaignDetails.make({ yieldId: selectedYield.id })
            )
          : $.model;
      }
      case "PressedCampaignOffer": {
        const offer = campaignOfferOf(current);
        return offer
          ? changeIntent((intent) => selectCatalogYield(intent, offer.target))
          : $.model;
      }
      case "PressedKycVerify": {
        const verification = kycVerification(kycOf(current).gate);
        if (!verification) return $.model;
        return verification.embedded
          ? $.evolve({ kycVerificationOpen: true })
          : $.run(
              OpenKycVerification.make({ url: verification.url }).pipe(
                Command.asNoop
              )
            );
      }
      case "PressedRevealBalance":
      case "PressedHideBalance": {
        const { view } = resolved(current);
        const { address } = current.reads.wallet.connection;
        const selectedYield = view.selection.yield;
        const token = selectedYield
          ? getConfidentialAssetToken(selectedYield)
          : null;
        const chainId =
          message._tag === "PressedRevealBalance" && selectedYield
            ? getConfidentialChainId(selectedYield)
            : null;
        if (!address || !token) return $.model;
        if (message._tag === "PressedRevealBalance" && chainId === null) {
          return $.model;
        }
        return $.evolve({
          reveal: chainId === null ? "idle" : "revealing",
        }).run(
          ConfidentialEntryBalance.make({
            owner: address,
            token,
            chainId,
          }).pipe(Command.map((revealed) => Msg.EndedReveal({ revealed })))
        );
      }
      case "EndedReveal":
        // A hide that interrupted it ends the reveal too.
        return $.model.reveal === "revealing"
          ? $.evolve({ reveal: message.revealed ? "idle" : "failed" })
          : $.model;
      case "PressedKycCheckStatus":
      case "ClosedKycVerification": {
        const closed = $.evolve({ kycVerificationOpen: false });
        const { address } = current.reads.wallet.connection;
        const yieldDto = resolved(current).view.selection.yield;
        return address && yieldDto
          ? closed.run(
              CheckKycStatus.make({ address, yieldId: yieldDto.id }).pipe(
                Command.asNoop
              )
            )
          : closed;
      }
      case "PressedRetry":
        return $.run(RetryEarn.make().pipe(Command.asNoop));
      case "RequestedCategory": {
        const { category } = message;
        return changeIntent((intent) => selectCategory(intent, category));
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
    const { view } = resolved(current);
    const entry = entryOf(current);
    const tokenSelection = earnTokenSelection({
      search: model.tokenSearch,
      view,
    });
    const campaignsByYield = campaignsByYieldOf(current);
    const campaignOf = (yieldId: YieldId) =>
      yieldCampaignView(campaignsByYield, yieldId, model.now);
    const campaignYieldIds = campaignYieldIdsOf(campaignsByYield, model.now);
    const yieldSelection = earnYieldSelection({
      campaignYieldIds,
      categoryGrouping: configuration.earnCategoryGrouping,
      search: model.yieldSearch,
      sort: model.sort,
      view,
    });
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

    /** The amount's one message: an error once typed, else a warning. */
    const amountMessage = (): Readonly<{
      error?: string;
      warning?: string;
    }> => {
      const { symbol } = entry;
      const context =
        entry.yieldType && isDepositYieldType(entry.yieldType)
          ? { context: "deposit" }
          : {};
      const warning = entry.balanceWarning;
      const balanceMessage = (() => {
        if (!warning) return null;
        if (warning._tag === "NoBalance") {
          return t("details.amount_error.no_balance", { ...context, symbol });
        }
        return t("details.amount_error.balance_below_minimum", {
          ...context,
          amount: formatNumber(warning.minimum, locale),
          symbol,
        });
      })();
      const { errors } = entry.validation;
      if (entry.amountValue === "") {
        return balanceMessage ? { warning: balanceMessage } : {};
      }
      if (errors.stakeAmountGreaterThanAvailableAmount) {
        return { error: t("shared.insufficient_balance") };
      }
      if (errors.stakeAmountGreaterThanMax && entry.stakeMaxAmount) {
        return {
          error: t("details.amount_error.above_maximum", {
            amount: formatTokenAmount(entry.stakeMaxAmount, locale, "down"),
            symbol,
          }),
        };
      }
      if (errors.stakeAmountLessThanMin) {
        if (balanceMessage) return { error: balanceMessage };
        if (entry.stakeMinAmount) {
          return {
            error: t("details.amount_error.below_minimum", {
              amount: formatNumber(entry.stakeMinAmount, locale),
              symbol,
            }),
          };
        }
      }
      return {};
    };

    /** The entry token beside the amount: it opens the token sheet. */
    const tokenTrigger = () => {
      const token = entry.selectedToken;
      if (!token) return null;
      const { name: _, ...logo } = tokenLogo(configuration, token);
      return PickerTrigger(h, {
        label: token.symbol,
        logo,
        testId: "select-token",
        onPress: Msg.OpenedSheet({ sheet: "token" }),
      });
    };

    // Typing an amount changes none of the sheet's inputs, so it is not
    // drawn again.
    const tokenSheet = () =>
      h.lazy(
        tokenSheetView,
        "token-sheet",
        model.sheet === "token",
        model.tokenSearch,
        tokenSheetOptions(tokenSelection.filtered, configuration, translator),
        entry.selectedToken ? tokenString(entry.selectedToken) : undefined,
        t
      );

    // An empty amount is worth nothing; one without a price shows none.
    const fiatValue = () => {
      if (entry.amountValue === "") return formatUsd(0, locale);
      return entry.priceUsd ? formatUsd(entry.priceUsd, locale) : "";
    };

    const amountSection = () => {
      if (entry.appLoading || tokenSelection.isLoading) return amountSkeleton();
      const { symbol } = entry;
      const available = entry.selectedTokenAvailableAmount;
      const revealLabel = () => {
        if (model.reveal === "revealing") {
          return t("shared.confidential.revealing");
        }
        if (model.reveal === "failed") return t("shared.confidential.retry");
        return t("shared.confidential.reveal_short");
      };
      // A confidential balance shows masked until its owner reveals it.
      const hiddenBalance = entry.hiddenTokenBalance && {
        short: t("shared.confidential.masked_amount", { symbol }),
        action: {
          label: revealLabel(),
          onPress: Msg.PressedRevealBalance(),
          disabled: model.reveal === "revealing",
        },
      };
      const shownBalance = available && {
        short: `${formatTokenAmount(available.amount, locale, "down")} ${available.symbol} ${t("shared.available")}`,
        // Zerion fills in the maximum from a tap on the balance.
        ...(earnPresentation.zerion &&
        entry.canFillMax &&
        !entry.maxFillsNothing
          ? { fill: { label: t("shared.max"), onPress: Msg.PressedMax() } }
          : {
              full: {
                text: `${formatNumber(available.amount, locale)} ${available.symbol} ${t("shared.available")}`,
                expanded: model.balanceExpanded,
                onToggle: Msg.ToggledBalancePrecision(),
              },
            }),
        ...(entry.revealedTokenBalance
          ? {
              action: {
                label: t("shared.confidential.hide_short"),
                onPress: Msg.PressedHideBalance(),
              },
            }
          : {}),
      };
      const balance = hiddenBalance || shownBalance;
      return AmountPanel(h, {
        key: "amount",
        shrink: !configuration.disableResizingInputFontSize,
        // The amount's title above its card; Zerion names it inside.
        labelPlacement: earnPresentation.zerion ? "inside" : "above",
        // The yield type names the amount; while a yield resolves a
        // placeholder holds the title.
        labelPending: entry.selectedStake === null,
        label: entry.selectedStake
          ? getYieldTypeLabels(entry.selectedStake, t).title
          : t("shared.amount"),
        value: entry.amountValue,
        onChange: (value) => Msg.ChangedAmount({ value }),
        separators: amountSeparators(locale),
        token: tokenTrigger(),
        fiatValue: fiatValue(),
        balance: balance ?? undefined,
        minimum:
          entry.stakeMinAmount === null
            ? undefined
            : {
                text: `${t("shared.min")} ${formatNumber(entry.stakeMinAmount, locale)} ${symbol}`,
                // A minimum the balance can fund fills itself in.
                fill: entry.canFillMin
                  ? {
                      label: t("shared.fill_minimum"),
                      onPress: Msg.PressedMin(),
                    }
                  : undefined,
              },
        limits:
          entry.stakeMaxAmount === null
            ? undefined
            : `${t("shared.max")} ${formatTokenAmount(entry.stakeMaxAmount, locale, "down")} ${symbol}`,
        ...amountMessage(),
        invalid:
          entry.validation.submitted &&
          entry.validation.errors.stakeAmountIsZero,
        max: entry.canFillMax
          ? {
              label: t("shared.max"),
              onPress: Msg.PressedMax(),
              // Nothing to fill, such as from an empty balance.
              disabled: entry.maxFillsNothing,
            }
          : undefined,
        notes: getNetworkFeeNotes({
          fee: entry.networkFee,
          locale,
          maxGasReserve: entry.maxGasReserveNote,
          t,
        }),
        testIds: {
          root: "stake-token-section",
          input: "number-input",
          minimum: "stake-token-section-min-button",
          max: "stake-token-section-max-button",
        },
      });
    };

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

    /** The chosen yield's pill: it opens the yield sheet. */
    const yieldTrigger = (selected: EarnYieldWithProvider) => {
      const displayToken = getYieldOutputToken(selected) ?? selected.token;
      const { name: _, ...logo } = tokenLogo(configuration, displayToken, {
        badge: "provider",
        metadata: {
          logoURI: selected.metadata.logoURI,
          name: selected.metadata.name,
          provider: selected.provider,
        },
      });
      return PickerTrigger(h, {
        label: displayToken.symbol,
        logo,
        testId: "select-opportunity",
        onPress: Msg.OpenedSheet({ sheet: "yield" }),
      });
    };

    // Typing an amount changes none of the sheet's inputs, so it is not
    // drawn again.
    const yieldSheet = (selected: EarnYieldWithProvider) =>
      h.lazy(
        yieldSheetView,
        "yield-sheet",
        model.sheet === "yield",
        model.yieldSearch,
        model.sort,
        model.sortOpen,
        yieldSheetOptions(
          yieldSelection.filtered,
          model.sort,
          campaignsByYield,
          model.now,
          configuration,
          translator
        ),
        selected.id,
        t
      );

    /** What the yield gives and through whom, its rewards and their rate. */
    const rewardDetails = (selected: EarnYieldWithProvider) => {
      const showStrategy = !earnPresentation.zerion;
      const outputToken = getYieldOutputToken(selected);
      const validators = [...entry.selectedValidators.values()];
      const providers = entry.providers ?? [];
      const first = validators[0];
      const strategyProvider = first
        ? {
            key: first.key,
            logo: providers[0]?.logo ?? first.logoURI,
            name: providers[0]?.name ?? first.name ?? first.address,
            shape: "square" as const,
          }
        : {
            key: selected.provider?.id ?? selected.providerId ?? selected.id,
            logo: providers[0]?.logo ?? selected.provider?.logoURI ?? undefined,
            name:
              providers[0]?.name ??
              selected.provider?.name ??
              selected.providerId ??
              selected.metadata.name,
            shape: "round" as const,
          };
      const providerName =
        validators.length > 1
          ? t("details.selected_validators_summary_other", {
              providerName: strategyProvider.name,
            })
          : strategyProvider.name;
      const pricePerShare = selected.state?.pricePerShareState?.price;
      const outputAmount: BigNumber =
        pricePerShare && !pricePerShare.isZero()
          ? entry.stakeAmount.dividedBy(pricePerShare)
          : entry.stakeAmount;
      // Before an amount is entered, the token alone says what it gives.
      const outputFigure = (() => {
        if (!outputToken) return null;
        if (!entry.amountEntered) return outputToken.symbol;
        return formatEntryFigure({
          amount: outputAmount,
          amountEntered: entry.amountEntered,
          locale,
          unit: outputToken.symbol,
        });
      })();
      const rewardRate = getEffectiveYieldRewardRateDetails({
        selectedValidators: entry.selectedValidators,
        yieldDto: selected,
      });
      const { rewardToken } = entry;
      const campaign = campaignOf(selected.id);
      return Stack(h, { gap: 16 }).children(
        // Split, the strategy shows even without an output token, and a rule
        // parts it from the rewards.
        showStrategy &&
          (outputToken || split) &&
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 8,
            wrap: true,
          }).children(
            outputToken
              ? Text(h, { tone: "muted" }).children(
                  `${t("details.rewards.receive_output")} `,
                  TextStrong(h).children(outputFigure)
                )
              : Text(h, { tone: "muted" }).children(
                  t("details.yield_strategy")
                ),
            Stack(h, { direction: "row", align: "center", gap: 4 }).children(
              !outputToken &&
                Text(h, { tone: "muted" }).children(
                  getYieldTypeLabels(selected, t).title
                ),
              Avatar(h, {
                key: `strategy:${strategyProvider.key}`,
                src: strategyProvider.logo,
                fallback: strategyProvider.name,
                size: "xs",
                shape: strategyProvider.shape,
              }),
              Text(h, { tone: "muted" }).children(
                t("details.via", { providerName })
              )
            )
          ),
        campaign &&
          CampaignStrip(h, {
            view: campaign,
            onDetails: Msg.PressedCampaignDetails(),
            translator,
          }),
        split && showStrategy && Divider(h),
        earnPresentation.zerion &&
          rewardToken &&
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 8,
          }).children(
            Text(h, { tone: "muted" }).children(
              RichText(h, {
                text: t("details.rewards.receive"),
                parts: {
                  symbols1: () =>
                    TextStrong(h).children(
                      ...RewardTokenSymbols(h, rewardToken.rewardTokens)
                    ),
                },
              })
            ),
            Stack(h, { direction: "row", align: "center", gap: 4 }).children(
              rewardToken.logoUri &&
                Avatar(h, {
                  key: "reward-provider",
                  src: rewardToken.logoUri,
                  fallback: rewardToken.providerName,
                  size: "xs",
                }),
              isMorphoProvider(rewardToken.providerName) && MorphoMark(h),
              Text(h, { tone: "muted" }).children(rewardToken.providerName)
            )
          ),
        EstimatedRewardAmounts(h, {
          figures: formatEstimatedRewards({
            amountEntered: entry.amountEntered,
            amountUsd: entry.priceUsd,
            estimatedRewards: entry.estimatedRewards,
            locale,
            unit: entry.rewardsTokenSymbol,
          }),
          rewardsWording: earnPresentation.zerion,
          translator,
        }),
        rewardRate &&
          CampaignRateBreakdown(h, {
            rewardRate,
            yieldDto: selected,
            view: campaign,
            title: t("details.apy_composition.title"),
            testId: "reward-rate-breakdown",
            translator,
          })
      );
    };

    const yieldSection = () => {
      if (entry.appLoading || yieldSelection.isLoading)
        return earnCardSkeleton();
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
      const rewardsUsd = entry.amountEntered
        ? getEstimatedRewardsUsd({
            amountUsd: entry.priceUsd,
            estimatedRewards: entry.estimatedRewards,
          })
        : null;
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
                Stack(h, { gap: 2 }).children(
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
                  // Held until known, so typing never grows the card.
                  Box(h)
                    .attr("data-testid", "estimated-reward__usd-yearly")
                    .children(
                      Text(h, {
                        variant: "caption",
                        tone: rewardsUsd ? "success" : "muted",
                        numeric: true,
                      }).children(
                        rewardsUsd
                          ? t("details.rewards.usd_per_year", {
                              amount: formatUsd(rewardsUsd.yearly, locale),
                            })
                          : unavailableFigure
                      )
                    )
                ),
                selected && yieldTrigger(selected)
              ),
              selected && rewardDetails(selected)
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

    const cta = (): PageCta<typeof Msg.Type> | "connect" => {
      if (view.blockingFailure || entry.cta._tag === "Hidden") return null;
      if (entry.appLoading) return loadingCta;
      if (entry.cta._tag !== "Submit") return "connect";
      if (!entry.selectedStake) return loadingCta;
      return {
        disabled: entry.cta.disabled,
        loading: entry.cta.loading,
        label: entry.cta.blocker
          ? blockerLabel(entry.cta.blocker, entry.symbol, t)
          : getYieldTypeLabels(entry.selectedStake, t).cta,
        onIntent:
          entry.preparation && !entry.validation.hasErrors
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
      if (entry.appLoading) return Skeleton(h, { shape: "line" });
      const options = providerOptionsOf(current);
      if (options.items.length === 0) return null;
      const title = t("details.provider_search_title");
      const chosen =
        options.items.find((option) => option.value === options.selected) ??
        null;
      const name = chosen ? (chosen.provider?.name ?? chosen.value) : null;
      const tvl = chosen?.provider?.tvlUsd
        ? formatUsd(chosen.provider.tvlUsd, locale)
        : unavailableFigure;
      const website = chosen?.provider?.website;
      const summary =
        name === null
          ? Text(h, { weight: "semibold", truncate: true }).children(title)
          : Stack(h, {
              direction: "row",
              align: "center",
              gap: 12,
              grow: true,
            }).children(
              TokenAvatar(h, {
                key: "provider",
                name,
                src: chosen?.provider?.logoURI,
                decorative: true,
              }),
              Stack(h, { gap: 2, grow: true }).children(
                Text(h, { weight: "semibold", truncate: true }).children(name),
                tvl !== unavailableFigure &&
                  Text(h, {
                    variant: "caption",
                    tone: "muted",
                    numeric: true,
                  }).children(`TVL ${tvl}`),
                website &&
                  Text(h, { variant: "caption", tone: "muted" }).children(
                    ExternalLink(h, {
                      href: formatProviderWebsiteHref(website),
                      label: formatProviderWebsite(website),
                      newTabLabel: t("shared.opens_in_new_tab"),
                    })
                  )
              )
            );
      return Stack(h, { gap: 0 }).children(
        Card(h, { variant: "outline", padding: 12 }).children(
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 12,
          }).children(
            summary,
            options.canSelect &&
              PickerTrigger(h, {
                label: t("shared.change"),
                onPress: Msg.OpenedSheet({ sheet: "provider" }),
              })
          )
        ),
        options.canSelect && providerSheet(title)
      );
    };

    /** The provider options to choose from, once opened. */
    const providerSheet = (title: string) => {
      const options = providerOptionsOf(current);
      return SelectSheet(h, {
        key: "provider-sheet",
        title,
        closeLabel: t("shared.close"),
        listLabel: title,
        open: model.sheet === "provider",
        onClose: Msg.ClosedSheet(),
        options: options.items.map((option) => {
          const optionName = option.provider?.name ?? option.value;
          return {
            id: option.value,
            testId: `select-provider-option-${option.value}`,
            title: optionName,
            logo: { name: optionName, src: option.provider?.logoURI },
          };
        }),
        selectedId: options.selected ?? undefined,
        onSelect: (id) => Msg.SelectedProvider({ id }),
      });
    };

    /** A validator's facts on one line, such as "0% commission · 76M POL staked". */
    const validatorMeta = (
      validator: EarnValidator,
      selected: EarnYieldWithProvider
    ) => {
      const commission =
        typeof validator.commission === "number"
          ? t("details.validator_meta.commission", {
              value: formatRoundedPercent(validator.commission, locale),
            })
          : null;
      const stakedFigure = validator.tvl
        ? formatCompactNumber(validator.tvl, locale)
        : unavailableFigure;
      const staked =
        stakedFigure === unavailableFigure
          ? null
          : t("details.validator_meta.staked", {
              amount: `${stakedFigure} ${selected.token.symbol}`,
            });
      return [commission, staked].filter(Predicate.isNotNull).join(" · ");
    };

    const changeValidators = () =>
      PickerTrigger(h, {
        label: t("shared.change"),
        onPress: Msg.OpenedSheet({ sheet: "validator" }),
      });

    /** The chosen validator, filled like the cards above it. */
    const validatorCard = (
      validator: EarnValidator,
      selected: EarnYieldWithProvider
    ) => {
      const name = validator.name ?? validator.address;
      const meta = validatorMeta(validator, selected);
      const statusBadge = (() => {
        if (validator.status === "jailed") {
          return Badge(h, {
            label: t("details.validators_jailed"),
            tone: "warning",
          });
        }
        if (validator.status && validator.status !== "active") {
          return Badge(h, {
            label: t("details.validators_inactive"),
            tone: "warning",
          });
        }
        return null;
      })();
      return Card(h, { padding: 16 })
        .key(validator.key)
        .children(
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 12,
          }).children(
            Stack(h, {
              direction: "row",
              align: "center",
              gap: 12,
              grow: true,
            }).children(
              TokenAvatar(h, {
                key: `validator:${validator.key}`,
                name,
                src: validator.logoURI,
                shape: "square",
                decorative: true,
              }),
              Stack(h, { gap: 2, grow: true }).children(
                Stack(h, {
                  direction: "row",
                  align: "center",
                  gap: 8,
                }).children(
                  Text(h, { weight: "semibold", truncate: true }).children(
                    name
                  ),
                  validator.preferred &&
                    Badge(h, {
                      label: t("details.validators_preferred"),
                      tone: "accent",
                      icon: "PreferredIcon",
                      collapse: "belowSm",
                    }),
                  statusBadge
                ),
                meta &&
                  Text(h, {
                    variant: "caption",
                    tone: "muted",
                    numeric: true,
                  }).children(meta)
              )
            ),
            changeValidators()
          )
        );
    };

    /**
     * The validator selection, when the yield needs one: the chosen
     * validators with the controls to change them, and the sheet.
     */
    const validatorSection = () => {
      const selected = entry.selectedStake;
      if (!selected || !isYieldValidatorSelectionRequired(selected)) {
        return null;
      }
      const chosen = [...entry.selectedValidators.values()];
      const multiSelect = isYieldActionArgRequired(
        selected,
        "enter",
        "validatorAddresses"
      );
      const trigger = (() => {
        if (multiSelect) {
          return Stack(h, { gap: 12 }).children(
            Stack(h, {
              direction: "row",
              align: "center",
              gap: 8,
              wrap: true,
            }).children(
              Text(h, { weight: "semibold" }).children(t("details.earn_with")),
              ...chosen.map((validator) => {
                const name = validator.name ?? validator.address;
                return Card(h, { padding: 4 })
                  .key(validator.key)
                  .children(
                    Stack(h, {
                      direction: "row",
                      align: "center",
                      gap: 6,
                    }).children(
                      TokenAvatar(h, {
                        key: `chosen:${validator.key}`,
                        name,
                        src: validator.logoURI,
                        size: "xs",
                        shape: "square",
                        decorative: true,
                      }),
                      Text(h, { weight: "semibold", truncate: true }).children(
                        name
                      ),
                      validator.preferred &&
                        Badge(h, {
                          label: t("details.validators_preferred"),
                          tone: "accent",
                          icon: "PreferredIcon",
                          collapse: "belowSm",
                        }),
                      chosen.length > 1 &&
                        IconButton(h, {
                          icon: "XIcon",
                          size: "xs",
                          label: t("details.validators_remove", { name }),
                          onPress: Msg.RemovedValidator({ id: validator.key }),
                        })
                    )
                  );
              }),
              IconButton(h, {
                icon: "PlusIcon",
                variant: "secondary",
                label: t("shared.manage_validators"),
                testId: "select-validator-plus",
                onPress: Msg.OpenedSheet({ sheet: "validator" }),
              })
            ),
            Divider(h)
          );
        }
        if (chosen.length === 0) {
          return Card(h, { padding: 16 }).children(
            Stack(h, {
              direction: "row",
              align: "center",
              justify: "between",
              gap: 12,
            }).children(
              Text(h, { tone: "muted" }).children(
                t("details.validator_search_title_one")
              ),
              changeValidators()
            )
          );
        }
        return Stack(h, { gap: 8 }).children(
          ...chosen.map((validator) => validatorCard(validator, selected))
        );
      })();
      return Stack(h, { gap: 0 }).children(
        trigger,
        validatorSheet(selected, chosen, multiSelect)
      );
    };

    /** The validators to choose from, once opened. */
    const validatorSheet = (
      selected: EarnYieldWithProvider,
      chosen: ReadonlyArray<EarnValidator>,
      multiSelect: boolean
    ) => {
      const sheet = validatorSheetOf(current);
      return SelectValidator(h, {
        key: "validator-sheet",
        open: model.sheet === "validator",
        onClose: Msg.ClosedSheet(),
        loading: sheet.loading,
        selectedValidators: chosen.map((validator) => validator.key),
        onSelect: (id) => Msg.SelectedValidator({ id }),
        viewMore: model.validatorsViewMore,
        onViewMore: Msg.PressedViewAllValidators(),
        onLoadMore: Msg.ReachedValidatorsEnd(),
        hasMore: sheet.hasMore,
        loadingMore: sheet.loadingMore,
        validators: sheet.items,
        multiSelect,
        selectedStake: selected,
        search: {
          value: model.validatorSearch,
          onChange: (value) => Msg.SearchedValidator({ value }),
        },
        translator,
      });
    };

    /**
     * Split, the details' provider and validators, with what changes them:
     * the provider option, when the yield advertises some, and the chosen
     * validators, when it needs them.
     */
    const detailsProviders = () => {
      const selected = entry.selectedStake;
      if (entry.appLoading || !selected) return null;
      const options = providerOptionsOf(current);
      const title = t("details.provider_search_title");
      const chosenOption =
        options.items.find((option) => option.value === options.selected) ??
        null;
      const validators = isYieldValidatorSelectionRequired(selected)
        ? [...entry.selectedValidators.values()]
        : null;
      const multiSelect = isYieldActionArgRequired(
        selected,
        "enter",
        "validatorAddresses"
      );
      return Stack(h, { gap: 8 }).children(
        options.items.length > 0 &&
          providerCard(h, {
            item: providerOptionCardItem(chosenOption, title),
            meta: null,
            action:
              options.canSelect &&
              PickerTrigger(h, {
                label: t("shared.change"),
                onPress: Msg.OpenedSheet({ sheet: "provider" }),
              }),
            translator,
          }),
        options.canSelect && providerSheet(title),
        validators !== null &&
          validatorCards(h, {
            items: providerCardItems({
              providers: entry.providers ?? [],
              validators,
              yieldDto: selected,
            }),
            multiSelect,
            tokenSymbol: selected.token.symbol,
            onOpen: Msg.OpenedSheet({ sheet: "validator" }),
            onRemove: (validator) =>
              Msg.RemovedValidator({ id: validator.key }),
            translator,
          }),
        validators !== null && validatorSheet(selected, validators, multiSelect)
      );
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
      const offer = campaignOfferOf(current);
      const offerView = offer && campaignOf(offer.yieldDto.id);
      const selectedCampaign = entry.selectedStake
        ? campaignOf(entry.selectedStake.id)
        : null;
      const kyc = kycOf(current);
      const verification = kycVerification(kyc.gate);
      const offerBanner =
        offer &&
        offerView &&
        CampaignOfferBanner(h, {
          view: offerView,
          yieldDto: offer.yieldDto,
          onSwitch: Msg.PressedCampaignOffer(),
          translator,
        });
      const kycGate = KycGateCard(h, {
        gate: kyc.gate,
        checking: kyc.checking,
        providerName: getKycProviderName(entry.selectedStake),
        onVerify: Msg.PressedKycVerify(),
        onCheckStatus: Msg.PressedKycCheckStatus(),
        translator,
      });
      const kycModal =
        verification?.embedded &&
        KycVerificationModal(h, {
          open: model.kycVerificationOpen,
          url: verification.url,
          onClose: Msg.ClosedKycVerification(),
          translator,
        });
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
        loading:
          entry.appLoading ||
          (view.resources.tokenOptions.waiting &&
            view.resources.tokenOptions.items.length === 0) ||
          view.loading.yields,
        now: model.now,
        selectedStake: entry.selectedStake,
        selectedToken: entry.selectedToken,
        selectedValidators: [...entry.selectedValidators.values()],
        translator,
      });
      const callToAction =
        action === "connect"
          ? Stack(h, { grow: true, justify: "end" }).children(
              ConnectButton(h, { key: "connect", props: { size: "cta" } })
            )
          : PageCtaButton(h, { cta: action });
      return {
        offerBanner,
        kycGate,
        kycModal,
        tron,
        metaInfo,
        callToAction,
        selectedCampaign,
      };
    };

    const splitPage = () => {
      const { offerBanner, kycGate, kycModal, tron, metaInfo, callToAction } =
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
              selectedValidators: [...entry.selectedValidators.values()],
              loading: entry.appLoading || yieldSelection.isLoading,
            },
          },
          slots: { providers: detailsProviders() },
        }),
        primary: Stack(h, { gap: 16, grow: true }).children(
          Stack(h, { gap: 12 }).children(
            amountSection(),
            campaignNotice(),
            yieldSection(),
            kycGate,
            kycModal,
            tron
          ),
          earnPresentation.condensed && Divider(h),
          metaInfo,
          callToAction
        ),
      });
    };

    const stackedPage = () => {
      const {
        offerBanner,
        kycGate,
        kycModal,
        tron,
        metaInfo,
        callToAction,
        selectedCampaign,
      } = pageParts();
      return PageContainer(h).children(
        Stack(h, { gap: 12 }).children(
          ChainPickerSlot(h, { key: "chain-picker" }),
          offerBanner,
          amountSection(),
          campaignNotice(),
          yieldSection(),
          kycGate,
          kycModal,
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

    // Split, the Dashboard's frame opening ends its mount animation: no
    // stand-in holds the form's place.
    if (split) return view.blockingFailure ? failedPage() : splitPage();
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

/**
 * The validators the sheet lists: a search's matches, ranked, or else the
 * yield's list. `pages` names the list that loads more: the search's, the
 * directory's when the policy lists all of it, or none.
 */
const validatorSheetOf = (current: Current) => {
  const { view, reads } = resolved(current);
  const read = reads.validators;
  const { configuration } = current.reads.instance;
  const search = current.model.validatorSearch.trim();
  const rank = (validators: ReadonlyArray<EarnValidator>) => {
    if (!read) return [...validators];
    return configuration.hostProfile.earnPresentation.condensed
      ? rankedByRewardRate({
          network: read.network,
          validators,
          validatorsConfig: configuration.validatorsConfig,
        })
      : rankedEligibleValidators({
          network: read.network,
          validators,
          validatorsConfig: configuration.validatorsConfig,
          yieldId: read.yieldId,
        });
  };
  const pagesOf = (
    result: EarnQueryResults["directoryValidators"] | undefined
  ) => {
    const value = result
      ? AsyncResult.value(result).pipe(Option.getOrNull)
      : null;
    return {
      hasMore: value?.more._tag === "Available",
      loadingMore: value?.more._tag === "Loading",
      loadingFirst:
        result !== undefined &&
        (AsyncResult.isInitial(result) || result.waiting) &&
        (value?.items.length ?? 0) === 0,
      items: value?.items ?? [],
    };
  };
  if (search) {
    const searched = pagesOf(current.queries.searchedValidators);
    return {
      ...searched,
      items: rank(searched.items),
      pages: "searched" as const,
      loading: searched.loadingFirst,
    };
  }
  const directory =
    read?.fromDirectory === "all"
      ? pagesOf(current.queries.directoryValidators)
      : null;
  return {
    hasMore: directory?.hasMore ?? false,
    loadingMore: directory?.loadingMore ?? false,
    items: rank(view.resources.validators.items),
    pages: directory ? ("directory" as const) : ("none" as const),
    loading: view.loading.validators,
  };
};

/**
 * The selected yield's advertised `providerId` options, with their
 * providers' details once the provider list has them; several make a
 * choice.
 */
const providerOptionsOf = (current: Current) => {
  const { view } = resolved(current);
  const selectedYield = view.selection.yield;
  const providers = current.queries.providers
    ? AsyncResult.value(current.queries.providers).pipe(Option.getOrNull)
    : null;
  const items = (
    selectedYield ? getYieldProviderOptions(selectedYield) : []
  ).map((value) => ({
    value,
    provider: providers?.get(ProviderId.make(value)) ?? null,
  }));
  return {
    items,
    canSelect: items.length > 1,
    selected: view.form.providerOption,
  };
};

/** The entry as the page shows it, from its state and reads. */
const entryOf = perContext((current) => {
  const { view } = resolved(current);
  const { queries } = current;
  const { configuration } = current.reads.instance;
  const targets = entrySimulations(current);
  const simulation = (
    command: unknown,
    result: EarnQueryResults["feeSimulation"] | undefined
  ) => {
    if (!command || result === undefined) {
      return { pending: false, simulation: null };
    }
    const value = AsyncResult.value(result).pipe(Option.getOrNull);
    return {
      pending: value === null && !AsyncResult.isFailure(result),
      simulation: value,
    };
  };
  return earnEntry({
    externalProviders: configuration.externalProviders !== undefined,
    fee: simulation(targets.fee, queries.feeSimulation),
    gates: gatesOf(current),
    hideGasFee: configuration.hideGasFee,
    prices: queries.entryPrices
      ? AsyncResult.value(queries.entryPrices).pipe(Option.getOrNull)
      : null,
    reserve: simulation(targets.reserve, queries.reserveSimulation),
    submittedValidationKey: current.model.submittedValidationKey,
    view,
    wallet: earnEntryWalletOf(current.reads.wallet),
  });
});

/** The Earn page with its Commands. */
export const EarnPage = Component.provide(EarnPageNoDeps, [
  RetryEarn.layer,
  CheckKycStatus.layer,
  OpenKycVerification.layer,
  ConfidentialEntryBalance.layer,
] as const);
