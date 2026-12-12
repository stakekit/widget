/**
 * A position's actions, under its summary (spec §5): first a card for each
 * balance offering Pending Actions, such as rewards to claim, the one the
 * page leads with first; then, under a heading that sets them apart, the
 * amount actions, exiting and entering further, as tabs with the exit
 * selected first, the selected one's form in their panel; with one action,
 * its form alone. An action needing validators opens their selection over
 * the page, as a deep link does (the route's `selectValidator`). Each action
 * hands its Review the intake it built, in Review's search: the page only
 * navigates; the flow previews and runs it.
 */
import { DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { toLowerCase } from "effect/String";
import { Command, Component, Route, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PendingActionStateKey } from "../../../domain/action/action-command.ts";
import { getPendingActionLabelContext } from "../../../domain/action/pending-action.ts";
import { YieldPendingActionType } from "../../../domain/earn/action-models.ts";
import { isCampaignRewardsBalance } from "../../../domain/earn/campaign-rewards.ts";
import { isEncryptedBalance } from "../../../domain/earn/confidential-vault.ts";
import {
  getConfidentialAssetToken,
  getConfidentialChainId,
  isConfidentialYield,
} from "../../../domain/earn/confidential.ts";
import { getPendingActionReturn } from "../../../domain/earn/denomination.ts";
import { getKycProviderName } from "../../../domain/earn/kyc.ts";
import { TronResource } from "../../../domain/earn/tron-resource.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  getValidatorPolicyListing,
  isDepositYieldType,
  isYieldValidatorSelectionRequired,
  rankedEligibleValidators,
  type ValidatorsConfig,
} from "../../../domain/earn/yield.ts";
import { TokenAddress, YieldId } from "../../../domain/identity/identifiers.ts";
import { findNonEarningValidator } from "../../../domain/portfolio/position-callout.ts";
import {
  BalanceDataKey,
  getBalanceValidators,
} from "../../../domain/portfolio/positions.ts";
import { tokenString } from "../../../domain/token/token.ts";
import { ActionSimulation } from "../../../queries/action-simulation/action-simulation.ts";
import {
  type ApiInputReadError,
  type ApiReadError,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import { loadedCampaignsByYield } from "../../../queries/project-campaigns/project-campaigns.ts";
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
import { YieldKycStatus } from "../../../queries/yield-insights/yield-insights.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { config } from "../../../shared/config/widget-defaults.ts";
import { toPresentable } from "../../../shared/effect/async-result.ts";
import { amountSeparators } from "../../../shared/lib/amount-value.ts";
import { humanizeEnumValue } from "../../../shared/lib/formatters.ts";
import {
  formatNumber,
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import {
  ActionCard,
  AmountPanel,
  Button,
  Card,
  PickerTrigger,
  RichText,
  SelectSheet,
  Skeleton,
  Stack,
  Tabs,
  Text,
  TextStrong,
} from "../../../ui/index.ts";
import { yieldCampaignView } from "../../campaigns/index.ts";
import { campaignFooterNote } from "../../campaigns/views.ts";
import { trackEvent } from "../../tracking/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { tokenLogo, WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageIntent, PageIntentKey } from "../../widget-shell/index.ts";
import { PageCtaButton, type PageCta } from "../../widget-shell/views.ts";
import {
  blockerLabel,
  getNetworkFeeEstimate,
  getNetworkFeeNotes,
  inPolicyOrder,
  isHiddenTokenBalance,
  uniqueValidators,
} from "../../yield-entry/index.ts";
import {
  ConfidentialEntryBalance,
  confidentialEntryBalance,
  EntryBalanceReveal,
  SelectValidator,
  TronResourceSelection,
} from "../../yield-entry/views.ts";
import {
  formatNextBatchTiming,
  getNextBatchCopyOptions,
  getYieldTypeLabels,
} from "../../yield-presentation/index.ts";
import { getYieldMetaInfo, yieldKycGate } from "../../yield-summary/index.ts";
import {
  CheckKycStatus,
  KycGateCard,
  kycVerification,
  KycVerificationModal,
  MetaInfo,
  OpenKycVerification,
  YieldImpact,
} from "../../yield-summary/views.ts";
import {
  intakeCampaignStanding,
  positionCampaignStanding,
} from "../model/campaign-standing.ts";
import { resolvePositionEnterToken } from "../model/enter-token.ts";
import {
  buildExitReceiveTokensByAddress,
  equalExitReceiveTokenAddresses,
  projectExitReceiveTokenOption,
  resolveExitReceiveTokenAccessory,
  resolveExitReceiveTokenNote,
} from "../model/exit-receive-token.ts";
import { pendingActionNeedsValidatorSelection } from "../model/flow-actions.ts";
import {
  getLeadingPendingAction,
  type PositionDetailsAmountAction,
  resolvePositionDetailsAmountActions,
} from "../model/hub.ts";
import {
  pendingActionCards,
  pendingActionDecision,
  deepLinkedValidatorSelection,
  enterPendingActionAmount,
  positionPendingActions,
  type PositionPendingAction,
  toggleValidator,
  ValidatorSelection,
} from "../model/pending-actions.ts";
import { PositionForms } from "../model/position-draft.ts";
import {
  emptyPositionEnterForm,
  positionEnter,
  positionEnterPriceTokens,
  positionEnterSimulations,
  type PositionEnterInput,
} from "../model/position-enter.ts";
import { emptyPositionExitForm, positionExit } from "../model/position-exit.ts";
import { getPricedFiat } from "../model/priced-fiat.ts";
import {
  exitReviewIntake,
  manageReviewIntake,
} from "../model/review-intakes.ts";
import {
  positionDetailsQueries,
  positionDetailsSources,
  walletScope,
} from "./position-details-source.ts";
import {
  ChangedPositionDraft,
  PositionDraftKey,
} from "./position-draft-key.ts";

/** Where the actions go: the Review of the flow each one starts. */
const PositionActionRoute = Route.union({
  PositionStakeReview: yieldRoutes.PositionStakeReview,
  PositionExitReview: yieldRoutes.PositionExitReview,
  PositionManageReview: yieldRoutes.PositionManageReview,
});

export const PositionActionsMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.NullOr(Schema.DateTimeUtc) },
  SelectedAction: { action: Schema.Literals(["enter", "exit"]) },
  ApproachedPage: PageIntent,
  // Exit
  ChangedExitAmount: { value: Schema.String },
  PressedExitMax: {},
  PressedExit: {},
  OpenedReceiveTokens: {},
  ClosedReceiveTokens: {},
  SearchedReceiveTokens: { value: Schema.String },
  SelectedReceiveToken: { address: TokenAddress },
  PressedReveal: {},
  // Enter
  ChangedEnterAmount: { value: Schema.String },
  PressedEnterMax: {},
  PressedEnterMin: {},
  OpenedEnterTokens: {},
  ClosedEnterTokens: {},
  SelectedEnterToken: { id: Schema.String },
  ChangedTronOpen: { open: Schema.Boolean },
  SelectedTronResource: { value: TronResource },
  PressedEnter: {},
  PressedRevealTokenBalance: {},
  PressedHideTokenBalance: {},
  EndedTokenReveal: { revealed: Schema.Boolean },
  ToggledBalancePrecision: {},
  // Identity
  PressedKycVerify: {},
  PressedKycCheckStatus: {},
  ClosedKycVerification: {},
  // Pending actions
  ToggledPendingAmount: { offerId: Schema.String },
  ChangedPendingAmount: { key: PendingActionStateKey, value: Schema.String },
  PressedPendingAction: { offerId: Schema.String },
  ChoseValidator: { key: Schema.String },
  SubmittedValidators: {},
  ClosedValidators: {},
  SearchedValidators: { value: Schema.String },
  PressedViewAllValidators: {},
  ReachedValidatorsEnd: {},
});
export type PositionActionsMessage = typeof PositionActionsMessage.Type;
const Msg = PositionActionsMessage;
const reviewIntent = Msg.ApproachedPage({ page: "YieldFlow" });

const PositionActionsEvents = UiSchema.TaggedEnum({
  /** A confidential position's balances are to be revealed to exit. */
  PressedReveal: {},
});

