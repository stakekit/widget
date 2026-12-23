/**
 * A Yield flow's Review (spec §5): keyed by its route, it reads the yield
 * and what the intake names again, previews the action once the KYC gate
 * lets the user act on it (leaving Review interrupts the preview), and shows
 * the action, its facts, fees, gas warning and KYC. Confirm hands the
 * previewed action to the flow, which owns the Handoff; one that expired is
 * prepared again first, and goes on only if it shows what the user saw.
 */
import { DateTime, Effect, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Query, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { isPreviewExpired } from "../../../domain/activity/action-capabilities.ts";
import {
  ActionCommand,
  ManageActionCommand,
  YieldAction,
} from "../../../domain/earn/action-models.ts";
import type { ConfidentialPreparation } from "../../../domain/earn/confidential-vault.ts";
import type { EarnProvider } from "../../../domain/earn/provider.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  ExtendedYieldType,
  getExtendedYieldType,
  getTokensPricesRequest,
  yieldCategories,
} from "../../../domain/earn/yield.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import { ProviderId } from "../../../domain/identity/identifiers.ts";
import { equalTokens, type Token } from "../../../domain/token/token.ts";
import { WalletScopeKeySchema } from "../../../domain/wallet/wallet-scope.ts";
import { resolveActionValidators } from "../../../domain/yield-flow/action-validators.ts";
import {
  earnTokenCatalog,
  EarnTokenCatalog,
  EarnTokenOffers,
} from "../../../queries/earn-token-catalog/earn-token-catalog.ts";
import {
  GasTokenBalances,
  walletScopeGasTokenBalancesArgs,
} from "../../../queries/gas-token-balances/gas-token-balances.ts";
import {
  ProjectCampaigns,
  liveCampaignRate,
  earningCampaigns,
  loadedCampaignsByYield,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../queries/token-prices/token-prices.ts";
import {
  ValidatorsAtAddresses,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import {
  YieldDirectory,
  yieldDirectoryArgs,
} from "../../../queries/yield-directory/yield-directory.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import {
  isActionRefused,
  YieldOperations,
} from "../../../services/api/operations.ts";
import { actionRefusedRichError } from "../../../services/api/resource-sources.ts";
import { prepareConfidentialCommand } from "../../../services/zama/confidential-preparation.ts";
import { ZamaService } from "../../../services/zama/zama-service.ts";
import {
  Button,
  InfoTip,
  Notice,
  ReviewSummary,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { yieldCampaignView } from "../../campaigns/index.ts";
import { KycGate } from "../../kyc/views.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import { TransactionTerms } from "../../transaction-flow/views.ts";
import {
  tokenLogo,
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { PageContainer, PageCtaButton } from "../../widget-shell/views.ts";
import { MetaInfoNotes } from "../../yield-summary/views.ts";
import type { ExecutionSubject } from "../model/execution-view.ts";
import {
  confidentialPreparationOf,
  conversionGasOf,
  executablePreview,
  intakeValidators,
  optionProvider,
  pendingReviewStatus,
  pendingReviewView,
  type PreviewFailure,
  previewRequestOf,
  type ReviewChecks,
  reviewChecks,
  type ReviewConversion,
  reviewGasAmount,
  reviewReadiness,
  type ReviewStatus,
  ReviewStatusKey,
  reviewTokenOf,
  reviewView,
  YieldFlowIntake,
} from "../model/review.ts";
import {
  PlanReviewConversion,
  ReviewConversionPlan,
} from "./confidential-handoff.ts";
import {
  ConfidentialPreparationSchema,
  ExecutionSubjectSchema,
} from "./execution-schemas.ts";

const Action = Schema.toType(YieldAction);

const PreviewFailureSchema = Schema.Literals([
  "Request",
  "Refused",
  "InvalidRequest",
  "InvalidAction",
]);

const ReviewConversionSchema = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Loading", {}),
  Schema.TaggedStruct("Planned", ReviewConversionPlan.fields),
]);

/**
 * A confidential deposit's conversion as Review shows it; null when the
 * intake converts nothing, as outside a confidential vault.
 */
const reviewConversion = (
  preparation: ConfidentialPreparation | null,
  conversion: typeof ReviewConversionSchema.Type
): ReviewConversion | null => {
  if (preparation === null) return null;
  return conversion._tag === "Planned"
    ? {
        ...conversion,
        gas: conversion.gas === null ? null : exactDecimal(conversion.gas),
      }
    : conversion;
};

/**
 * A balance from a previous read isn't the answer while its refresh is
 * pending. One that is `overdue` counts as failed until it answers.
 */
const gasCheck = (
  result: Query.Result<typeof GasTokenBalances> | undefined,
  overdue: boolean
) => ({
  gasBalances:
    result === undefined || result.waiting
      ? null
      : Option.getOrNull(AsyncResult.value(result)),
  gasUnavailable:
    result !== undefined &&
    (result.waiting
      ? overdue
      : AsyncResult.isFailure(result) && Option.isNone(result.previousSuccess)),
});

const PreviewFailed = Schema.TaggedStruct("Failed", {
  failure: PreviewFailureSchema,
  /** The Rich Error Identity of a refusal the API has its own error for. */
  refusal: Schema.optionalKey(Schema.String),
});

const ReviewPreviewSchema = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Loading", {}),
  Schema.TaggedStruct("Loaded", {
    action: Action,
    previewedAt: Schema.DateTimeUtc,
  }),
  PreviewFailed,
]);

