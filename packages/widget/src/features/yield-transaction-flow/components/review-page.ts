/**
 * A Yield flow's Review (spec §5): keyed by its route, it reads the yield
 * and what the intake names again, previews the action once the KYC gate
 * lets the user act on it (leaving Review interrupts the preview), and shows
 * the action, its facts, fees, gas warning and KYC. Confirm hands the
 * previewed action to the flow, which owns the Handoff.
 */
import { DateTime, Effect, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Query, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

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
import { YieldKycStatus } from "../../../queries/yield-insights/yield-insights.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import { YieldOperations } from "../../../services/api/operations.ts";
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
import { trackEvent, trackPage } from "../../tracking/views.ts";
import { TransactionTerms } from "../../transaction-flow/views.ts";
import { tokenLogo, WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageContainer, PageCtaButton } from "../../widget-shell/views.ts";
import { yieldKycGate } from "../../yield-summary/index.ts";
import {
  CheckKycStatus,
  KycGateCard,
  kycVerification,
  KycVerificationModal,
  MetaInfo,
  OpenKycVerification,
} from "../../yield-summary/views.ts";
import type { ExecutionSubject } from "../model/execution-view.ts";
import {
  confidentialPreparationOf,
  conversionGasOf,
  executablePreview,
  intakeValidatorAddresses,
  kycApplies,
  optionProvider,
  pendingReviewView,
  type PreviewFailure,
  previewRequestOf,
  type ReviewConversion,
  reviewGasAmount,
  reviewReadiness,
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
  LedgerSchema,
} from "./execution-schemas.ts";

const Action = Schema.toType(YieldAction);

const PreviewFailureSchema = Schema.Literals([
  "Request",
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

/** A balance from a previous read isn't the answer while its refresh is pending. */
const gasCheck = (
  result: Query.Result<typeof GasTokenBalances> | undefined
) => ({
  gasBalances:
    result === undefined || result.waiting
      ? null
      : Option.getOrNull(AsyncResult.value(result)),
  gasUnavailable:
    result !== undefined &&
    AsyncResult.isFailure(result) &&
    !result.waiting &&
    Option.isNone(result.previousSuccess),
});

const ReviewPreviewSchema = Schema.Union([
  Schema.TaggedStruct("Idle", {}),
  Schema.TaggedStruct("Loading", {}),
  Schema.TaggedStruct("Loaded", { action: Action }),
  Schema.TaggedStruct("Failed", { failure: PreviewFailureSchema }),
]);

/** How a preview ended: the executable action, or why there is none. */
const PreviewOutcome = Schema.Union([
  Schema.TaggedStruct("Previewed", { action: Action }),
  Schema.TaggedStruct("Failed", { failure: PreviewFailureSchema }),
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
        PreviewOutcome.members[1].make({ failure });
      return ({ request, confidential }) =>
        (confidential === null
          ? Effect.succeed(request)
          : prepareConfidentialCommand(zama, confidential)
        ).pipe(
          Effect.flatMap((prepared) => operations.previewAction(prepared)),
          Effect.map((action) =>
            executablePreview(action).pipe((result) =>
              result._tag === "Success"
                ? PreviewOutcome.members[0].make({ action: result.success })
                : failed(result.failure)
            )
          ),
          Effect.catch((error) =>
            Effect.succeed(
              failed(
                error._tag === "InputValidationError"
                  ? "InvalidRequest"
                  : "Request"
              )
            )
          )
        );
    })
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

export const ReviewMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  AllowedPreview: {},
  Previewed: { outcome: PreviewOutcome },
  PlannedConversion: { plan: ReviewConversionPlan },
  PressedConfirm: {},
  PressedTerms: {},
  PressedKycVerify: {},
  PressedKycCheckStatus: {},
  ClosedKycVerification: {},
  ToggledFeeTip: { id: Schema.String, open: Schema.Boolean },
  ReadEntry: { entry: Schema.NullOr(EntryDescription) },
  PressedRetry: { target: Schema.Literals(["yield", "preview", "gas"]) },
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
    preparation: Schema.NullOr(ConfidentialPreparationSchema),
    subject: ExecutionSubjectSchema,
  },
});