const PositionActionsModel = Schema.Struct({
  now: Schema.NullOr(Schema.DateTimeUtc),
  ...PositionForms.fields,
  receiveTokensOpen: Schema.Boolean,
  receiveTokenSearch: Schema.String,
  enterTokensOpen: Schema.Boolean,
  tronOpen: Schema.Boolean,
  /** Where revealing a confidential entry token's balance stands. */
  tokenReveal: EntryBalanceReveal,
  /** The entry token's balance shows at full precision. */
  balanceExpanded: Schema.Boolean,
  kycVerificationOpen: Schema.Boolean,
  /**
   * The validator selection the user opened or changed; while `explicit` is
   * false, a deep-linked selection (`selectValidator`) shows instead.
   */
  selection: Schema.NullOr(ValidatorSelection),
  explicit: Schema.Boolean,
  validatorSearch: Schema.String,
  validatorsViewMore: Schema.Boolean,
  /**
   * A choice started a flow: its Review replaces the page next, so the
   * selection stays open and ignores further choices meanwhile.
   */
  starting: Schema.Boolean,
});
type PositionActionsModel = typeof PositionActionsModel.Type;

const PositionActionsProps = Schema.Struct({
  integrationId: YieldId,
  balanceId: BalanceDataKey,
  /** In a split pane, only the selected amount form transitions. */
  transitionTabs: Schema.Boolean,
  draft: Schema.optional(PositionForms),
  /** The page's presentation clock; null until it first ticked. */
  now: Schema.NullOr(Schema.DateTimeUtc),
  /** A deep-linked pending action whose validators are to be chosen. */
  selectValidator: Schema.NullOr(YieldPendingActionType),
  /** The page reveals the position's confidential balances. */
  revealing: Schema.Boolean,
  revealFailed: Schema.Boolean,
});

type Props = typeof PositionActionsProps.Type;

/** Whether the yield's KYC status is read for a connected wallet. */
const kycRequired = (
  integration: EarnYieldWithProvider | null,
  connected: boolean
) => connected && integration?.mechanics.requirements?.kycRequired === true;

type Base = Readonly<{
  props: Props;
  model: PositionActionsModel;
  reads: Readonly<{
    wallet: Parameters<typeof walletScope>[0];
    instance: Readonly<{
      configuration: Readonly<{
        hideGasFee: boolean;
        externalProviders?: unknown;
        validatorsConfig: ValidatorsConfig;
      }>;
    }>;
  }>;
}>;

type Results = Parameters<typeof positionDetailsSources>[0]["queries"] &
  Readonly<{
    kycStatus?: AsyncResult.AsyncResult<
      typeof YieldKycStatus.success.Type,
      ApiReadError
    >;
    exitFee?: AsyncResult.AsyncResult<
      typeof ActionSimulation.success.Type,
      ApiInputReadError
    >;
    tokenBalances?: AsyncResult.AsyncResult<
      typeof TokenBalances.success.Type,
      ApiReadError
    >;
    enterPrices?: AsyncResult.AsyncResult<
      typeof TokenPrices.success.Type,
      ApiInputReadError
    >;
    enterFee?: AsyncResult.AsyncResult<
      typeof ActionSimulation.success.Type,
      ApiInputReadError
    >;
    enterReserve?: AsyncResult.AsyncResult<
      typeof ActionSimulation.success.Type,
      ApiInputReadError
    >;
    revealed?: AsyncResult.AsyncResult<
      typeof RevealedValues.success.Type,
      never
    >;
  }>;

type Current = Base & Readonly<{ queries: Results }>;

/** The connected wallet's address and additional addresses; null without. */
const connectedWallet = ({ reads }: Base) => {
  const { connection } = reads.wallet;
  return reads.wallet.ready &&
    connection.status === "connected" &&
    connection.address
    ? {
        address: connection.address,
        additionalAddresses: connection.additionalAddresses,
        network: connection.network,
      }
    : null;
};

const valueOf = <A, E>(result: AsyncResult.AsyncResult<A, E> | undefined) =>
  result === undefined
    ? null
    : AsyncResult.value(result).pipe(Option.getOrNull);

const sourcesOf = (current: Current) =>
  positionDetailsSources({
    props: current.props,
    queries: current.queries,
    now: current.model.now,
  });

const kycOf = (current: Current) => {
  const { integration } = sourcesOf(current);
  return yieldKycGate({
    enabled: kycRequired(integration, connectedWallet(current) !== null),
    result: current.queries.kycStatus,
    yieldDto: integration,
  });
};

const exitOf = (current: Current) => {
  const { integration, balancesByType } = sourcesOf(current);
  return positionExit({
    balancesByType,
    form: current.model.exit,
    integration,
    kycBlocking: kycOf(current).blocking,
    wallet: connectedWallet(current),
  });
};

const offersOf = (current: Current): ReadonlyArray<PositionPendingAction> => {
  const { integration, balancesByType, pricesStatus } = sourcesOf(current);
  return integration === null || balancesByType === null
    ? []
    : positionPendingActions({
        amounts: current.model.pendingAmounts,
        balancesByType,
        integration,
        prices: valueOf(current.queries.prices),
        pricesStatus,
      });
};

/** The campaign the yield shows at the presentation clock's time. */
const campaignOf = (current: Current) =>
  current.model.now === null
    ? null
    : yieldCampaignView(
        loadedCampaignsByYield(current.queries.campaigns),
        current.props.integrationId,
        current.model.now
      );

/** What the wallet holds toward that campaign before entering further. */
const standingOf = (current: Current, integration: EarnYieldWithProvider) => {
  const rewards = valueOf(current.queries.campaignRewards);
  return positionCampaignStanding({
    campaign: campaignOf(current)?.campaign ?? null,
    connected: connectedWallet(current) !== null,
    rewards: rewards?.items ?? null,
    yieldBalances:
      valueOf(current.queries.positions)?.items.find(
        (position) => position.yieldId === integration.id
      )?.balances ?? [],
    yieldDto: integration,
  });
};

const enterInputOf = (current: Current): PositionEnterInput | null => {
  const { integration, balancesByType } = sourcesOf(current);
  if (integration === null) return null;
  const { connection, ready } = current.reads.wallet;
  const kyc = kycOf(current);
  return {
    integration,
    balances: [...(balancesByType?.values() ?? [])].flat(),
    form: current.model.enter,
    tokenBalances: valueOf(current.queries.tokenBalances),
    revealed: valueOf(current.queries.revealed),
    wallet: {
      ready,
      connected: connection.status === "connected",
      connecting: connection.status === "connecting",
      isLedgerLive: connection.isLedgerLive,
      isLedgerLiveAccountPlaceholder: connection.isLedgerLiveAccountPlaceholder,
      address: connection.address,
      additionalAddresses: connection.additionalAddresses,
    },
    externalProviders:
      current.reads.instance.configuration.externalProviders !== undefined,
    kyc: { blocking: kyc.blocking, loading: kyc.loading },
    campaign: campaignOf(current),
    campaignStanding: standingOf(current, integration),
  };
};

/**
 * An estimate's result as the fee lines read it: pending only while one
 * loads with none settled yet. A disabled query (no usable amount) is
 * `Initial` but not waiting, so it is not pending: no request is coming.
 */
const simulationRead = (
  result:
    | AsyncResult.AsyncResult<
        typeof ActionSimulation.success.Type,
        ApiInputReadError
      >
    | undefined
) => ({
  pending:
    result !== undefined && AsyncResult.isInitial(result) && result.waiting,
  simulation: valueOf(result),
});

const enterOf = (current: Current) => {
  const input = enterInputOf(current);
  return input === null
    ? null
    : positionEnter({
        ...input,
        fee: simulationRead(current.queries.enterFee),
        reserve: simulationRead(current.queries.enterReserve),
        hideGasFee: current.reads.instance.configuration.hideGasFee,
        prices: valueOf(current.queries.enterPrices),
      });
};

/** The selection showing: the user's, else a deep-linked one. */
const selectionOf = (current: Current): ValidatorSelection | null => {
  if (current.model.explicit) return current.model.selection;
  const type = current.props.selectValidator;
  return type === null
    ? null
    : deepLinkedValidatorSelection(offersOf(current), type);
};

/** Whether the selection's validators are read: it shows for a validator yield. */
const validatorsYieldOf = (current: Current) => {
  const { integration } = sourcesOf(current);
  return integration !== null &&
    isYieldValidatorSelectionRequired(integration) &&
    selectionOf(current) !== null
    ? integration
    : null;
};

/** How the Validator Policy shapes the selection's list; null without one. */
const validatorPolicyOf = (current: Current) => {
  const integration = validatorsYieldOf(current);
  if (integration === null) return null;
  const network = integration.token.network;
  const { validatorsConfig } = current.reads.instance.configuration;
  return {
    network,
    validatorsConfig,
    yieldId: integration.id,
    listing: getValidatorPolicyListing({ network, validatorsConfig }),
  };
};