/** How a preview ended: the executable action, or why there is none. */
const PreviewOutcome = Schema.Union([
  Schema.TaggedStruct("Previewed", {
    action: Action,
    /** When it was asked for, which its payloads are no older than. */
    previewedAt: Schema.DateTimeUtc,
  }),
  PreviewFailed,
]);

/**
 * Previews the action Review shows: a fresh preview of the intake's command,
 * or, for a confidential vault, the command with its amount encrypted or
 * decrypted first. The API's failure is presented as a rich error by the
 * operation itself; a preview the wallet cannot execute is not offered.
 */
export class PreviewYieldAction extends Command.Service<PreviewYieldAction>()(
  "@stakekit/widget/features/yield-transaction-flow/PreviewYieldAction",
  {
    args: {
      request: Schema.Union([
        Schema.Struct({
          intent: Schema.Literals(["enter", "exit"]),
          command: ActionCommand,
        }),
        Schema.Struct({
          intent: Schema.Literal("manage"),
          command: ManageActionCommand,
        }),
      ]),
      confidential: Schema.NullOr(ConfidentialPreparationSchema),
    },
    success: PreviewOutcome,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const operations = yield* YieldOperations;
      const zama = yield* ZamaService;
      const failed = (failure: PreviewFailure) =>
        PreviewFailed.make({ failure });
      return ({ request, confidential }) =>
        (confidential === null
          ? Effect.succeed(request)
          : prepareConfidentialCommand(zama, confidential)
        ).pipe(
          Effect.flatMap((prepared) =>
            Effect.gen(function* () {
              const previewedAt = yield* DateTime.now;
              const action = yield* operations.previewAction(prepared);
              const result = executablePreview(action);
              return result._tag === "Success"
                ? PreviewOutcome.members[0].make({
                    action: result.success,
                    previewedAt,
                  })
                : failed(result.failure);
            })
          ),
          Effect.catch((error) =>
            Effect.sync(() => {
              if (error._tag === "InputValidationError") {
                return failed("InvalidRequest");
              }
              if (
                error._tag === "ConfidentialPreparationError" ||
                !isActionRefused(error)
              ) {
                return failed("Request");
              }
              const identity = error.richError?.message;
              return identity === undefined ||
                identity === actionRefusedRichError.message
                ? failed("Refused")
                : PreviewFailed.make({ failure: "Refused", refusal: identity });
            })
          )
        );
    })
  );
}

/** Whether the preview the user confirms has expired by now. */
export class CheckPreviewExpiry extends Command.Service<CheckPreviewExpiry>()(
  "@stakekit/widget/features/yield-transaction-flow/CheckPreviewExpiry",
  {
    args: { action: Action, previewedAt: Schema.DateTimeUtc },
    success: Schema.Boolean,
  }
) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ action, previewedAt }) =>
      Effect.map(DateTime.now, (now) =>
        isPreviewExpired(action, previewedAt, now)
      )
    )
  );
}

/** Retry only the read that failed, without re-creating an action. */
class RetryReviewRead extends Command.Service<RetryReviewRead>()(
  "@stakekit/widget/features/yield-transaction-flow/RetryReviewRead",
  {
    args: {
      read: Schema.Union([YieldOpportunity.args, GasTokenBalances.args]),
    },
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const cache = yield* Effect.context<Query.Cache>();
      return ({ read }) =>
        ("yieldId" in read
          ? YieldOpportunity.invalidate(read)
          : GasTokenBalances.invalidate(read)
        ).pipe(Effect.provide(cache));
    })
  );
}

/** Only the label and attribution survive the lookup, never the yield's mechanics or rates. */
const EntryDescription = Schema.Struct({
  name: Schema.String,
  type: ExtendedYieldType,
  providerId: ProviderId,
});

/**
 * Earn reads a token's directory, not the individual opportunity. Peek at
 * the same cached entries, without fetching, subscribing or enlarging the
 * route. On a cold link there may be nothing to display yet.
 */
const entryDescription = ({
  selectedToken,
  network,
  request,
}: Extract<YieldFlowIntake, { _tag: "Enter" }>["intake"]) =>
  Effect.gen(function* () {
    for (const category of [null, ...yieldCategories] as const) {
      const scope = { network, category };
      const catalog = yield* EarnTokenCatalog.peek(scope);
      if (AsyncResult.isInitial(catalog)) continue;
      const offers = yield* EarnTokenOffers.peek(scope);
      const options = Option.getOrNull(
        AsyncResult.value(earnTokenCatalog(catalog, offers, false))
      );
      const selected = options?.find(({ token }) =>
        equalTokens(token, selectedToken)
      );
      if (!selected?.availableYields.includes(request.yieldId)) continue;
      const { token } = selected;
      const directory = yield* YieldDirectory.peek(
        yieldDirectoryArgs({
          network: token.network,
          token: token.address || token.symbol,
          yieldIds: selected.availableYields,
        })
      );
      const found = Option.getOrNull(AsyncResult.value(directory))?.items.find(
        ({ id }) => id === request.yieldId
      );
      if (found)
        return {
          name: found.metadata.name,
          type: getExtendedYieldType(found),
          providerId: found.providerId,
        };
    }
    return null;
  });

