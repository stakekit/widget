import type BigNumber from "bignumber.js";
import { DateTime, Effect, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { getRateComposition } from "#legacy/domain/earn/reward-rate.ts";
import { getEffectiveYieldRewardRateDetails } from "#legacy/domain/earn/reward-rate.ts";
import { TronResource } from "#legacy/domain/earn/tron-resource.ts";
import {
  type EarnValidator,
  getMaxSelectedValidators,
} from "#legacy/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "#legacy/domain/earn/yield-schema.ts";
import { type YieldSort, yieldSorts } from "#legacy/domain/earn/yield-sort.ts";
import {
  getYieldOutputToken,
  getYieldProviderOptions,
  getYieldRiskDisplay,
  isDepositYieldType,
  isYieldActionArgRequired,
  isYieldValidatorSelectionRequired,
  rankedByRewardRate,
  rankedEligibleValidators,
} from "#legacy/domain/earn/yield.ts";
import {
  ProviderId,
  type YieldId,
} from "#legacy/domain/identity/identifiers.ts";
import { tokenString } from "#legacy/domain/token/token.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";
import { config } from "#legacy/shared/config/widget-defaults.ts";
import { amountSeparators } from "#legacy/shared/lib/amount-value.ts";
import { capitalizeFirstLetters } from "#legacy/shared/lib/formatters.ts";
import {
  formatCompactNumber,
  formatNumber,
  formatRoundedPercent,
  formatTokenAmount,
  formatUsd,
  getRoundedPercentParts,
  unavailableFigure,
} from "#legacy/shared/lib/number-format.ts";

import { ActionSimulation } from "../../../../queries/action-simulation/action-simulation.ts";
import { walletScopeOwnerArgs } from "../../../../queries/conventions.ts";
import { EarnTokenCatalog } from "../../../../queries/earn-token-catalog/earn-token-catalog.ts";
import { ProjectCampaigns } from "../../../../queries/project-campaigns/project-campaigns.ts";
import { TokenBalances } from "../../../../queries/token-balances/token-balances.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../../queries/token-prices/token-prices.ts";
import {
  PreferredValidators,
  Validators,
  ValidatorsAtAddresses,
  validatorsArgs,
  validatorsAtAddressesArgs,
} from "../../../../queries/validator-directory/validator-directory.ts";
import {
  YieldDirectory,
  yieldDirectoryArgs,
} from "../../../../queries/yield-directory/yield-directory.ts";
import { YieldPositions } from "../../../../queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../../queries/yield-provider/yield-provider.ts";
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
  PickerTrigger,
  RichText,
  Select,
  SelectSheet,
  Skeleton,
  Stack,
  StandIn,
  Text,
  TextStrong,
  TokenAvatar,
} from "../../../../ui/index.ts";
import { MountAnimationKey } from "../../../mount-animation/index.ts";
import { trackEvent, trackPage } from "../../../tracking/views.ts";
import type { WalletShare } from "../../../wallet/index.ts";
import {
  ChainPickerSlot,
  ConnectButton,
  WalletKey,
} from "../../../wallet/views.ts";
import {
  tokenLogo,
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../../widget-instance/index.ts";
import {
  PageContainer,
  PageCtaButton,
  type PageCta,
} from "../../../widget-shell/views.ts";
import {
  getNetworkFeeNotes,
  resolveYieldEntrySubmission,
  type YieldEntryCtaBlocker,
} from "../../../yield-entry/index.ts";
import {
  SelectValidator,
  TronResourceSelection,
} from "../../../yield-entry/views.ts";
import {
  getEstimatedRewardsUsd,
  getRiskRatingTone,
  getYieldFigures,
  getYieldRiskSourceLabel,
  formatProviderWebsite,
  formatProviderWebsiteHref,
  getYieldTypeLabels,
} from "../../../yield-presentation/index.ts";
import {
  EstimatedRewardAmounts,
  isMorphoProvider,
  MetaInfo,
  RewardRateBreakdown,
  RewardTokenSymbols,
  YieldRiskRatingSummary,
} from "../../../yield-summary/views.ts";
import {
  earnEntry,
  earnEntryPricesRequest,
  earnEntrySimulations,
  earnTokenSelection,
  earnValidationKey,
  earnYieldSelection,
} from "../../model/earn-page.ts";
import type { EarnEntryState } from "../../model/earn-selection/entry-state.ts";
import type { EarnStage } from "../../model/earn-selection/resolution.ts";
import {
  removeValidator,
  selectProviderOption,
  selectToken,
  selectTronResource,
  selectValidator,
  selectYield,
  setAmount,
  setMaxAmount,
} from "../../model/earn-selection/transitions.ts";
import type { EarnSelectionView } from "../../model/earn-selection/types.ts";
import {
  formatEntryFigure,
  formatEstimatedRewards,
} from "../../model/entry-figure.ts";
import { getYieldPercent } from "../../model/yield-percent.ts";
import { changedEarnIntent, EarnEntryKey } from "../earn-entry-key.ts";
import {
  earnEntryStateOf,
  earnEntryWalletOf,
  type EarnQueryResults,
  resolveEarnFromQueries,
  type SettledSelection,
} from "../earn-reads.ts";

/** A held settled selection, compared by reference. */
const SettledSelectionSchema = Schema.declare(
  (value: unknown): value is SettledSelection =>
    typeof value === "object" &&
    value !== null &&
    "view" in value &&
    "owner" in value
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
});
type EarnPageModel = typeof EarnPageModel.Type;