const positionActions = Html.component({
  name: "PositionActions",
  props: PositionActionsProps,
  model: PositionActionsModel,
  message: PositionActionsMessage,
  events: PositionActionsEvents,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
  queries: {
    ...positionDetailsQueries,
    kycStatus: {
      query: YieldKycStatus,
      args: (current) => {
        const wallet = connectedWallet(current);
        const { integration } = sourcesOf(current as Current);
        return wallet !== null &&
          integration !== null &&
          kycRequired(integration, true)
          ? { address: wallet.address, yieldId: integration.id }
          : undefined;
      },
    },
    exitFee: {
      query: ActionSimulation,
      args: (current) => {
        if (current.reads.instance.configuration.hideGasFee) return undefined;
        const command = exitOf(current as Current)?.simulation ?? null;
        return command === null
          ? undefined
          : { command, intent: "exit" as const };
      },
    },
    tokenBalances: {
      query: TokenBalances,
      args: (current) => {
        const scope = walletScope(current.reads.wallet);
        const { integration } = sourcesOf(current as Current);
        return scope !== null && integration?.status.enter === true
          ? walletScopeOwnerArgs(scope)
          : undefined;
      },
    },
    // What the owner revealed of a confidential entry token's balance.
    revealed: {
      query: RevealedValues,
      args: (current) => {
        const { integration } = sourcesOf(current as Current);
        return integration !== null &&
          isHiddenTokenBalance(
            integration,
            resolvePositionEnterToken(integration, current.model.enter.token)
          )
          ? {}
          : undefined;
      },
    },
    enterPrices: {
      query: TokenPrices,
      args: (current) => {
        const { integration } = sourcesOf(current as Current);
        return integration === null || !integration.status.enter
          ? undefined
          : tokenPricesArgs({
              currency: config.currency,
              tokenList: positionEnterPriceTokens(
                integration,
                current.model.enter
              ),
            });
      },
    },
    enterFee: {
      query: ActionSimulation,
      args: (current) => {
        const input = enterInputOf(current as Current);
        const command = input && positionEnterSimulations(input).fee;
        return command ? { command, intent: "enter" as const } : undefined;
      },
    },
    enterReserve: {
      query: ActionSimulation,
      args: (current) => {
        const input = enterInputOf(current as Current);
        const command = input && positionEnterSimulations(input).reserve;
        return command ? { command, intent: "enter" as const } : undefined;
      },
    },
    validators: {
      query: Validators,
      args: (current) => {
        const policy = validatorPolicyOf(current as Current);
        return policy?.listing.fromDirectory === "all"
          ? validatorsArgs({ status: "active", yieldId: policy.yieldId })
          : undefined;
      },
    },
    // The API's preferred validators, when the policy keeps only them.
    policyPreferred: {
      query: PreferredValidators,
      args: (current) => {
        const policy = validatorPolicyOf(current as Current);
        return policy?.listing.fromDirectory === "preferred"
          ? { yieldId: policy.yieldId }
          : undefined;
      },
    },
    // The validators the policy names, looked up by address.
    namedValidators: {
      queryMany: ValidatorsAtAddresses,
      args: (current) => {
        const policy = validatorPolicyOf(current as Current);
        return policy === null
          ? []
          : validatorsAtAddressesArgs({
              addresses: policy.listing.named,
              status: "active",
              yieldId: policy.yieldId,
            });
      },
    },
    // The selection's search, a pause after typing stops.
    searchedValidators: {
      query: Validators,
      debounce: "300 millis",
      args: (current) => {
        const search = current.model.validatorSearch.trim();
        const integration = search
          ? validatorsYieldOf(current as Current)
          : null;
        return integration === null
          ? undefined
          : validatorsArgs({
              search,
              status: "active",
              yieldId: integration.id,
            });
      },
    },
  },
});

/**
 * The validators the selection lists, less those it leaves out, ranked by
 * the Validator Policy: a search's matches; the policy's named validators
 * (with the API's preferred ones if it keeps them) when it bounds the list;
 * otherwise the directory's pages with the named validators among the
 * first, each listed once.
 */
const listedValidators = (
  current: Current & Readonly<{ queries: ValidatorQueries }>
) => {
  const selection = selectionOf(current);
  const policy = validatorPolicyOf(current);
  const searched = current.model.validatorSearch.trim() !== "";
  const { queries } = current;
  const lookups = queries.namedValidators ?? [];
  const named = inPolicyOrder(
    policy?.listing.named ?? [],
    lookups.flatMap(({ result }) => valueOf(result) ?? [])
  );
  const fromDirectory = policy?.listing.fromDirectory ?? "all";
  // The directory's pages are read only while the policy keeps all of it.
  const result = searched ? queries.searchedValidators : queries.validators;
  const pages = result === undefined ? null : valueOf(result);
  const listed = (() => {
    if (searched) return pages?.items ?? [];
    switch (fromDirectory) {
      case "none":
        return named;
      case "preferred":
        return [...(valueOf(queries.policyPreferred) ?? []), ...named];
      case "all":
        return [...named, ...(pages?.items ?? [])];
    }
  })();
  const ranked = policy
    ? rankedEligibleValidators({
        network: policy.network,
        validators: uniqueValidators(listed),
        validatorsConfig: policy.validatorsConfig,
        yieldId: policy.yieldId,
      })
    : listed;
  const excluded = new Set(selection?.excluded ?? []);
  const lookupsLoading =
    !searched &&
    lookups.some(({ result }) => AsyncResult.isInitial(result)) &&
    named.length === 0;
  return {
    items: ranked.filter(
      (validator: EarnValidator) => !excluded.has(validator.key)
    ),
    hasMore: pages?.more._tag === "Available",
    loadingMore: pages?.more._tag === "Loading",
    loading:
      lookupsLoading ||
      (result !== undefined &&
        (AsyncResult.isInitial(result) || result.waiting) &&
        (pages?.items.length ?? 0) === 0),
    searched,
  };
};

type ValidatorPages = Readonly<{
  items: ReadonlyArray<EarnValidator>;
  more: Readonly<{ _tag: string }>;
}>;

type ValidatorQueries = Readonly<{
  validators?: AsyncResult.AsyncResult<ValidatorPages, ApiReadError>;
  searchedValidators?: AsyncResult.AsyncResult<ValidatorPages, ApiReadError>;
  policyPreferred?: AsyncResult.AsyncResult<
    ReadonlyArray<EarnValidator>,
    ApiReadError
  >;
  namedValidators?: ReadonlyArray<
    Readonly<{
      result: AsyncResult.AsyncResult<
        ReadonlyArray<EarnValidator>,
        ApiReadError
      >;
    }>
  >;
}>;

/** Leaves for a flow's Review with the intake it starts from. */
const pushReview = (route: typeof PositionActionRoute.Type) =>
  Router.push(PositionActionRoute, route).pipe(Command.asNoop);

const positionParams = (props: Props) => ({
  integrationId: props.integrationId,
  balanceId: props.balanceId,
});

const initialModel = (props: Props): PositionActionsModel => ({
  now: props.now,
  chosen: null,
  exit: emptyPositionExitForm,
  receiveTokensOpen: false,
  receiveTokenSearch: "",
  enter: emptyPositionEnterForm,
  enterTokensOpen: false,
  tronOpen: false,
  tokenReveal: "idle",
  balanceExpanded: false,
  kycVerificationOpen: false,
  pendingAmounts: [],
  validators: [],
  openedOffer: null,
  ...props.draft,
  selection: null,
  explicit: props.draft !== undefined,
  validatorSearch: "",
  validatorsViewMore: false,
  starting: false,
});

const positionActionsInit = ($: { readonly props: Props }) =>
  initialModel($.props);

const positionActionsOnPropsChange = (props: Props, previous: Props) =>
  props.now === previous.now ||
  (props.now !== null &&
    previous.now !== null &&
    DateTime.Equivalence(props.now, previous.now))
    ? undefined
    : Msg.Ticked({ now: props.now });