/** A previous value may identify the destination, never authorize a preview or a handoff. */
const checkedYield = (
  result: Query.Result<typeof YieldOpportunity> | undefined
) =>
  result && AsyncResult.isSuccess(result) && !result.waiting
    ? result.value
    : null;

/** A pending action may proceed without KYC even on a gated yield. */
const reviewKyc = KycGate(
  (
    {
      props: { flow },
      queries,
    }: {
      readonly props: { readonly flow: YieldFlowIntake };
      readonly queries: {
        readonly opportunity?: Query.Result<typeof YieldOpportunity>;
      };
    },
    yieldDto: EarnYieldWithProvider | null = Option.getOrNull(
      AsyncResult.value(queries.opportunity ?? AsyncResult.initial())
    )
  ) => ({
    address: flow._tag === "Manage" ? null : flow.intake.request.address,
    yieldDto,
  })
);

export const ReviewMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  AllowedPreview: {},
  Previewed: { outcome: PreviewOutcome },
  PlannedConversion: { plan: ReviewConversionPlan },
  PressedConfirm: {},
  CheckedExpiry: { expired: Schema.Boolean },
  PressedTerms: {},
  ToggledFeeTip: { id: Schema.String, open: Schema.Boolean },
  ReadEntry: { entry: Schema.NullOr(EntryDescription) },
  PressedRetry: { target: Schema.Literals(["yield", "preview", "gas"]) },
  /** Its validators took too long to read: Review goes on without them. */
  GaveUpOnValidators: {},
  /** The gas balance took too long to read: Confirm goes on without it. */
  GaveUpOnGasBalance: {},
  ChangedStatus: { status: Schema.Array(ReviewStatusKey) },
});

/** What Review tells its flow. */
export const ReviewEvents = UiSchema.TaggedEnum({
  /**
   * The user confirmed the previewed action: with a confidential vault's
   * preparation, and what Review read, which Steps and Complete show again.
   * A confidential vault's action Review could not prepare is null.
   */
  Confirmed: {
    action: Schema.NullOr(Action),
    /** When it was previewed; null without an action. */
    previewedAt: Schema.NullOr(Schema.DateTimeUtc),
    preparation: Schema.NullOr(ConfidentialPreparationSchema),
    subject: ExecutionSubjectSchema,
  },
  /** What Review says beside Confirm changed, for the flow to announce. */
  ChangedStatus: { status: Schema.Array(ReviewStatusKey) },
});

/**
 * Where a confirmation stands: `Checking` whether the preview expired,
 * `Preparing` it again, with a confidential deposit's conversion, while the
 * expired ones still show, or `Changed`, once
 * Review shows something else than the user confirmed (`seen`) and needs a
 * new confirmation.
 */
const ConfirmationSchema = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Checking", { seen: Schema.String }),
  Schema.TaggedStruct("Preparing", {
    seen: Schema.String,
    /** The fresh preview; null until it answers. */
    preview: Schema.NullOr(ReviewPreviewSchema),
    /** The fresh conversion; `Loading` until it is planned. */
    conversion: ReviewConversionSchema,
  }),
  Schema.TaggedStruct("Changed", {}),
]);

const ReviewModel = Schema.Struct({
  entry: Schema.NullOr(EntryDescription),
  preview: ReviewPreviewSchema,
  confirmation: ConfirmationSchema,
  /** A confidential deposit's approve and wrap, planned beside the preview. */
  conversion: ReviewConversionSchema,
  /** Presentation time for campaigns and redemption batches; null until the first tick. */
  now: Schema.NullOr(Schema.DateTimeUtc),
  /** The fee whose explanation is open, by its label. */
  feeTip: Schema.NullOr(Schema.String),
  /** Validators not read yet are known by address: their read took too long. */
  validatorsOverdue: Schema.Boolean,
  /** The gas balance counts as unread: its read took too long. */
  gasOverdue: Schema.Boolean,
});

/** How often the presentation clock ticks. */
const clockInterval = "1 minute";

/** How long Confirm waits for the first read of who runs the action. */
const validatorsWait = "5 seconds";

/** How long Confirm waits for the gas balance, which only warns. */
const gasBalanceWait = "5 seconds";

const trackedPages = {
  Enter: "Stake review",
  Exit: "Unstake review",
  Manage: "Pending action review",
} as const;

/**
 * What Review read about the action it hands off, which Steps and Complete
 * show again: the validators that run it, the entry's provider option, the
 * prices and the yield's campaign now.
 */