const ReviewModel = Schema.Struct({
  entry: Schema.NullOr(EntryDescription),
  preview: ReviewPreviewSchema,
  /** A confidential deposit's approve and wrap, planned beside the preview. */
  conversion: ReviewConversionSchema,
  /** Presentation time for campaigns and redemption batches; null until the first tick. */
  now: Schema.NullOr(Schema.DateTimeUtc),
  /** The KYC provider's verification shows in a dialog. */
  kycVerificationOpen: Schema.Boolean,
  /** The fee whose explanation is open, by its label. */
  feeTip: Schema.NullOr(Schema.String),
});

/** How often the presentation clock ticks. */
const clockInterval = "1 minute";

const trackedPages = {
  Enter: "Stake review",
  Exit: "Unstake review",
  Manage: "Pending action review",
} as const;

/**
 * What Review read about the action it hands off, which Steps and Complete
 * show again: the loaded validators, the entry's provider option, the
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

export const ReviewPage = Html.component({
  name: "YieldReviewPage",
  props: Schema.Struct({
    flow: YieldFlowIntake,
    /** The Wallet Scope the intake was made for. */
    owner: WalletScopeKeySchema,
    /** The Session's sent Direct transactions: a conversion leaves them out. */
    ledger: LedgerSchema,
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
        const addresses = intakeValidatorAddresses(props.flow);
        return addresses.length === 0
          ? []
          : validatorsAtAddressesArgs({
              addresses,
              status: null,
              yieldId: props.flow.intake.request.yieldId,
            });
      },
    },
    kycStatus: {
      query: YieldKycStatus,
      args: ({ props, queries }) => {
        const yieldDto = Option.getOrNull(
          AsyncResult.value(queries.opportunity ?? AsyncResult.initial())
        );
        return yieldDto && kycApplies(props.flow, yieldDto)
          ? {
              address: props.flow.intake.request.address,
              yieldId: yieldDto.id,
            }
          : undefined;
      },
    },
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
    conversion: { _tag: "Idle" },
    now: null,
    kycVerificationOpen: false,
    feeTip: null,
  }),
  update: ($, message) => {
    const yieldDto = checkedYield($.queries.opportunity);
    const kyc = () =>
      yieldDto === null
        ? null
        : yieldKycGate({
            enabled: kycApplies($.props.flow, yieldDto),
            result: $.queries.kycStatus,
            yieldDto,
          });
    const preview = (confidential: ConfidentialPreparation | null) =>
      $.evolve({ preview: { _tag: "Loading" } }).run(
        PreviewYieldAction.make({
          request: previewRequestOf($.props.flow),
          confidential,
        }).pipe(Command.map((outcome) => ReviewMessage.Previewed({ outcome })))
      );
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
          gate.checking
        )
          return $.model;
        const preparation = confidentialPreparationOf($.props.flow, yieldDto);
        const started = preview(preparation);
        return preparation === null
          ? started
          : started.evolve({ conversion: { _tag: "Loading" } }).run(
              PlanReviewConversion.make({
                preparation,
                ledger: $.props.ledger,
                gasFeeToken: yieldDto.mechanics.gasFeeToken,
              }).pipe(
                Command.map((plan) => ReviewMessage.PlannedConversion({ plan }))
              )
            );
      }
      case "Previewed":
        return $.evolve({
          preview:
            message.outcome._tag === "Previewed"
              ? { _tag: "Loaded", action: message.outcome.action }
              : { _tag: "Failed", failure: message.outcome.failure },
        });
      case "PlannedConversion":
        return $.evolve({
          conversion: { _tag: "Planned", ...message.plan },
        });
      case "PressedRetry":
      case "PressedConfirm": {
        if (message._tag === "PressedRetry" && message.target === "yield") {
          return $.run(
            RetryReviewRead.make({
              read: { yieldId: $.props.flow.intake.request.yieldId },
            }).pipe(Command.asNoop)
          );
        }
        const gate = kyc();
        if (gate === null || yieldDto === null) return $.model;
        if (message._tag === "PressedRetry" && message.target === "gas") {
          return $.run(
            RetryReviewRead.make({
              read: walletScopeGasTokenBalancesArgs(
                $.props.owner,
                yieldDto.mechanics.gasFeeToken
              ),
            }).pipe(Command.asNoop)
          );
        }
        const preparation = confidentialPreparationOf($.props.flow, yieldDto);
        const { decision } = reviewReadiness({
          kyc: gate,
          preview: $.model.preview,
          conversion: reviewConversion(preparation, $.model.conversion),
          ...gasCheck($.queries.gasBalances),
        });
        switch (decision._tag) {
          case "HandOff": {
            const { flow } = $.props;
            if (message._tag !== "PressedConfirm") return $.model;
            const confirmed = $.emit(
              ReviewEvents.Confirmed({
                action: decision.action,
                preparation,
                subject: executionSubjectOf({
                  flow,
                  yieldDto,
                  providers: Option.getOrNull(
                    AsyncResult.value(
                      $.queries.providers ?? AsyncResult.initial()
                    )
                  ),
                  validators: ($.queries.validators ?? []).flatMap(
                    ({ result }) =>
                      Option.getOrElse(AsyncResult.value(result), () => [])
                  ),
                  prices: Option.getOrNull(
                    AsyncResult.value($.queries.prices ?? AsyncResult.initial())
                  ),
                  campaigns: $.queries.campaigns ?? AsyncResult.initial(true),
                  now: $.model.now,
                }),
              })
            );
            const amount = flow.intake.request.arguments?.amount;
            return flow._tag === "Exit"
              ? confirmed.run(
                  trackEvent("Unstake clicked", {
                    yieldId: flow.intake.request.yieldId,
                    ...(amount ? { amount } : {}),
                  })
                )
              : confirmed;
          }
          case "RetryPreview":
            return message._tag === "PressedRetry"
              ? preview(preparation)
              : $.model;
          case "Rejected":
            return $.model;
        }
        return $.model;
      }
      case "PressedTerms":
        return $.run(trackEvent("Terms clicked"));
      case "PressedKycVerify": {
        const gate = kyc();
        const verification = gate === null ? null : kycVerification(gate.gate);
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
      case "ClosedKycVerification": {
        const closed = $.evolve({ kycVerificationOpen: false });
        return yieldDto === null
          ? closed
          : closed.run(
              CheckKycStatus.make({
                address: $.props.flow.intake.request.address,
                yieldId: yieldDto.id,
              }).pipe(Command.asNoop)
            );
      }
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
        : yieldKycGate({
            enabled: kycApplies(props.flow, yieldDto),
            result: queries.kycStatus,
            yieldDto,
          });
    return [
      trackPage(trackedPages[props.flow._tag]),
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
      model.preview._tag === "Idle" &&
        gate !== null &&
        !gate.blocking &&
        !gate.checking &&
        Subscription.make("preview", "allowed", () =>
          Stream.make(ReviewMessage.AllowedPreview())
        ),
    ];
  },
  view: (h, model) => {
    const { instance } = h.reads;
    const { configuration, translator } = instance;
    const { t } = translator;
    const { flow } = h.props;
    const opportunity = h.queries.opportunity ?? AsyncResult.initial();
    const providers = Option.getOrNull(
      AsyncResult.value(h.queries.providers ?? AsyncResult.initial())
    );
    const campaigns = h.queries.campaigns ?? AsyncResult.initial(true);
    const rate =
      model.now === null
        ? undefined
        : liveCampaignRate(earningCampaigns(campaigns, model.now));
    const yieldDto = Option.getOrNull(
      AsyncResult.value(
        enrichedYieldOpportunity(
          opportunity,
          h.queries.providers ?? AsyncResult.initial(),
          rate
        )
      )
    );
    const validators = (h.queries.validators ?? []).flatMap(({ result }) =>
      Option.getOrElse(AsyncResult.value(result), () => [])
    );
    const common = {
      flow,
      validators,
      provider: optionProvider(
        flow._tag === "Enter" ? flow.intake.selectedProviderOption : null,
        providers
      ),
      prices: Option.getOrNull(
        AsyncResult.value(h.queries.prices ?? AsyncResult.initial())
      ),
      hideGasFee: configuration.hideGasFee,
      locale: translator.language,
      t,
      tokenLogo: (token: Token) =>
        tokenLogo(configuration, token, { badge: "none" }),
    };
    const pending = yieldDto === null || checkedYield(opportunity) === null;
    const view = pending
      ? pendingReviewView({
          ...common,
          yieldDto:
            yieldDto ?? Option.getOrNull(AsyncResult.value(opportunity)),
          entry: model.entry,
          provider:
            common.provider ??
            (model.entry && providers?.get(model.entry.providerId)) ??
            null,
          failed: AsyncResult.isFailure(opportunity) && !opportunity.waiting,
        })
      : reviewView({
          ...common,
          yieldDto,
          preview: model.preview,
          conversion: reviewConversion(
            confidentialPreparationOf(flow, yieldDto),
            model.conversion
          ),
          kyc: yieldKycGate({
            enabled: kycApplies(flow, yieldDto),
            result: h.queries.kycStatus,
            yieldDto,
          }),
          ...gasCheck(h.queries.gasBalances),
          now: model.now,
          campaign:
            flow._tag === "Enter"
              ? yieldCampaignView(
                  loadedCampaignsByYield(campaigns),
                  yieldDto.id,
                  model.now
                )
              : null,
        });
    const verification = view.kyc ? kycVerification(view.kyc.gate) : null;
    const { status } = view;
    const notice = () => {
      if (view.gasWarning)
        return Notice(h, { tone: "warning", body: t("review.gas_warning") });
      if (!status) return null;
      const region = Stack(h).attr("role", "status");
      if (status.tone === "muted") {
        return region.children(
          Text(h, { tone: "muted", align: "center" }).children(status.text)
        );
      }
      return region.children(
        Notice(h, {
          tone: status.tone,
          body: status.text,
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
        })
      );
    };
    return PageContainer(h, { testId: "yield-review" }).children(
      Stack(h, { gap: 24 }).children(
        ReviewSummary(h, {
          title: view.title,
          as: "h1",
          amount: view.amount,
          amountFiat: view.amountFiat ?? undefined,
          destination: view.destination,
          destinationLoading: pending && view.cta.loading,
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
        view.kyc &&
          KycGateCard(h, {
            gate: view.kyc.gate,
            checking: view.kyc.checking,
            providerName: view.kyc.providerName,
            onVerify: ReviewMessage.PressedKycVerify(),
            onCheckStatus: ReviewMessage.PressedKycCheckStatus(),
            translator,
          }),
        verification?.embedded === true &&
          KycVerificationModal(h, {
            open: model.kycVerificationOpen,
            url: verification.url,
            onClose: ReviewMessage.ClosedKycVerification(),
            translator,
          }),
        !pending &&
          flow._tag === "Enter" &&
          configuration.hostProfile.earnPresentation.zerion &&
          Stack(h, { gap: 12 }).children(
            Text(h, { variant: "heading", as: "h2" }).children(
              t("review.additional_info")
            ),
            MetaInfo(h, {
              now: model.now,
              selectedStake: yieldDto,
              selectedToken: flow.intake.selectedToken,
              selectedValidators: validators,
              translator,
            })
          ),
        TransactionTerms(h, {
          action: view.cta.label,
          onTermsPress: ReviewMessage.PressedTerms(),
          translator,
        })
      ),
      PageCtaButton(h, {
        cta: {
          label: view.cta.label,
          variant: view.cta.variant,
          disabled: view.cta.disabled,
          loading: view.cta.loading,
          onPress: ReviewMessage.PressedConfirm(),
        },
        notice: notice(),
      })
    );
  },
});

/** The Commands a Review runs besides its preview (`PreviewYieldAction`). */
export const reviewPageLayers = [
  CheckKycStatus.layer,
  OpenKycVerification.layer,
  RetryReviewRead.layer,
] as const;