const positionActionsUpdate = positionActions.update(($, message) => {
  const current: Current & Readonly<{ queries: ValidatorQueries }> = $;
  const params = positionParams($.props);

  const changeForm = (fields: Partial<typeof PositionForms.Type>) => {
    const next = $.evolve(fields);
    const owner = walletScope($.reads.wallet);
    if (owner === null) return next;
    const { chosen, enter, exit, pendingAmounts, validators, openedOffer } =
      next.model;
    return next.send(
      PositionDraftKey,
      ChangedPositionDraft.make({
        draft: {
          ...params,
          owner: walletScopeOwnerArgs(owner),
          forms: {
            chosen,
            enter: enter.submitted ? { ...enter, submitted: false } : enter,
            exit: exit.submitted ? { ...exit, submitted: false } : exit,
            pendingAmounts,
            validators,
            openedOffer,
          },
        },
      })
    );
  };

  const rememberValidators = ({ offerId, chosen }: ValidatorSelection) =>
    changeForm({
      validators: [
        ...$.model.validators.filter((saved) => saved.offerId !== offerId),
        { offerId, chosen },
      ],
    });

  /**
   * Starts a pending action, or opens the validators it needs chosen;
   * `track` reports the press. A choice from the selection that starts
   * nothing closes it.
   */
  const runPendingAction = (
    offer: PositionPendingAction | undefined,
    selection: ValidatorSelection | null,
    track: ReturnType<typeof trackEvent>
  ) => {
    const { integration } = sourcesOf(current);
    const wallet = connectedWallet(current);
    const tracked = $.run(track);
    if (integration === null) return tracked;
    const decision = pendingActionDecision({
      amounts: $.model.pendingAmounts,
      integration,
      offer,
      validators: selection?.chosen.map(({ address }) => address) ?? null,
      wallet,
    });
    switch (decision._tag) {
      case "Unavailable":
        return selection === null
          ? tracked
          : tracked.evolve({
              selection: null,
              explicit: true,
              validatorSearch: "",
              validatorsViewMore: false,
            });
      case "Open": {
        // Always use the live offer's exclusions and selection mode.
        const opened = decision.selection;
        const saved = $.model.validators.find(
          (entry) => entry.offerId === opened.offerId
        );
        const chosen = saved?.chosen.filter(
          (item) => !opened.excluded.includes(item.key)
        );
        return tracked.evolve({
          selection: chosen?.length
            ? {
                ...opened,
                chosen: opened.multiSelect ? chosen : chosen.slice(0, 1),
              }
            : opened,
          explicit: true,
          validatorSearch: "",
          validatorsViewMore: false,
        });
      }
      case "Start": {
        if (wallet?.network == null) return tracked;
        const intake = manageReviewIntake({
          balance: decision.offer.yieldBalance,
          network: wallet.network,
          prepared: decision.prepared,
          redelegatesTo: decision.redelegatesTo,
        });
        return (selection ? rememberValidators(selection).run(track) : tracked)
          .evolve({
            starting: true,
            ...(selection ? { selection, explicit: true } : {}),
          })
          .run(
            pushReview(
              PositionActionRoute.PositionManageReview({
                params,
                search: { intake },
              })
            )
          );
      }
    }
  };

  /** Runs the selection's action with the validators chosen. */
  const submitValidators = (selection: ValidatorSelection) => {
    const offer = offersOf(current).find(
      (candidate) => candidate.id === selection.offerId
    );
    return offer === undefined
      ? $.evolve({ selection: null, explicit: true, validatorSearch: "" })
      : runPendingAction(
          offer,
          selection,
          trackEvent("Validators submitted", {
            type: offer.pendingAction.type,
            validators: selection.chosen.map(({ address }) => address),
            yieldId: $.props.integrationId,
          })
        );
  };

  /** Reads the wallet's KYC status again, after a verification. */
  const checkKyc = <S extends typeof $ | ReturnType<typeof $.evolve>>(
    step: S
  ) => {
    const wallet = connectedWallet(current);
    return wallet === null
      ? step
      : step.run(
          CheckKycStatus.make({
            address: wallet.address,
            yieldId: $.props.integrationId,
          }).pipe(Command.asNoop)
        );
  };

  switch (message._tag) {
    case "Ticked":
      return $.evolve({ now: message.now });
    case "SelectedAction":
      return changeForm({ chosen: message.action });
    case "ApproachedPage":
      return $.send(PageIntentKey, message);
    case "ChangedExitAmount":
      return changeForm({
        exit: { ...$.model.exit, amount: message.value, useMax: false },
      });
    case "PressedExitMax":
      return changeForm({ exit: { ...$.model.exit, useMax: true } }).run(
        trackEvent("Position details page max clicked", {
          yieldId: $.props.integrationId,
        })
      );
    case "PressedExit": {
      const exit = exitOf(current);
      const wallet = connectedWallet(current);
      if (
        exit === null ||
        exit.submission._tag !== "Start" ||
        wallet?.network == null
      ) {
        return $.evolve({ exit: { ...$.model.exit, submitted: true } });
      }
      const intake = exitReviewIntake({
        network: wallet.network,
        receiveToken: exit.receiveToken,
        request: exit.submission.prepared.request,
        unstakeToken: exit.submission.token,
      });
      return $.run(
        pushReview(
          PositionActionRoute.PositionExitReview({ params, search: { intake } })
        )
      );
    }
    case "OpenedReceiveTokens":
      return $.evolve({ receiveTokensOpen: true }).run(
        trackEvent("Exit receive token modal opened")
      );
    case "ClosedReceiveTokens":
      return $.evolve({ receiveTokensOpen: false, receiveTokenSearch: "" });
    case "SearchedReceiveTokens":
      return $.evolve({ receiveTokenSearch: message.value });
    case "SelectedReceiveToken":
      return changeForm({
        exit: { ...$.model.exit, receiveToken: message.address },
      }).evolve({
        receiveTokensOpen: false,
        receiveTokenSearch: "",
      });
    case "PressedReveal":
      return $.emit(PositionActionsEvents.PressedReveal());
    case "ChangedEnterAmount":
      return changeForm({
        enter: { ...$.model.enter, amount: message.value, useMax: false },
      });
    case "PressedEnterMax": {
      const max = enterOf(current)?.maxAmount ?? null;
      return max === null
        ? $.model
        : changeForm({
            enter: { ...$.model.enter, amount: max.toString(10), useMax: true },
          }).run(
            trackEvent("Position details page max clicked", {
              yieldId: $.props.integrationId,
            })
          );
    }
    case "PressedEnterMin": {
      const enter = enterOf(current);
      const min = enter?.minAmount ?? null;
      return enter === null || !enter.canFillMin || min === null
        ? $.model
        : changeForm({
            enter: {
              ...$.model.enter,
              amount: min.toString(10),
              useMax: false,
            },
          }).run(
            trackEvent("Position details page min clicked", {
              yieldId: $.props.integrationId,
            })
          );
    }
    case "OpenedEnterTokens":
      return $.evolve({ enterTokensOpen: true });
    case "ClosedEnterTokens":
      return $.evolve({ enterTokensOpen: false });
    case "SelectedEnterToken": {
      const option = enterOf(current)?.tokenOptions.find(
        (candidate) => tokenString(candidate.token) === message.id
      );
      // An amount in the previous token means nothing in the new one.
      return option === undefined
        ? $.evolve({ enterTokensOpen: false })
        : changeForm({
            enter: {
              ...$.model.enter,
              amount: null,
              useMax: false,
              token: option.token,
            },
          }).evolve({ enterTokensOpen: false });
    }
    case "ChangedTronOpen":
      return $.evolve({ tronOpen: message.open });
    case "SelectedTronResource":
      return changeForm({
        enter: { ...$.model.enter, tronResource: message.value },
      }).evolve({ tronOpen: false });
    case "PressedEnter": {
      const enter = enterOf(current);
      const network = $.reads.wallet.connection.network;
      if (
        enter === null ||
        enter.cta._tag !== "Submit" ||
        enter.cta.disabled ||
        enter.validation.hasErrors ||
        enter.preparation === null ||
        network === null
      ) {
        return $.evolve({ enter: { ...$.model.enter, submitted: true } });
      }
      return $.run(
        pushReview(
          PositionActionRoute.PositionStakeReview({
            params,
            search: {
              intake: {
                request: enter.preparation.command,
                selectedToken: enter.preparation.selectedToken,
                network,
                selectedProviderOption:
                  enter.preparation.selectedProviderOption,
                campaignStanding: intakeCampaignStanding(
                  enter.campaignStanding
                ),
              },
            },
          })
        )
      );
    }
    case "PressedRevealTokenBalance":
    case "PressedHideTokenBalance": {
      const { integration } = sourcesOf(current);
      const owner = $.reads.wallet.connection.address;
      const token = integration && getConfidentialAssetToken(integration);
      const hide = message._tag === "PressedHideTokenBalance";
      const chainId =
        hide || integration === null
          ? null
          : getConfidentialChainId(integration);
      if (!owner || !token || (!hide && chainId === null)) return $.model;
      return $.evolve({ tokenReveal: hide ? "idle" : "revealing" }).run(
        ConfidentialEntryBalance.make({ owner, token, chainId }).pipe(
          Command.map((revealed) => Msg.EndedTokenReveal({ revealed }))
        )
      );
    }
    case "EndedTokenReveal":
      // A hide that interrupted it ends the reveal too.
      return $.model.tokenReveal === "revealing"
        ? $.evolve({ tokenReveal: message.revealed ? "idle" : "failed" })
        : $.model;
    case "ToggledBalancePrecision":
      return $.evolve({ balanceExpanded: !$.model.balanceExpanded });
    case "PressedKycVerify": {
      const verification = kycVerification(kycOf(current).gate);
      if (verification === null) return $.model;
      return verification.embedded
        ? $.evolve({ kycVerificationOpen: true })
        : $.run(
            OpenKycVerification.make({ url: verification.url }).pipe(
              Command.asNoop
            )
          );
    }
    case "PressedKycCheckStatus":
      return checkKyc($);
    case "ClosedKycVerification":
      return checkKyc($.evolve({ kycVerificationOpen: false }));
    case "ToggledPendingAmount":
      return changeForm({
        openedOffer:
          $.model.openedOffer === message.offerId ? null : message.offerId,
      });
    case "ChangedPendingAmount":
      return changeForm({
        pendingAmounts: enterPendingActionAmount({
          amount: message.value,
          amounts: $.model.pendingAmounts,
          key: message.key,
          offers: offersOf(current),
        }),
      });
    case "PressedPendingAction": {
      const offer = offersOf(current).find(
        (candidate) => candidate.id === message.offerId
      );
      return offer === undefined
        ? $.model
        : runPendingAction(
            offer,
            null,
            trackEvent("Pending action clicked", {
              type: offer.pendingAction.type,
              yieldId: $.props.integrationId,
            })
          );
    }
    case "ChoseValidator": {
      const selection = selectionOf(current);
      // A start under way: Review replaces the page next.
      if (selection === null || $.model.starting) return $.model;
      const validator = listedValidators(current).items.find(
        (candidate) => candidate.key === message.key
      );
      const offer = offersOf(current).find(
        (candidate) => candidate.id === selection.offerId
      );
      if (validator === undefined || offer === undefined) return $.model;
      const next = toggleValidator({
        network: offer.yieldBalance.token.network,
        selection,
        validator,
      });
      // One validator alone is the choice: it runs the action.
      return next.multiSelect
        ? rememberValidators(next).evolve({ selection: next, explicit: true })
        : submitValidators(next);
    }
    case "SubmittedValidators": {
      const selection = selectionOf(current);
      return selection === null || $.model.starting
        ? $.model
        : submitValidators(selection);
    }
    case "ClosedValidators":
      return $.evolve({
        selection: null,
        explicit: true,
        validatorSearch: "",
        validatorsViewMore: false,
      });
    case "SearchedValidators":
      return $.evolve({ validatorSearch: message.value });
    case "PressedViewAllValidators":
      return $.evolve({ validatorsViewMore: true });
    case "ReachedValidatorsEnd":
      return $.model.validatorSearch.trim()
        ? $.loadMore("searchedValidators")
        : $.loadMore("validators");
  }
});