const executionSubjectOf = ({
  flow,
  yieldDto,
  providers,
  validators,
  prices,
  campaigns,
  now,
}: Readonly<{
  flow: YieldFlowIntake;
  yieldDto: EarnYieldWithProvider;
  providers: ReadonlyMap<string, EarnProvider> | null;
  validators: ReadonlyArray<EarnValidator>;
  prices: Prices | null;
  campaigns: Parameters<typeof loadedCampaignsByYield>[0];
  now: DateTime.Utc | null;
}>): ExecutionSubject => ({
  yieldDto,
  validators,
  provider: optionProvider(
    flow._tag === "Enter" ? flow.intake.selectedProviderOption : null,
    providers
  ),
  prices,
  campaign:
    flow._tag === "Enter"
      ? yieldCampaignView(loadedCampaignsByYield(campaigns), yieldDto.id, now)
      : null,
});

/** What Review queries, as its subscriptions see it too. */
type ReviewQueries = Parameters<typeof reviewKyc.resolve>[0] &
  Readonly<{
    props: Pick<ReviewChecks, "closed" | "walletUnanswered">;
    queries: Readonly<{
      providers?: Query.Result<typeof YieldProviders>;
      campaigns?: Query.Result<typeof ProjectCampaigns>;
      validators?: ReadonlyArray<
        Readonly<{ result: Query.Result<typeof ValidatorsAtAddresses> }>
      >;
      gasBalances?: Query.Result<typeof GasTokenBalances>;
      prices?: Query.Result<typeof TokenPrices>;
    }>;
  }>;
/** What Review reads, as its update and its view both see it. */
type ReviewReads = ReviewQueries &
  Readonly<{
    reads: Readonly<{ instance: WidgetInstanceShare }>;
  }>;
type ReviewState = typeof ReviewModel.Type;
/** What Review prepares and the user confirms. */
type Prepared = Pick<ReviewState, "preview" | "conversion">;

const isConfirming = ({ _tag }: ReviewState["confirmation"]) =>
  _tag === "Checking" || _tag === "Preparing";

/** The validators a Redelegation moves to; none for any other action. */
const redelegationTargets = (flow: YieldFlowIntake) =>
  flow._tag === "Manage" ? flow.intake.redelegatesTo : [];

/**
 * The validators that run the action, and those a Redelegation moves to.
 * Who runs it is unknown until they are first read; a read that failed or is
 * overdue leaves them known by address.
 */
const reviewValidators = (
  { props: { flow }, queries }: ReviewQueries,
  { validatorsOverdue }: Pick<ReviewState, "validatorsOverdue">
) => {
  const results = queries.validators ?? [];
  if (
    !validatorsOverdue &&
    results.some(({ result }) => AsyncResult.isInitial(result))
  )
    return { validators: null, redelegatesTo: [] };
  const listed = results.flatMap(({ result }) =>
    Option.getOrElse(AsyncResult.value(result), () => [])
  );
  return {
    validators: resolveActionValidators(intakeValidators(flow), listed),
    redelegatesTo: resolveActionValidators(
      { addresses: redelegationTargets(flow) },
      listed
    ),
  };
};

/** What a Review shows whether or not its yield has loaded. */
const commonInput = (
  current: ReviewReads,
  state: Pick<ReviewState, "validatorsOverdue">
) => {
  const {
    props: { flow },
    reads,
    queries,
  } = current;
  const { configuration, translator } = reads.instance;
  return {
    flow,
    ...reviewValidators(current, state),
    provider: optionProvider(
      flow._tag === "Enter" ? flow.intake.selectedProviderOption : null,
      Option.getOrNull(
        AsyncResult.value(queries.providers ?? AsyncResult.initial())
      )
    ),
    prices: Option.getOrNull(
      AsyncResult.value(queries.prices ?? AsyncResult.initial())
    ),
    hideGasFee: configuration.hideGasFee,
    locale: translator.language,
    t: translator.t,
    tokenLogo: (token: Token) =>
      tokenLogo(configuration, token, { badge: "none" }),
  };
};

/** The yield with its provider and live campaign, whatever its last read. */
const shownYield = (
  { queries }: ReviewQueries,
  now: DateTime.Utc | null
): EarnYieldWithProvider | null =>
  Option.getOrNull(
    AsyncResult.value(
      enrichedYieldOpportunity(
        queries.opportunity ?? AsyncResult.initial(),
        queries.providers ?? AsyncResult.initial(),
        now === null
          ? undefined
          : liveCampaignRate(
              earningCampaigns(
                queries.campaigns ?? AsyncResult.initial(true),
                now
              )
            )
      )
    )
  );