const EarnPageMessage = UiSchema.TaggedEnum({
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
});
const Msg = EarnPageMessage;

/** What the page tells its Layout. */
const EarnPageEvents = UiSchema.TaggedEnum({
  /** The Earn token catalog settled: the other tabs may warm. */
  TokensReady: {},
});

/**
 * Loads what the Earn page reads again after it failed to load: the yields
 * catalog (yields, the tokens that earn in them and their validators) and
 * the wallet's balances and positions. What still shows keeps its value
 * while it reloads.
 */
class RetryEarn extends Command.Service<RetryEarn>()(
  "@stakekit/widget-next/features/earn/RetryEarn"
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const reactivity = yield* Reactivity.Reactivity;
      return () =>
        reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
    })
  );
}

type Current = Readonly<{
  model: EarnPageModel;
  queries: Partial<EarnQueryResults>;
  reads: Readonly<{
    instance: WidgetInstanceShare;
    wallet: WalletShare;
    earnEntry: EarnEntryState | null;
  }>;
}>;

/**
 * Earn's selection from the page's state and the reads it has, through
 * `through` (see `EarnStage`).
 */
const resolved = (
  { model, queries, reads }: Current,
  through: EarnStage = "all"
) =>
  resolveEarnFromQueries({
    through,
    configuration: reads.instance.configuration,
    initParams: reads.instance.initParams,
    wallet: reads.wallet,
    state: reads.earnEntry,
    previous: model.previous,
    now: model.now,
    queries,
  });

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

/** The Earn token catalog has settled: tokens to list or none to list. */
const tokensReadyOf = (view: EarnSelectionView) =>
  !view.loading.wallet &&
  !view.loading.categories &&
  !view.loading.tokens &&
  (view.empty.tokens || view.resources.tokenOptions.items.length > 0);

const entrySimulations = (current: Current) =>
  earnEntrySimulations({
    externalProviders:
      current.reads.instance.configuration.externalProviders !== undefined,
    view: resolved(current).view,
    wallet: earnEntryWalletOf(current.reads.wallet),
  });