/** The tint of the card the page leads with. */
const leadTone = { primary: "accent", warning: "warning" } as const;

type ViewCurrent = Current &
  Readonly<{ queries: ValidatorQueries }> &
  Readonly<{
    reads: Readonly<{
      instance: Readonly<{
        translator: Translator;
        configuration: Parameters<typeof tokenLogo>[0] &
          Readonly<{
            hideGasFee: boolean;
            disableResizingInputFontSize: boolean;
          }>;
      }>;
    }>;
  }>;

type H = Html.H<PositionActionsMessage>;

/** Each offer returns to its own action, even on a card with several. */
const validatorPickerKey = (offerId: string) =>
  `pending-action-validators:${offerId}`;

/** A validator picker is not a direct link to Review. */
const pendingActionTarget = (offer: PositionPendingAction) =>
  pendingActionNeedsValidatorSelection(offer.pendingAction)
    ? { pickerKey: validatorPickerKey(offer.id) }
    : { onIntent: offer.validation === null ? reviewIntent : undefined };

/** The cards of the balances offering Pending Actions, the lead first. */
const pendingActionsView = (h: H, current: ViewCurrent) => {
  const { integration } = sourcesOf(current);
  const { translator } = current.reads.instance;
  const { t, language: locale } = translator;
  const cards = pendingActionCards(offersOf(current));
  if (integration === null || cards.length === 0) return null;
  const confidential = isConfidentialYield(integration);
  const { openedOffer } = current.model;

  return Stack(h, { gap: 8 }).children(
    ...cards.map((card) => {
      const { balance } = card;
      const labelContextOf = (offer: PositionPendingAction) =>
        getPendingActionLabelContext(offer.pendingAction.type, balance.type, {
          confidential,
        });
      const labelOf = (offer: PositionPendingAction) => {
        const context = labelContextOf(offer);
        return t(
          `position_details.pending_action_button.${toLowerCase(offer.pendingAction.type)}` as const,
          {
            ...(context === undefined ? {} : { context }),
            // Types the API adds before a translation exists read humanized.
            defaultValue: humanizeEnumValue(offer.pendingAction.type),
          }
        );
      };
      // An action taking an amount opens it in the card, and the amount's
      // own button runs it.
      const toAction = (offer: PositionPendingAction) => {
        const takesAmount = offer.amount !== null;
        const isOpen = openedOffer === offer.id;
        return {
          label: labelOf(offer),
          primary: offer === card.lead && !isOpen,
          expanded: takesAmount ? isOpen : undefined,
          ...(!takesAmount && pendingActionTarget(offer)),
          onPress: takesAmount
            ? Msg.ToggledPendingAmount({ offerId: offer.id })
            : Msg.PressedPendingAction({ offerId: offer.id }),
        };
      };
      const nonEarning = findNonEarningValidator(balance);
      const rowTitle = (offer: PositionPendingAction, index: number) => {
        const rowAmount = offer.amount ?? offer.pendingAction.amount;
        return rowAmount
          ? `${formatTokenAmount(rowAmount, locale, "down")} ${balance.token.symbol}`
          : t("position_details.action_card.row", {
              action: labelOf(offer),
              index: index + 1,
              count: card.rows.length,
            });
      };
      const balanceLabel = (() => {
        if (isCampaignRewardsBalance(balance)) {
          return t("position_details.balance_type.campaign_rewards");
        }
        if (
          card.buttons.some(
            (offer) => labelContextOf(offer) === "instant_withdrawal"
          )
        ) {
          return t(
            "position_details.action_card.balance.withdrawable_instant_withdrawal"
          );
        }
        if (
          balance.type === "active" &&
          isDepositYieldType(getExtendedYieldType(integration))
        ) {
          return t("position_details.action_card.balance.active_deposit");
        }
        return t(
          `position_details.action_card.balance.${balance.type}` as const
        );
      })();
      const amount = isEncryptedBalance(balance)
        ? t("shared.confidential.hidden")
        : formatTokenAmount(balance.amount, locale, "down");
      const collectable =
        balance.type === "claimable" || balance.type === "withdrawable";
      const cancelReturn = card.buttons
        .map((offer) =>
          getPendingActionReturn(offer.pendingAction.type, balance)
        )
        .find((value) => value !== null);
      const usd =
        balance.amountUsd && balance.amountUsd.isGreaterThan(0)
          ? formatUsd(balance.amountUsd, locale)
          : null;
      const description = (() => {
        if (card.emphasis === "warning" && nonEarning) {
          return t("position_details.action_card.not_earning", {
            context: nonEarning.status === "jailed" ? "jailed" : "inactive",
            validator: nonEarning.name ?? nonEarning.address,
          });
        }
        return cancelReturn
          ? t("position_details.cancel_returns", {
              symbol: cancelReturn.token.symbol,
            })
          : undefined;
      })();
      const opened = [...card.buttons, ...card.rows].find(
        (offer) => offer.id === openedOffer
      );
      const openedAmount = opened?.amount ?? null;
      return ActionCard(h, {
        tone: card.emphasis === null ? undefined : leadTone[card.emphasis],
        label: balanceLabel,
        title: RichText(h, {
          text: t("position_details.action_card.title", {
            ...(usd === null ? {} : { context: "usd" }),
            amount,
            symbol: balance.token.symbol,
            usd: usd ?? "",
          }),
          parts: {
            bold: (content) =>
              collectable
                ? Text(h, {
                    as: "strong",
                    weight: "semibold",
                    tone: "success",
                  }).children(...content)
                : TextStrong(h).children(...content),
            muted: (content) =>
              Text(h, { variant: "caption", tone: "muted" }).children(
                ...content
              ),
          },
        }),
        description,
        actions: card.buttons.map(toAction),
        items: card.rows.map((offer, index) => ({
          key: offer.id,
          title: rowTitle(offer, index),
          action: toAction(offer),
        })),
        testId: `pending-action-card-${balance.type}`,
        content:
          opened !== undefined && openedAmount !== null
            ? pendingAmountView(
                h,
                current,
                opened,
                openedAmount,
                opened === card.lead
              )
            : undefined,
      }).key(card.id);
    })
  );
};