/** What `state` lets Confirm do depends on; null until the yield is checked. */
const checksOf = (
  current: ReviewQueries,
  state: ReviewState
): ReviewChecks | null => {
  const { props, queries } = current;
  const { flow } = props;
  const yieldDto = shownYield(current, state.now);
  if (yieldDto === null || checkedYield(queries.opportunity) === null)
    return null;
  return {
    flow,
    yieldDto,
    validators: reviewValidators(current, state).validators,
    preview: state.preview,
    conversion: reviewConversion(
      confidentialPreparationOf(flow, yieldDto),
      state.conversion
    ),
    kyc: reviewKyc.resolve(current, yieldDto),
    ...gasCheck(queries.gasBalances, state.gasOverdue),
    closed: props.closed,
    walletUnanswered: props.walletUnanswered,
  };
};

/** Whether the yield can't be read, and isn't being read again. */
const yieldFailed = ({ queries: { opportunity } }: ReviewQueries) =>
  opportunity !== undefined &&
  AsyncResult.isFailure(opportunity) &&
  !opportunity.waiting;

/** What Review says of its checks, or of preparing a confirmed action again. */
const shownStatus = (
  status: ReviewStatus | null,
  { confirmation }: ReviewState
): ReviewStatus | null =>
  confirmation._tag === "Preparing" && status?.key !== "review.gas_warning"
    ? { key: "review.preparing_preview", tone: "muted" }
    : status;

/** Everything Review says beside Confirm, in the order it shows. */
const announcedStatus = (
  current: ReviewQueries,
  state: ReviewState
): ReadonlyArray<typeof ReviewStatusKey.Type> => {
  const checks = checksOf(current, state);
  const status = shownStatus(
    checks === null
      ? pendingReviewStatus(yieldFailed(current))
      : reviewChecks(checks).status,
    state
  );
  return [
    ...(state.confirmation._tag === "Changed"
      ? (["review.preview_changed"] as const)
      : []),
    ...(status === null ? [] : [status.key]),
  ];
};

/** Everything Review shows of `state`; null until its yield is checked. */
const checkedReviewView = (current: ReviewReads, state: ReviewState) => {
  const { props, queries } = current;
  const { flow } = props;
  const { now } = state;
  const checks = checksOf(current, state);
  if (checks === null) return null;
  const { yieldDto } = checks;
  return reviewView({
    ...commonInput(current, state),
    ...checks,
    now,
    showsAdditionalInfo:
      current.reads.instance.configuration.hostProfile
        .showsReviewAdditionalInfo,
    campaign:
      flow._tag === "Enter"
        ? yieldCampaignView(
            loadedCampaignsByYield(
              queries.campaigns ?? AsyncResult.initial(true)
            ),
            yieldDto.id,
            now
          )
        : null,
  });
};

const printJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

/** Everything Review shows, as one value to compare: it holds only plain data. */
const printReview = (current: ReviewReads, state: ReviewState) =>
  printJson(checkedReviewView(current, state));