const settled = () => Msg.Settled();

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
 * The Compact Layout's Earn page (spec §4): the Earn form over the entry
 * state its owner keeps above the routes. It reads the catalog stage by
 * stage (category, tokens, the token's yields, their validators) and resolves
 * the selection from it; the user's choices go to the owner as a new intent.
 * Its failures show in its place with a retry, never in the rich-error
 * modal. Stands in a skeleton while the mount animation runs, and reports
 * its page view.
 */
const CompactEarnPageNoDeps = Html.component({
  name: "CompactEarnPage",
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
    categoryCatalogs: {
      queryMany: EarnTokenCatalog,
      args: ({ reads }) => {
        const { configuration } = reads.instance;
        const network = reads.wallet.connection.network;
        return configuration.earnCategoryGrouping
          ? configuration.yieldCategoryOrder.map((category) => ({
              network,
              category,
            }))
          : [];
      },
      onChange: settled,
    },
    tokenCatalog: {
      query: EarnTokenCatalog,
      args: (current) => resolved(current, "category").reads.tokenCatalog,
      onChange: settled,
    },
    balancePrices: {
      query: TokenPrices,
      args: (current) => {
        const tokenList = resolved(current, "tokens").reads.balancePrices;
        return tokenList
          ? tokenPricesArgs({ currency: config.currency, tokenList })
          : undefined;
      },
      onChange: settled,
    },
    providers: { query: YieldProviders, args: () => ({}), onChange: settled },
    campaigns: {
      query: ProjectCampaigns,
      args: () => ({}),
      onChange: settled,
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
        const command = entrySimulations(current).fee;
        return command ? { command, intent: "enter" as const } : undefined;
      },
    },
    reserveSimulation: {
      query: ActionSimulation,
      args: (current) => {
        const command = entrySimulations(current).reserve;
        return command ? { command, intent: "enter" as const } : undefined;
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
        const { view } = resolved(current);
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
        ).run(trackEvent("earnPageMaxClicked"));
      }
      case "PressedMin": {
        const entry = entryOf(current);
        const amount = entry.minAmount;
        if (!entry.canFillMin || amount === null) return $.model;
        return changeIntent((intent) =>
          setAmount(intent, amount.toString(10))
        ).run(trackEvent("earnPageMinClicked"));
      }
      case "ToggledBalancePrecision":
        return $.evolve({ balanceExpanded: !$.model.balanceExpanded });
      case "OpenedSheet": {
        const opened = $.evolve({ sheet: message.sheet });
        const event = sheetOpenedEvents[message.sheet];
        return event === null ? opened : opened.run(trackEvent(event));
      }
      case "ClosedSheet": {
        const closed = $.evolve({
          sheet: null,
          sortOpen: false,
          validatorSearch: "",
          validatorsViewMore: false,
        });
        return $.model.sheet === "validator"
          ? closed.run(trackEvent("selectValidatorModalClosed"))
          : closed;
      }
      case "SearchedValidator":
        return $.evolve({ validatorSearch: message.value });
      case "PressedViewAllValidators": {
        const viewed = $.evolve({ validatorsViewMore: true }).run(
          trackEvent("selectValidatorViewMoreClicked")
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
          trackEvent("validatorSelected", {
            validatorName: validator.name,
            validatorAddress: validator.address,
          })
        );
        // One choice closes the sheet; several stay open to add to.
        return multiselect
          ? changed
          : changed
              .evolve({
                sheet: null,
                validatorSearch: "",
                validatorsViewMore: false,
              })
              .run(trackEvent("selectValidatorModalClosed"));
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
          trackEvent("validatorRemoved", {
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
          .run(trackEvent("tokenSelected", { token: option.token.symbol }));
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
          kycBlocked: false,
          preparationAvailable:
            entry.cta._tag === "Submit" && !entry.cta.disabled,
          validationHasErrors: entry.validation.hasErrors,
          walletScopeAvailable: wallet.connected && wallet.address !== null,
        });
        // Starting the Yield Transaction Flow from a valid entry arrives
        // with the yield entry's intake (18) and Review (19).
        return decision._tag === "Invalid"
          ? $.evolve({
              submittedValidationKey: earnValidationKey(view.selection),
            })
          : $.model;
      }
      case "PressedRetry":
        return $.run(RetryEarn.make().pipe(Command.asNoop));
    }
  },
  subscriptions: () => [
    trackPage("earn"),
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
    const { view } = resolved(current);
    const entry = entryOf(current);
    const tokenSelection = earnTokenSelection({
      prices: h.queries.balancePrices
        ? AsyncResult.value(h.queries.balancePrices).pipe(Option.getOrNull)
        : null,
      search: model.tokenSearch,
      view,
    });
    const yieldSelection = earnYieldSelection({
      categoryGrouping: configuration.earnCategoryGrouping,
      search: model.yieldSearch,
      sort: model.sort,
      view,
    });
    const sheetTestIds = {
      container: "select-modal__container",
      title: "select-modal__title",
      search: "select-modal__search-input",
    };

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

    const tokenSheet = () =>
      SelectSheet(h, {
        key: "token-sheet",
        title: t("select_token.title"),
        closeLabel: t("shared.close"),
        listLabel: t("select_token.title"),
        open: model.sheet === "token",
        onClose: Msg.ClosedSheet(),
        search: {
          value: model.tokenSearch,
          onChange: (value) => Msg.SearchedToken({ value }),
          label: t("shared.search"),
          placeholder: t("shared.search_tokens"),
          clearLabel: t("shared.clear_search"),
        },
        empty: { title: t("select_token.no_results") },
        options: tokenSelection.filtered.map((item) => {
          const yieldsCount = t("select_token.yields_count", {
            count: item.availableYields.length,
          });
          return {
            id: tokenString(item.token),
            title: item.token.symbol,
            subtitle: item.token.name,
            logo: tokenLogo(configuration, item.token),
            value: item.fundedAmount
              ? formatTokenAmount(item.fundedAmount, locale, "down")
              : undefined,
            subvalue: item.fundedUsd
              ? `${formatUsd(item.fundedUsd, locale)} · ${yieldsCount}`
              : yieldsCount,
          };
        }),
        selectedId: entry.selectedToken
          ? tokenString(entry.selectedToken)
          : undefined,
        onSelect: (id) => Msg.SelectedToken({ id }),
        testIds: sheetTestIds,
      });

    // An empty amount is worth nothing; one without a price shows none.
    const fiatValue = () => {
      if (entry.amountValue === "") return formatUsd(0, locale);
      return entry.priceUsd ? formatUsd(entry.priceUsd, locale) : "";
    };

    const amountSection = () => {
      if (entry.appLoading || tokenSelection.isLoading) return amountSkeleton();
      const { symbol } = entry;
      const available = entry.selectedTokenAvailableAmount;
      const balance = available && {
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
      };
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

    /**
     * The yields to choose from; each row shows its rate, TVL and risk
     * rating. In the recommended order each run of yields of one type is a
     * group; another sort lists them as one run, in its order.
     */
    const yieldSheet = (selected: EarnYieldWithProvider) => {
      const sortLabels = {
        recommended: t("details.yield_sort.recommended"),
        rewardRate: t("details.yield_sort.reward_rate"),
        tvl: t("details.yield_sort.tvl"),
        risk: t("details.yield_sort.risk"),
      } satisfies Record<YieldSort, string>;
      const optionOf = (
        item: EarnYieldWithProvider,
        index: number,
        figures: ReturnType<typeof getYieldFigures>,
        sharedRateLabel: string | undefined
      ) => {
        const { rate, tvl } = figures;
        const risk = getYieldRiskDisplay(item);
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
          // Under a group that heads its rows with their shared rate label,
          // the row leaves its own out.
          subvalue: sharedRateLabel ? undefined : rate?.label,
          badges: risk
            ? [
                {
                  label: t("details.risk.badge", { rating: risk.rating }),
                  tone: getRiskRatingTone(risk),
                  // Read with the row: an option holds no tooltip trigger.
                  hint: t("details.risk.rated_by", {
                    source: getYieldRiskSourceLabel(risk.source, t),
                  }),
                },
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
      const runs = yieldSelection.filtered.reduce<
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
      const list =
        model.sort === "recommended"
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
              options: yieldSelection.filtered.map((item, index) =>
                optionOf(item, index, figuresOf(item), undefined)
              ),
            };
      return SelectSheet(h, {
        key: "yield-sheet",
        title: t("details.opportunity_search_title"),
        closeLabel: t("shared.close"),
        listLabel: t("details.opportunity_search_title"),
        open: model.sheet === "yield",
        onClose: Msg.ClosedSheet(),
        search: {
          value: model.yieldSearch,
          onChange: (value) => Msg.SearchedYield({ value }),
          label: t("shared.search"),
          placeholder: t("shared.search_yields"),
          clearLabel: t("shared.clear_search"),
          action: Select(h, {
            key: "yield-sort",
            label: t("details.yield_sort.label"),
            iconTrigger: {
              icon: "SortIcon",
              marked: model.sort !== "recommended",
            },
            options: yieldSorts.map((sort) => ({
              value: sort,
              label: sortLabels[sort],
            })),
            value: model.sort,
            open: model.sortOpen,
            onOpenChange: (open) => Msg.ChangedSortOpen({ open }),
            onValueChange: (sort) => Msg.ChangedSort({ sort }),
          }),
        },
        empty: { title: t("details.opportunities_no_results") },
        ...list,
        selectedId: selected.id,
        onSelect: (id) => Msg.SelectedYield({ id }),
        testIds: sheetTestIds,
      });
    };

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
      return Stack(h, { gap: 16 }).children(
        showStrategy &&
          outputToken &&
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 8,
            wrap: true,
          }).children(
            Text(h, { tone: "muted" }).children(
              `${t("details.rewards.receive_output")} `,
              TextStrong(h).children(outputFigure)
            ),
            Stack(h, { direction: "row", align: "center", gap: 4 }).children(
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
          RewardRateBreakdown(h, {
            // The yield's campaign row arrives with the campaigns (18).
            composition: getRateComposition(rewardRate, null),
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
          !inside && title,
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
        options.canSelect &&
          SelectSheet(h, {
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
          })
      );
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
      return [commission, staked]
        .filter((part): part is string => part !== null)
        .join(" · ");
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
      const sheet = validatorSheetOf(current);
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
        SelectValidator(h, {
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
        })
      );
    };

    const page = () => {
      if (view.blockingFailure) {
        return PageContainer(h).children(
          ErrorState(h, {
            fill: true,
            title: t("details.load_failed_title"),
            body: t("shared.load_failed_description"),
            action: { label: t("shared.retry"), onPress: Msg.PressedRetry() },
            testId: "earn-load-failed",
          })
        );
      }
      const action = cta();
      return PageContainer(h).children(
        Stack(h, { gap: 12 }).children(
          ChainPickerSlot(h, { key: "chain-picker" }),
          amountSection(),
          yieldSection(),
          providerSection(),
          validatorSection(),
          TronResourceSelection(h, {
            selectedYield: entry.selectedStake,
            value: entry.tronResource,
            invalid:
              entry.validation.submitted &&
              entry.validation.errors.tronResource,
            open: model.tronOpen,
            onOpenChange: (open) => Msg.ChangedTronOpen({ open }),
            onSelect: (value) => Msg.SelectedTron({ value }),
            translator,
          })
        ),
        MetaInfo(h, {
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
        }),
        action === "connect"
          ? Stack(h, { grow: true, justify: "end" }).children(
              ConnectButton(h, { key: "connect", props: { size: "cta" } })
            )
          : PageCtaButton(h, { cta: action }),
        tokenSheet()
      );
    };

    return StandIn(h, {
      show: !h.reads.mountAnimation.finished,
      standIn: PageContainer(h).children(
        Stack(h, { gap: 12 }).children(amountSkeleton(), earnCardSkeleton()),
        PageCtaButton(h, { cta: loadingCta })
      ),
      content: page(),
      testIds: {
        standIn: "earn-mount-skeleton",
        content: "earn-live-presentation",
      },
    });
  },
});

/** What opening each sheet reports; the provider sheet reports nothing. */
const sheetOpenedEvents = {
  token: "selectTokenModalOpened",
  yield: "selectYieldModalOpened",
  validator: "selectValidatorModalOpened",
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
const entryOf = (current: Current) => {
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
    hideGasFee: configuration.hideGasFee,
    prices: queries.entryPrices
      ? AsyncResult.value(queries.entryPrices).pipe(Option.getOrNull)
      : null,
    reserve: simulation(targets.reserve, queries.reserveSimulation),
    submittedValidationKey: current.model.submittedValidationKey,
    view,
    wallet: earnEntryWalletOf(current.reads.wallet),
  });
};

/** The Compact Earn page with its retry. */
export const CompactEarnPage = Component.provide(
  CompactEarnPageNoDeps,
  RetryEarn.layer
);