/** The amount a pending action acts on, opened in its card, with its button. */
const pendingAmountView = (
  h: H,
  current: ViewCurrent,
  offer: PositionPendingAction,
  amount: NonNullable<PositionPendingAction["amount"]>,
  lead: boolean
) => {
  const { translator, configuration } = current.reads.instance;
  const { t, language: locale } = translator;
  return AmountPanel(h, {
    key: `pending-amount-${offer.id}`,
    shrink: !configuration.disableResizingInputFontSize,
    label: t("shared.amount"),
    value: amount.toFixed(),
    onChange: (value) => Msg.ChangedPendingAmount({ key: offer.key, value }),
    separators: amountSeparators(locale),
    pasteError: t("shared.amount_paste_error"),
    error:
      offer.validation === null
        ? undefined
        : blockerLabel(
            offer.validation === "Required" ? "EnterAmount" : offer.validation,
            offer.yieldBalance.token.symbol,
            t
          ),
    token: Button(h, {
      size: "sm",
      disabled: offer.validation !== null,
      variant: lead ? "primary" : "secondary",
      label: t("shared.continue"),
      ...pendingActionTarget(offer),
      onPress: Msg.PressedPendingAction({ offerId: offer.id }),
    }),
    ...getPricedFiat({
      amountUsd: offer.amountUsd,
      locale,
      status: offer.amountUsdStatus,
    }),
  });
};

/** The token an exit pays out in, chosen when the yield offers several. */
const receiveTokenView = (
  h: H,
  current: ViewCurrent,
  exit: NonNullable<ReturnType<typeof exitOf>>,
  integration: EarnYieldWithProvider
) => {
  const { translator, configuration } = current.reads.instance;
  const { t } = translator;
  const tokensByAddress = buildExitReceiveTokensByAddress(integration);
  const selection = exit.receiveTokenSelection;
  const accessory = resolveExitReceiveTokenAccessory({
    positionToken: exit.token,
    selection,
    tokensByAddress,
  });
  const { name: _, ...logo } = tokenLogo(configuration, accessory.token);
  const testId = "position-details-exit-receive-token";
  if (!selection || accessory._tag === "Static") {
    return PickerTrigger(h, {
      label: accessory.token.symbol,
      logo,
      readOnly: true,
      testId,
    });
  }
  const options = selection.options.map((option) =>
    projectExitReceiveTokenOption({
      option,
      positionToken: exit.token,
      tokensByAddress,
    })
  );
  const search = current.model.receiveTokenSearch.trim().toLowerCase();
  const filtered = search
    ? options.filter(
        (option) =>
          option.symbol.toLowerCase().includes(search) ||
          option.address.toLowerCase().includes(search) ||
          option.formattedAddress.toLowerCase().includes(search)
      )
    : options;
  const selected = options.find((option) =>
    equalExitReceiveTokenAddresses(option.address, selection.selected.address)
  );
  return Stack(h).children(
    PickerTrigger(h, {
      label: accessory.token.symbol,
      logo,
      testId,
      pickerKey: "receive-token-sheet",
      onPress: Msg.OpenedReceiveTokens(),
    }),
    SelectSheet(h, {
      key: "receive-token-sheet",
      title: t("position_details.receive_token.select_title"),
      closeLabel: t("shared.close"),
      listLabel: t("position_details.receive_token.select_title"),
      open: current.model.receiveTokensOpen,
      onClose: Msg.ClosedReceiveTokens(),
      search: {
        value: current.model.receiveTokenSearch,
        onChange: (value) => Msg.SearchedReceiveTokens({ value }),
        label: t("shared.search"),
        placeholder: t("shared.search_tokens"),
        clearLabel: t("shared.clear_search"),
      },
      options: filtered.map((option) => ({
        id: option.address,
        title: option.symbol,
        subtitle: option.formattedAddress,
        logo: tokenLogo(configuration, option.token),
      })),
      selectedId: selected?.address,
      onSelect: (id) => {
        const option = options.find((candidate) => candidate.address === id);
        return option === undefined
          ? Msg.ClosedReceiveTokens()
          : Msg.SelectedReceiveToken({ address: option.address });
      },
      testIds: {
        container: "select-modal__container",
        title: "select-modal__title",
        search: "select-modal__search-input",
      },
    })
  );
};

/** What the exit pays out in, and when it is withdrawn. */
const exitNotesView = (
  h: H,
  current: ViewCurrent,
  exit: NonNullable<ReturnType<typeof exitOf>>,
  integration: EarnYieldWithProvider
) => {
  const { t } = current.reads.instance.translator;
  const selection = exit.receiveTokenSelection;
  const receiveNote = (() => {
    if (!selection) return null;
    if (selection.confidentialExit) {
      const nextBatch =
        selection.confidentialExit === "batched"
          ? formatNextBatchTiming({
              now: current.model.now,
              side: "redemption",
              t,
              yieldDto: integration,
            })
          : null;
      return t(
        `position_details.receive_token.confidential_${selection.confidentialExit}` as const,
        {
          ...getNextBatchCopyOptions(nextBatch),
          symbol: selection.selected.symbol,
        }
      );
    }
    const note = resolveExitReceiveTokenNote({
      positionToken: exit.token,
      selected: selection.selected,
    });
    if (!note) return null;
    return note.formattedAddress
      ? t("position_details.receive_token.note_with_address", {
          symbol: note.symbol,
          address: note.formattedAddress,
        })
      : t("position_details.receive_token.note", { symbol: note.symbol });
  })();
  const { providers } = sourcesOf(current);
  const meta = getYieldMetaInfo({
    now: current.model.now,
    t,
    token: exit.token,
    validators: providers ?? [],
    yieldDto: integration,
  });
  // The mode note already states confidential timing.
  const withdrawal = selection?.confidentialExit ? null : meta.withdrawal;
  return Stack(h, { gap: 8 }).children(
    receiveNote !== null &&
      Stack(h)
        .attr("data-testid", "position-details-exit-receive-token-note")
        .children(
          Text(h, {
            variant: "caption",
            tone: "muted",
            icon: "InfoIcon",
          }).children(receiveNote)
        ),
    withdrawal &&
      Text(h, { variant: "caption", tone: "muted", icon: "InfoIcon" }).children(
        withdrawal
      )
  );
};

/** The KYC gate over a form, and its embedded verification. */
const kycView = (
  h: H,
  current: ViewCurrent,
  integration: EarnYieldWithProvider
) => {
  const { translator } = current.reads.instance;
  const kyc = kycOf(current);
  const verification = kycVerification(kyc.gate);
  return [
    KycGateCard(h, {
      gate: kyc.gate,
      checking: kyc.checking,
      providerName: getKycProviderName(integration),
      onVerify: Msg.PressedKycVerify(),
      onCheckStatus: Msg.PressedKycCheckStatus(),
      translator,
    }),
    verification?.embedded === true &&
      KycVerificationModal(h, {
        open: current.model.kycVerificationOpen,
        url: verification.url,
        onClose: Msg.ClosedKycVerification(),
        translator,
      }),
  ];
};

/** Both forms project the same active balance, never a stale estimate. */
const positionImpact = (
  h: H,
  current: ViewCurrent,
  balances: ReturnType<typeof sourcesOf>["balancesByType"],
  input: Pick<
    Parameters<typeof YieldImpact>[1],
    "action" | "amount" | "token" | "yieldDto"
  >
) => {
  const positions = current.queries.positions;
  if (!balances || positions === undefined || !AsyncResult.isSuccess(positions))
    return null;
  return YieldImpact(h, {
    ...input,
    amount: positions.waiting ? null : input.amount,
    balances: balances.get("active") ?? [],
    translator: current.reads.instance.translator,
  });
};