export const ReviewPage = Html.component({
  name: "YieldReviewPage",
  props: Schema.Struct({
    flow: YieldFlowIntake,
    /** The Wallet Scope the intake was made for. */
    owner: WalletScopeKeySchema,
    /** The host doesn't let the user enter the yield now. */
    closed: Schema.Boolean,
    /** The host's wallet hasn't answered an earlier request of the owner. */
    walletUnanswered: Schema.Boolean,
  }),
  model: ReviewModel,
  message: ReviewMessage,
  events: ReviewEvents,
  reads: { instance: WidgetInstanceKey },
  queries: {
    opportunity: {
      query: YieldOpportunity,
      args: ({ props }) => ({ yieldId: props.flow.intake.request.yieldId }),
    },
    providers: { query: YieldProviders, args: () => ({}) },
    // An entry's rewards count the yield's campaign.
    campaigns: {
      query: ProjectCampaigns,
      args: ({ props }) => (props.flow._tag === "Enter" ? {} : undefined),
    },
    validators: {
      queryMany: ValidatorsAtAddresses,
      args: ({ props }) => {
        const addresses = [
          ...intakeValidators(props.flow).addresses,
          ...redelegationTargets(props.flow),
        ];
        return addresses.length === 0
          ? []
          : validatorsAtAddressesArgs({
              addresses,
              status: null,
              yieldId: props.flow.intake.request.yieldId,
            });
      },
    },
    ...reviewKyc.queries,
    // Only once the preview says what the action costs in gas.
    gasBalances: {
      query: GasTokenBalances,
      args: ({ props, model, queries }) => {
        const yieldDto = Option.getOrNull(
          AsyncResult.value(queries.opportunity ?? AsyncResult.initial())
        );
        const action =
          model.preview._tag === "Loaded" ? model.preview.action : null;
        const conversion =
          yieldDto &&
          reviewConversion(
            confidentialPreparationOf(props.flow, yieldDto),
            model.conversion
          );
        return yieldDto &&
          reviewGasAmount(action, conversionGasOf(conversion)) !== null
          ? walletScopeGasTokenBalancesArgs(
              props.owner,
              yieldDto.mechanics.gasFeeToken
            )
          : undefined;
      },
    },
    prices: {
      query: TokenPrices,
      args: ({ props, queries }) => {
        const request = getTokensPricesRequest({
          token: reviewTokenOf(props.flow),
          yieldDto: Option.getOrNull(
            AsyncResult.value(queries.opportunity ?? AsyncResult.initial())
          ),
        });
        return request ? tokenPricesArgs(request) : undefined;
      },
    },
  },
}).make({
  init: () => ({
    entry: null,
    preview: { _tag: "Idle" },
    confirmation: { _tag: "Idle" },
    conversion: { _tag: "Idle" },
    now: null,
    feeTip: null,
    validatorsOverdue: false,
    gasOverdue: false,
  }),
  update: ($, message) => {
    const yieldDto = checkedYield($.queries.opportunity);
    const kyc = () =>
      yieldDto === null ? null : reviewKyc.resolve($, yieldDto);
    const prepare = (confidential: ConfidentialPreparation | null) =>
      PreviewYieldAction.make({
        request: previewRequestOf($.props.flow),
        confidential,
      }).pipe(Command.map((outcome) => ReviewMessage.Previewed({ outcome })));
    const preview = (confidential: ConfidentialPreparation | null) =>
      $.evolve({ preview: { _tag: "Loading" } }).run(prepare(confidential));
    const plan = (preparation: ConfidentialPreparation, gasFeeToken: Token) =>
      PlanReviewConversion.make({
        preparation,
        owner: $.props.owner,
        gasFeeToken,
      }).pipe(
        Command.map((planned) =>
          ReviewMessage.PlannedConversion({ plan: planned })
        )
      );
    /** What Confirm, or its retry, may do with `shown` now. */
    const readiness = (shown: Prepared) => {
      const gate = kyc();
      // The yield as Review shows it: with its provider and campaign rate.
      const reviewed = shownYield($, $.model.now);
      if (gate === null || reviewed === null) return null;
      const preparation = confidentialPreparationOf($.props.flow, reviewed);
      const { validators } = reviewValidators($, $.model);
      const { decision } = reviewReadiness({
        validators,
        kyc: gate,
        preview: shown.preview,
        conversion: reviewConversion(preparation, shown.conversion),
        ...gasCheck($.queries.gasBalances, $.model.gasOverdue),
        closed: $.props.closed,
        walletUnanswered: $.props.walletUnanswered,
      });
      return { decision, preparation, validators, yieldDto: reviewed };
    };
    /** Hands the confirmed preview to the flow, if it can still be. */
    const handOff = (shown: Prepared) => {
      const next = $.evolve({
        preview: shown.preview,
        conversion: shown.conversion,
        confirmation: { _tag: "Idle" },
      });
      const ready = readiness(shown);
      if (ready?.decision._tag !== "HandOff" || ready.validators === null)
        return next;
      const { flow } = $.props;
      const confirmed = next.emit(
        ReviewEvents.Confirmed({
          action: ready.decision.action,
          previewedAt:
            shown.preview._tag === "Loaded" ? shown.preview.previewedAt : null,
          preparation: ready.preparation,
          subject: executionSubjectOf({
            flow,
            yieldDto: ready.yieldDto,
            providers: Option.getOrNull(
              AsyncResult.value($.queries.providers ?? AsyncResult.initial())
            ),
            validators: ready.validators,
            prices: Option.getOrNull(
              AsyncResult.value($.queries.prices ?? AsyncResult.initial())
            ),
            campaigns: $.queries.campaigns ?? AsyncResult.initial(true),
            now: $.model.now,
          }),
        })
      );
      // A confidential exit's amount stays between the wallet and its vault.
      const amount =
        ready.preparation === null
          ? flow.intake.request.arguments?.amount
          : undefined;
      return flow._tag === "Exit"
        ? confirmed.run(
            trackEvent("Unstake clicked", {
              yieldId: flow.intake.request.yieldId,
              ...(amount ? { amount } : {}),
            })
          )
        : confirmed;
    };
    /** Goes on, or asks again, once everything prepared again has answered. */
    const settle = (
      preparing: Extract<ReviewState["confirmation"], { _tag: "Preparing" }>
    ) => {
      const { conversion, seen } = preparing;
      if (preparing.preview === null || conversion._tag === "Loading")
        return $.evolve({ confirmation: preparing });
      const fresh: Prepared = { preview: preparing.preview, conversion };
      if (printReview($, { ...$.model, ...fresh }) === seen)
        return handOff(fresh);
      // A failure Review reports itself needs no word of a change.
      const failed =
        fresh.preview._tag === "Failed" &&
        readiness(fresh)?.decision._tag !== "HandOff";
      return $.evolve({
        ...fresh,
        confirmation: { _tag: failed ? "Idle" : "Changed" },
      });
    };
    switch (message._tag) {
      case "Ticked":
        return $.evolve({ now: message.now });
      case "ReadEntry":
        return $.evolve({ entry: message.entry });
      case "AllowedPreview": {
        const gate = kyc();
        if (
          $.model.preview._tag !== "Idle" ||
          !yieldDto ||
          !gate ||
          gate.blocking ||
          gate.checking ||
          $.props.closed
        )
          return $.model;
        const preparation = confidentialPreparationOf($.props.flow, yieldDto);
        const started = preview(preparation);
        return preparation === null
          ? started
          : started
              .evolve({ conversion: { _tag: "Loading" } })
              .run(plan(preparation, yieldDto.mechanics.gasFeeToken));
      }
      case "Previewed": {
        const { outcome } = message;
        const fresh: ReviewState["preview"] =
          outcome._tag === "Previewed"
            ? {
                _tag: "Loaded",
                action: outcome.action,
                previewedAt: outcome.previewedAt,
              }
            : outcome;
        const { confirmation } = $.model;
        return confirmation._tag === "Preparing"
          ? settle({ ...confirmation, preview: fresh })
          : $.evolve({ preview: fresh });
      }
      case "PlannedConversion": {
        const { confirmation } = $.model;
        const conversion = { _tag: "Planned", ...message.plan } as const;
        return confirmation._tag === "Preparing"
          ? settle({ ...confirmation, conversion })
          : $.evolve({ conversion });
      }
      case "PressedRetry":
      case "PressedConfirm": {
        if (message._tag === "PressedRetry" && message.target === "yield") {
          return $.run(
            RetryReviewRead.make({
              read: { yieldId: $.props.flow.intake.request.yieldId },
            }).pipe(Command.asNoop)
          );
        }
        if (message._tag === "PressedRetry" && message.target === "gas") {
          return yieldDto === null
            ? $.model
            : $.evolve({ gasOverdue: false }).run(
                RetryReviewRead.make({
                  read: walletScopeGasTokenBalancesArgs(
                    $.props.owner,
                    yieldDto.mechanics.gasFeeToken
                  ),
                }).pipe(Command.asNoop)
              );
        }
        const { confirmation, preview: shown } = $.model;
        if (isConfirming(confirmation)) return $.model;
        const ready = readiness($.model);
        if (message._tag === "PressedRetry") {
          return ready?.decision._tag === "RetryPreview"
            ? preview(ready.preparation)
            : $.model;
        }
        if (ready?.decision._tag !== "HandOff") return $.model;
        // A confidential action Review could not prepare is made on Steps.
        return shown._tag === "Loaded"
          ? $.evolve({
              confirmation: {
                _tag: "Checking",
                seen: printReview($, $.model),
              },
            }).run(
              CheckPreviewExpiry.make({
                action: shown.action,
                previewedAt: shown.previewedAt,
              }).pipe(
                Command.map((expired) =>
                  ReviewMessage.CheckedExpiry({ expired })
                )
              )
            )
          : handOff($.model);
      }
      case "CheckedExpiry": {
        const { confirmation } = $.model;
        if (confirmation._tag !== "Checking") return $.model;
        if (!message.expired) return handOff($.model);
        const ready = readiness($.model);
        if (ready?.decision._tag !== "HandOff")
          return $.evolve({ confirmation: { _tag: "Idle" } });
        const { preparation } = ready;
        const preparing = $.evolve({
          confirmation: {
            _tag: "Preparing",
            seen: confirmation.seen,
            preview: null,
            conversion:
              preparation === null ? $.model.conversion : { _tag: "Loading" },
          },
        }).run(prepare(preparation));
        // The allowance the approve and wrap were planned from may have moved.
        return preparation === null
          ? preparing
          : preparing.run(
              plan(preparation, ready.yieldDto.mechanics.gasFeeToken)
            );
      }
      case "GaveUpOnValidators":
        return $.evolve({ validatorsOverdue: true });
      case "GaveUpOnGasBalance":
        return $.evolve({ gasOverdue: true });
      case "ChangedStatus":
        return $.emit(ReviewEvents.ChangedStatus({ status: message.status }));
      case "PressedTerms":
        return $.run(trackEvent("Terms clicked"));
      // A tip closing leaves another that opened since alone.
      case "ToggledFeeTip":
        return message.open || $.model.feeTip === message.id
          ? $.evolve({ feeTip: message.open ? message.id : null })
          : $.model;
    }
  },
  subscriptions: ({ props, model, queries }) => {
    const yieldDto = checkedYield(queries.opportunity);
    const entry = props.flow._tag === "Enter" ? props.flow.intake : null;
    const gate =
      yieldDto === null
        ? null
        : reviewKyc.resolve({ props, queries }, yieldDto);
    return [
      trackPage(trackedPages[props.flow._tag]),
      Subscription.make(
        "status",
        announcedStatus({ props, queries }, model),
        (status) => Stream.make(ReviewMessage.ChangedStatus({ status }))
      ),
      reviewValidators({ props, queries }, model).validators === null &&
        Subscription.make("validators-wait", validatorsWait, (wait) =>
          Stream.fromEffect(
            Effect.as(Effect.sleep(wait), ReviewMessage.GaveUpOnValidators())
          )
        ),
      queries.gasBalances?.waiting === true &&
        !model.gasOverdue &&
        Subscription.make("gas-balance-wait", gasBalanceWait, (wait) =>
          Stream.fromEffect(
            Effect.as(Effect.sleep(wait), ReviewMessage.GaveUpOnGasBalance())
          )
        ),
      entry !== null &&
        yieldDto === null &&
        model.entry === null &&
        Subscription.make("entry-description", entry.request.yieldId, () =>
          Stream.fromEffect(entryDescription(entry)).pipe(
            Stream.map((description) =>
              ReviewMessage.ReadEntry({ entry: description })
            )
          )
        ),
      (props.flow._tag === "Enter" ||
        (props.flow._tag === "Exit" && yieldDto?.investmentSchedule != null)) &&
        Subscription.make("clock", clockInterval, (interval) =>
          Stream.fromEffectSchedule(
            DateTime.now,
            Schedule.spaced(interval)
          ).pipe(Stream.map((now) => ReviewMessage.Ticked({ now })))
        ),
      // The preview waits for the KYC gate: a blocked user is not previewed.
      // Nor is an entry into a yield the host closed.
      model.preview._tag === "Idle" &&
        gate !== null &&
        !gate.blocking &&
        !gate.checking &&
        !props.closed &&
        Subscription.make("preview", "allowed", () =>
          Stream.make(ReviewMessage.AllowedPreview())
        ),
    ];
  },
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t } = translator;
    const opportunity = h.queries.opportunity ?? AsyncResult.initial();
    const yieldDto = shownYield(h, model.now);
    const checked = checkedReviewView(h, model);
    const pendingView = () => {
      const common = commonInput(h, model);
      const providers = Option.getOrNull(
        AsyncResult.value(h.queries.providers ?? AsyncResult.initial())
      );
      return pendingReviewView({
        ...common,
        yieldDto: yieldDto ?? Option.getOrNull(AsyncResult.value(opportunity)),
        entry: model.entry,
        provider:
          common.provider ??
          (model.entry && providers?.get(model.entry.providerId)) ??
          null,
        failed: yieldFailed(h),
      });
    };
    const view = checked ?? pendingView();
    const status = shownStatus(view.status, model);
    const statusNotice = () => {
      if (!status) return null;
      if (status.tone === "muted") {
        return Text(h, { tone: "muted", align: "center" }).children(
          t(status.key)
        );
      }
      return Notice(h, {
        tone: status.tone,
        body: t(status.key),
        actions: status.retry
          ? [
              Button(h, {
                size: "sm",
                variant: "secondary",
                label: t("shared.retry"),
                onPress: ReviewMessage.PressedRetry({ target: status.retry }),
              }),
            ]
          : [],
      });
    };
    return PageContainer(h, { testId: "yield-review" }).children(
      Stack(h, { gap: 24 }).children(
        ReviewSummary(h, {
          title: view.title,
          as: "h1",
          amount: view.amount,
          amountFiat: view.amountFiat ?? undefined,
          destination: view.destination,
          destinationLoading: view.cta.loading,
          provider: view.attribution
            ? {
                name: view.attribution.name,
                shape: view.attribution.shape,
                src: view.attribution.logo,
              }
            : undefined,
          token: tokenLogo(configuration, view.token),
          facts: view.facts,
          fees: view.fees
            ? {
                heading: t("shared.fees"),
                loading: view.fees.loading,
                rows: view.fees.rows.map(({ info, ...row }) =>
                  info === undefined
                    ? row
                    : {
                        ...row,
                        info: InfoTip(h, {
                          key: `fee-tip:${info.id}`,
                          label: info.label,
                          content: info.text,
                          open: model.feeTip === info.id,
                          onOpenChange: (open) =>
                            ReviewMessage.ToggledFeeTip({ id: info.id, open }),
                        }),
                      }
                ),
              }
            : undefined,
        }),
        view.feeWarning &&
          Notice(h, {
            tone: "warning",
            title: view.feeWarning.title,
            body: view.feeWarning.message,
          }),
        reviewKyc.Notice(h, view.kyc),
        view.additionalInfo &&
          Stack(h, { gap: 12 }).children(
            Text(h, { variant: "heading", as: "h2" }).children(
              t("review.additional_info")
            ),
            MetaInfoNotes(h, { info: view.additionalInfo, translator })
          )
      ),
      PageCtaButton(h, {
        cta: {
          label: view.cta.label,
          variant: view.cta.variant,
          disabled: view.cta.disabled,
          loading: view.cta.loading || isConfirming(model.confirmation),
          onPress: ReviewMessage.PressedConfirm(),
        },
        // The flow's status region announces the first two (`ChangedStatus`).
        notice: [
          // Beside any other notice: Confirm needs the user's word again.
          model.confirmation._tag === "Changed" &&
            Notice(h, {
              tone: "warning",
              body: t("review.preview_changed"),
              testId: "review-preview-changed",
            }),
          statusNotice(),
          TransactionTerms(h, {
            action: view.cta.label,
            onTermsPress: ReviewMessage.PressedTerms(),
            translator,
          }),
        ],
      })
    );
  },
});

/** The Commands a Review runs besides its preview (`PreviewYieldAction`). */
export const reviewPageLayers = [
  RetryReviewRead.layer,
  CheckPreviewExpiry.layer,
] as const;