/** The exit's form: its amount, what it pays out in, notes and its action. */
const exitView = (
  h: H,
  current: ViewCurrent,
  integration: EarnYieldWithProvider,
  ctaVariant: "primary" | "secondary"
) => {
  const { translator, configuration } = current.reads.instance;
  const { t, language: locale } = translator;
  const { revealState, balancesByType, rate } = sourcesOf(current);
  // Withdrawing encrypts an amount, so reveal first.
  if (revealState === "hidden") {
    return Card(h, { variant: "outline", padding: 16 }).children(
      Stack(h, {
        direction: "row",
        align: "center",
        justify: "between",
        gap: 12,
      }).children(
        Stack(h, { gap: 4 }).children(
          Text(h).children(t("shared.confidential.decrypt_to_withdraw")),
          current.props.revealFailed &&
            Text(h, { tone: "danger" }).children(
              t("shared.confidential.reveal_failed")
            )
        ),
        Button(h, {
          size: "sm",
          loading: current.props.revealing,
          label: t("shared.confidential.decrypt"),
          onPress: Msg.PressedReveal(),
        })
      )
    );
  }
  const exit = exitOf(current);
  if (exit === null) return null;
  const label = t(
    `position_details.unstake_label.${getExtendedYieldType(integration)}` as const
  );
  const symbol = exit.token.symbol;
  const { name: _, ...exitLogo } = tokenLogo(configuration, exit.token);
  const exitFee = simulationRead(current.queries.exitFee);
  const fee = getNetworkFeeEstimate({
    connected: connectedWallet(current) !== null,
    hidden: configuration.hideGasFee,
    pending: exitFee.pending,
    prices: valueOf(current.queries.prices),
    simulation: exitFee.simulation,
  });
  const cta: PageCta<PositionActionsMessage> = {
    disabled: exit.disabled,
    loading: false,
    label:
      exit.disabled && exit.blocker !== null
        ? blockerLabel(exit.blocker, symbol, t)
        : label,
    onIntent: exit.submission._tag === "Start" ? reviewIntent : undefined,
    onPress: Msg.PressedExit(),
    variant: ctaVariant,
  };
  // A confidential exit is typed in its Exit Unit, Shares, so it chooses
  // its Exit Receive Token apart from the amount.
  const confidentialExit = !!exit.receiveTokenSelection?.confidentialExit;
  const limitError = (() => {
    if (!exit.limitError) return null;
    if (exit.maximum && exit.amount.isGreaterThan(exit.maximum)) {
      return t("position_details.amount_above_maximum", {
        amount: formatTokenAmount(exit.maximum, locale, "down"),
        symbol,
      });
    }
    return exit.minimum
      ? t("details.amount_error.below_minimum", {
          amount: formatTokenAmount(exit.minimum, locale, "up"),
          symbol,
        })
      : null;
  })();
  const error = exit.greaterThanAvailable
    ? t("shared.insufficient_balance")
    : limitError;
  const fiatValue = exit.amountValueToken
    ? t("position_details.underlying_amount", {
        amount: formatTokenAmount(exit.amountValueToken.amount, locale, "down"),
        symbol: exit.amountValueToken.token.symbol,
      })
    : formatUsd(exit.amountUsd, locale);
  return [
    ...kycView(h, current, integration),
    exit.canExit &&
      AmountPanel(h, {
        key: "exit-amount",
        shrink: !configuration.disableResizingInputFontSize,
        label: t("shared.amount"),
        value: exit.amountValue,
        onChange: (value) => Msg.ChangedExitAmount({ value }),
        separators: amountSeparators(locale),
        pasteError: t("shared.amount_paste_error"),
        disabled: !exit.canChangeAmount,
        invalid: exit.amountError,
        token: confidentialExit
          ? PickerTrigger(h, {
              label: symbol,
              logo: exitLogo,
              readOnly: true,
            })
          : receiveTokenView(h, current, exit, integration),
        fiatValue,
        balance: {
          short: t("position_details.available", {
            amount: formatTokenAmount(exit.balance.amount, locale, "down"),
            symbol,
          }),
        },
        minimum:
          exit.minimum === null
            ? undefined
            : {
                text: `${t("shared.min")} ${formatTokenAmount(exit.minimum, locale, "up")} ${symbol}`,
              },
        limits:
          exit.maximum === null
            ? undefined
            : `${t("shared.max")} ${formatTokenAmount(exit.maximum, locale, "down")} ${symbol}`,
        error: error ?? undefined,
        max: exit.canChangeAmount
          ? {
              label: t("shared.max"),
              onPress: Msg.PressedExitMax(),
              disabled: exit.balance.amount.isZero(),
            }
          : undefined,
        notes: getNetworkFeeNotes({ fee, locale, maxGasReserve: null, t }),
      }),
    confidentialExit &&
      Stack(h, {
        direction: "row",
        align: "center",
        justify: "between",
        gap: 12,
      })
        .attr("data-testid", "position-details-exit-receive-row")
        .children(
          Text(h, { tone: "muted" }).children(
            t("position_details.receive_token.label")
          ),
          receiveTokenView(h, current, exit, integration)
        ),
    exit.canExit &&
      positionImpact(h, current, balancesByType, {
        action: { kind: "exit", campaign: campaignOf(current) !== null, rate },
        amount: exit.disabled ? null : exit.amount,
        token: exit.token,
        yieldDto: integration,
      }),
    exitNotesView(h, current, exit, integration),
    PageCtaButton(h, { cta }),
  ];
};

/** The form entering the position further: an amount, then Review. */
const enterView = (
  h: H,
  current: ViewCurrent,
  integration: EarnYieldWithProvider,
  ctaVariant: "primary" | "secondary"
) => {
  const { translator, configuration } = current.reads.instance;
  const { t, language: locale } = translator;
  const enter = enterOf(current);
  if (enter === null) return null;
  const symbol = enter.token.symbol;
  const { errors, submitted } = enter.validation;
  const error = (() => {
    if (errors.stakeAmountGreaterThanAvailableAmount) {
      return t("shared.insufficient_balance");
    }
    if (errors.stakeAmountGreaterThanMax && enter.stakeMaxAmount !== null) {
      return t("details.amount_error.above_maximum", {
        amount: formatTokenAmount(enter.stakeMaxAmount, locale, "down"),
        symbol,
      });
    }
    if (errors.stakeAmountLessThanMin && enter.stakeMinAmount !== null) {
      return t("details.amount_error.below_minimum", {
        amount: formatNumber(enter.stakeMinAmount, locale),
        symbol,
      });
    }
    return null;
  })();
  const available = enter.availableAmount;
  const campaign = campaignOf(current);
  const { balancesByType, rate } = sourcesOf(current);
  const { name: _, ...logo } = tokenLogo(configuration, enter.token);
  const tokenTrigger = enter.tokenSelectable
    ? Stack(h).children(
        PickerTrigger(h, {
          label: symbol,
          logo,
          testId: "position-details-stake-token",
          pickerKey: "enter-token-sheet",
          onPress: Msg.OpenedEnterTokens(),
        }),
        SelectSheet(h, {
          key: "enter-token-sheet",
          title: t("select_token.title"),
          closeLabel: t("shared.close"),
          listLabel: t("select_token.title"),
          open: current.model.enterTokensOpen,
          onClose: Msg.ClosedEnterTokens(),
          options: enter.tokenOptions.map((option) => ({
            id: tokenString(option.token),
            title: option.token.symbol,
            subtitle: option.token.name,
            logo: tokenLogo(configuration, option.token),
            testId: `position-details-stake-token-${option.token.symbol}`,
            value: option.amount?.isGreaterThan(0)
              ? formatTokenAmount(option.amount, locale, "down")
              : undefined,
          })),
          selectedId: tokenString(enter.token),
          onSelect: (id) => Msg.SelectedEnterToken({ id }),
          testIds: {
            container: "select-modal__container",
            title: "select-modal__title",
          },
        })
      )
    : PickerTrigger(h, { label: symbol, logo, readOnly: true });
  const cta = ((): PageCta<PositionActionsMessage> => {
    const yieldLabel = getYieldTypeLabels(integration, t).cta;
    switch (enter.cta._tag) {
      case "Hidden":
        return null;
      case "AddLedgerAccount":
        return {
          disabled: enter.cta.disabled,
          loading: enter.cta.loading,
          label: t("init.ledger_add_account"),
          onPress: Msg.PressedEnter(),
          variant: ctaVariant,
        };
      case "ConnectWallet":
      case "Submit":
        return {
          disabled: enter.cta.disabled,
          loading: enter.cta.loading,
          label:
            enter.cta._tag === "Submit" && enter.cta.blocker
              ? blockerLabel(enter.cta.blocker, symbol, t)
              : yieldLabel,
          onIntent:
            enter.cta._tag === "Submit" &&
            enter.preparation !== null &&
            !enter.validation.hasErrors
              ? reviewIntent
              : undefined,
          onPress: Msg.PressedEnter(),
          variant: ctaVariant,
        };
    }
  })();
  return [
    AmountPanel(h, {
      key: "enter-amount",
      shrink: !configuration.disableResizingInputFontSize,
      label: t("shared.amount"),
      value: enter.amountValue,
      onChange: (value) => Msg.ChangedEnterAmount({ value }),
      separators: amountSeparators(locale),
      pasteError: t("shared.amount_paste_error"),
      invalid: (submitted && errors.stakeAmountIsZero) || error !== null,
      token: tokenTrigger,
      ...getPricedFiat({
        amountUsd: enter.priceUsd,
        locale,
        status:
          current.queries.enterPrices === undefined
            ? "Loading"
            : toPresentable(current.queries.enterPrices)._tag,
      }),
      testIds: {
        root: "position-details-enter-amount",
        minimum: "position-details-enter-min-button",
      },
      balance:
        confidentialEntryBalance<PositionActionsMessage>({
          hidden: enter.hiddenTokenBalance,
          revealed: enter.revealedTokenBalance,
          reveal: current.model.tokenReveal,
          onReveal: Msg.PressedRevealTokenBalance(),
          onHide: Msg.PressedHideTokenBalance(),
          shown:
            available === null
              ? null
              : {
                  short: `${formatTokenAmount(available, locale, "down")} ${symbol} ${t("shared.available")}`,
                  full: {
                    text: `${formatNumber(available, locale)} ${symbol} ${t("shared.available")}`,
                    expanded: current.model.balanceExpanded,
                    onToggle: Msg.ToggledBalancePrecision(),
                  },
                },
          symbol,
          translator,
        }) ?? undefined,
      minimum:
        enter.stakeMinAmount === null
          ? undefined
          : {
              text: `${t("shared.min")} ${formatNumber(enter.stakeMinAmount, locale)} ${symbol}`,
              fill: enter.canFillMin
                ? {
                    label: t("shared.fill_minimum"),
                    onPress: Msg.PressedEnterMin(),
                  }
                : undefined,
            },
      limits:
        enter.stakeMaxAmount === null
          ? undefined
          : `${t("shared.max")} ${formatTokenAmount(enter.stakeMaxAmount, locale, "down")} ${symbol}`,
      error: error ?? undefined,
      max: enter.canFillMax
        ? {
            label: t("shared.max"),
            onPress: Msg.PressedEnterMax(),
            disabled: enter.maxFillsNothing,
          }
        : undefined,
      notes: getNetworkFeeNotes({
        fee: enter.networkFee,
        locale,
        maxGasReserve: enter.maxGasReserveNote,
        t,
      }),
    }),
    positionImpact(h, current, balancesByType, {
      action: {
        kind: "enter",
        campaign: campaign !== null,
        rate,
        addedYearly: enter.addedYearly,
      },
      amount: enter.validation.hasErrors ? null : enter.amount,
      token: enter.token,
      yieldDto: integration,
    }),
    MetaInfo(h, {
      notes:
        campaign === null ? [] : [campaignFooterNote(campaign, translator)],
      loading:
        current.queries.tokenBalances !== undefined &&
        valueOf(current.queries.tokenBalances) === null,
      now: current.model.now,
      selectedStake: integration,
      selectedToken: enter.token,
      selectedValidators: isYieldValidatorSelectionRequired(integration)
        ? [...(balancesByType?.values() ?? [])]
            .flat()
            .flatMap(getBalanceValidators)
        : [],
      textSize: "small",
      translator,
    }),
    ...kycView(h, current, integration),
    TronResourceSelection(h, {
      selectedYield: integration,
      value: enter.tronResource,
      invalid: submitted && errors.tronResource,
      open: current.model.tronOpen,
      onOpenChange: (open) => Msg.ChangedTronOpen({ open }),
      onSelect: (value) => Msg.SelectedTronResource({ value }),
      translator,
    }),
    PageCtaButton(h, { cta }),
  ];
};

/** The validators to choose for the open pending action. */
const validatorSelectionView = (
  h: H,
  current: ViewCurrent,
  integration: EarnYieldWithProvider
) => {
  const selection = selectionOf(current);
  if (selection === null) return null;
  const { t } = current.reads.instance.translator;
  const listed = listedValidators(current);
  return SelectValidator(h, {
    key: validatorPickerKey(selection.offerId),
    open: true,
    onClose: Msg.ClosedValidators(),
    loading: listed.loading,
    selectedValidators: selection.chosen.map(({ key }) => key),
    onSelect: (key) => Msg.ChoseValidator({ key }),
    viewMore: current.model.validatorsViewMore,
    onViewMore: Msg.PressedViewAllValidators(),
    onLoadMore: Msg.ReachedValidatorsEnd(),
    hasMore: listed.hasMore,
    loadingMore: listed.loadingMore,
    validators: listed.items,
    selectedStake: integration,
    multiSelect: selection.multiSelect,
    confirm: selection.multiSelect
      ? {
          label:
            selection.chosen.length === 0
              ? t("details.cta_blocker.select_validator")
              : t("position_details.select_validators.submit"),
          onIntent: reviewIntent,
          onPress: Msg.SubmittedValidators(),
          disabled: current.model.starting || selection.chosen.length === 0,
        }
      : undefined,
    search: {
      value: current.model.validatorSearch,
      onChange: (value) => Msg.SearchedValidators({ value }),
    },
    translator: current.reads.instance.translator,
  });
};

/**
 * The actions' view: the pending actions' cards, then the amount actions,
 * as tabs when there are two, and the validator selection over them.
 */
const positionActionsView = (h: H, current: ViewCurrent) => {
  const { model } = current;
  const { integration, page, balancesByType } = sourcesOf(current);
  const { t } = current.reads.instance.translator;
  if (page._tag === "Loading") {
    return Stack(h, { gap: 16, grow: true })
      .attr("data-testid", "position-details-skeleton")
      .attr("aria-busy", "true")
      .children(
        Skeleton(h, { shape: "rect", height: "md" }),
        Skeleton(h, { shape: "rect", height: "panel" }),
        Skeleton(h, { shape: "line", variant: "caption", width: "half" }),
        Stack(h, { grow: true, justify: "end" }).children(
          Skeleton(h, { shape: "rect", height: "cta" })
        )
      );
  }
  if (integration === null || balancesByType === null) {
    return Stack(h).attr("hidden", "");
  }
  const offers = offersOf(current);
  const exit = exitOf(current);
  const actions = resolvePositionDetailsAmountActions({
    canEnter: integration.status.enter,
    canExit:
      integration.status.exit &&
      (exit !== null || sourcesOf(current).revealState === "hidden"),
  });
  if (actions.length === 0 && offers.length === 0) {
    return Text(h, { tone: "muted" }).children(
      t("position_details.no_actions")
    );
  }
  const action =
    model.chosen !== null && actions.includes(model.chosen)
      ? model.chosen
      : actions[0];
  const ctaVariant =
    getLeadingPendingAction(offers) === null ? "primary" : "secondary";
  const labels: Record<PositionDetailsAmountAction, string> = {
    enter: getYieldTypeLabels(integration, t).cta,
    exit: t(
      `position_details.unstake_label.${getExtendedYieldType(integration)}` as const
    ),
  };
  const form = Stack(h, { gap: 12, grow: true }).children(
    action === "exit" && exitView(h, current, integration, ctaVariant),
    action === "enter" && enterView(h, current, integration, ctaVariant)
  );
  const amountActions =
    actions.length > 1 && action !== undefined
      ? Tabs(h, {
          key: "position-actions",
          tabs: actions.map((value) => ({ value, label: labels[value] })),
          value: action,
          onChange: (value) => Msg.SelectedAction({ action: value }),
          label: t("position_details.actions_label"),
          transitionContent: current.props.transitionTabs,
          content: form,
        })
      : form;
  return Stack(h, { gap: 16, grow: true }).children(
    pendingActionsView(h, current),
    offers.length > 0 && actions.length > 0
      ? Stack(h, { gap: 8, grow: true }).children(
          Text(h, { variant: "label", tone: "muted" }).children(
            t("position_details.manage_position")
          ),
          amountActions
        )
      : amountActions,
    validatorSelectionView(h, current, integration)
  );
};

/**
 * A position's actions, with the KYC Commands they run. The page passes its
 * clock and its confidential balances' reveal.
 */
export const PositionActions = Component.provide(
  positionActions.make({
    init: positionActionsInit,
    onPropsChange: positionActionsOnPropsChange,
    update: positionActionsUpdate,
    view: (h, model) =>
      positionActionsView(h, {
        props: h.props,
        reads: h.reads,
        queries: h.queries,
        model,
      }),
  }),
  [
    CheckKycStatus.layer,
    OpenKycVerification.layer,
    ConfidentialEntryBalance.layer,
  ] as const
);
