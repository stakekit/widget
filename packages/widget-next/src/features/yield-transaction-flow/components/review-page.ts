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
import { getTokensPricesRequest } from "../../../domain/earn/yield.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import { YieldId } from "../../../domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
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
  onRichError,
  presentRichError,
  richErrorArgs,
} from "../../../queries/rich-error.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../queries/token-prices/token-prices.ts";
import {
  ValidatorsAtAddresses,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import { YieldKycStatus } from "../../../queries/yield-insights/yield-insights.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import { YieldOperations } from "../../../services/api/operations.ts";
import { ApiRequestError } from "../../../services/api/resource-sources.ts";
import { prepareConfidentialCommand } from "../../../services/zama/confidential-preparation.ts";
import { ZamaService } from "../../../services/zama/zama-service.ts";
import {
  ErrorState,
  InfoTip,
  ListSkeleton,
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
  decideConfirm,
  executablePreview,
  intakeValidatorAddresses,
  kycApplies,
  optionProvider,
  type PreviewFailure,
  previewRequestOf,
  type ReviewConversion,
  reviewGasAmount,
  reviewTokenOf,
  reviewView,
  YieldFlowIntake,
} from "../model/review.ts";
import {
  PlanReviewConversion,
  ReviewConversionPlan,
} from "./confidential-handoff.ts";
import { ExecutionSubjectSchema, LedgerSchema } from "./execution-schemas.ts";

const WalletScopeSchema = Schema.declare(
  (value: unknown): value is WalletScopeKey => value instanceof WalletScopeKey
);

const ConfidentialPreparationSchema = Schema.declare(
  (value: unknown): value is ConfidentialPreparation =>
    typeof value === "object" && value !== null && "_tag" in value
);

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
  "@stakekit/widget-next/features/yield-transaction-flow/PreviewYieldAction",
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

/** Presents the yield's failed load in the rich-error modal. */
class PresentReviewYieldError extends Command.Service<PresentReviewYieldError>()(
  "@stakekit/widget-next/features/yield-transaction-flow/PresentReviewYieldError",
  { args: richErrorArgs(YieldOpportunity) }
) {
  static readonly layer = this.toLayer(presentRichError(YieldOpportunity));
}

/** Loads the yield Review shows again after it failed. */
class RetryReviewYield extends Command.Service<RetryReviewYield>()(
  "@stakekit/widget-next/features/yield-transaction-flow/RetryReviewYield",
  { args: { yieldId: YieldId } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const cache = yield* Effect.context<Query.Cache>();
      return (args) =>
        YieldOpportunity.invalidate(args).pipe(Effect.provide(cache));
    })
  );
}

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
  FailedYield: { error: ApiRequestError },
  PressedRetry: {},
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
  preview: ReviewPreviewSchema,
  /** A confidential deposit's approve and wrap, planned beside the preview. */
  conversion: ReviewConversionSchema,
  /** The presentation clock, for an entry's campaign; null until it ticked. */
  now: Schema.NullOr(Schema.DateTimeUtc),
  /** The KYC provider's verification shows in a dialog. */
  kycVerificationOpen: Schema.Boolean,
  /** The fee whose explanation is open, by its label. */
  feeTip: Schema.NullOr(Schema.String),
});

/** How often the presentation clock ticks: campaigns start and end. */
const clockInterval = "1 minute";

const trackedPages = {
  Enter: "stakeReview",
  Exit: "unstakeReview",
  Manage: "pendingActionReview",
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
    owner: WalletScopeSchema,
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
      onChange: onRichError((error) => ReviewMessage.FailedYield({ error })),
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
    preview: { _tag: "Idle" },
    conversion: { _tag: "Idle" },
    now: null,
    kycVerificationOpen: false,
    feeTip: null,
  }),
  update: ($, message) => {
    const yieldDto = Option.getOrNull(
      AsyncResult.value($.queries.opportunity ?? AsyncResult.initial())
    );
    const kyc = () =>
      yieldDto === null
        ? null
        : yieldKycGate({
            enabled: kycApplies($.props.flow, yieldDto),
            result: $.queries.kycStatus,
            yieldDto,
          });
    const preview = () =>
      $.evolve({ preview: { _tag: "Loading" } }).run(
        PreviewYieldAction.make({
          request: previewRequestOf($.props.flow),
          confidential:
            yieldDto === null
              ? null
              : confidentialPreparationOf($.props.flow, yieldDto),
        }).pipe(Command.map((outcome) => ReviewMessage.Previewed({ outcome })))
      );
    switch (message._tag) {
      case "Ticked":
        return $.evolve({ now: message.now });
      case "AllowedPreview": {
        if ($.model.preview._tag !== "Idle") return $.model;
        const preparation =
          yieldDto === null
            ? null
            : confidentialPreparationOf($.props.flow, yieldDto);
        return preparation === null || yieldDto === null
          ? preview()
          : preview()
              .evolve({ conversion: { _tag: "Loading" } })
              .run(
                PlanReviewConversion.make({
                  preparation,
                  ledger: $.props.ledger,
                  gasFeeToken: yieldDto.mechanics.gasFeeToken,
                }).pipe(
                  Command.map((plan) =>
                    ReviewMessage.PlannedConversion({ plan })
                  )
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
      case "PressedConfirm": {
        const gate = kyc();
        if (gate === null) return $.model;
        const decision = decideConfirm({
          kyc: gate,
          preview: $.model.preview,
          confidential:
            yieldDto !== null &&
            confidentialPreparationOf($.props.flow, yieldDto) !== null,
        });
        switch (decision._tag) {
          case "HandOff": {
            const { flow } = $.props;
            if (yieldDto === null) return $.model;
            const confirmed = $.emit(
              ReviewEvents.Confirmed({
                action: decision.action,
                preparation: confidentialPreparationOf(flow, yieldDto),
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
                  trackEvent("unstakeClicked", {
                    yieldId: flow.intake.request.yieldId,
                    ...(amount ? { amount } : {}),
                  })
                )
              : confirmed;
          }
          case "RetryPreview":
            return preview();
          case "Rejected":
            return $.model;
        }
        return $.model;
      }
      case "PressedTerms":
        return $.run(trackEvent("termsClicked"));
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
      case "FailedYield":
        return $.run(
          PresentReviewYieldError.make({
            error: message.error,
            args: { yieldId: $.props.flow.intake.request.yieldId },
          }).pipe(Command.asNoop)
        );
      case "PressedRetry":
        return $.run(
          RetryReviewYield.make({
            yieldId: $.props.flow.intake.request.yieldId,
          }).pipe(Command.asNoop)
        );
    }
  },
  subscriptions: ({ props, model, queries }) => {
    const yieldDto = Option.getOrNull(
      AsyncResult.value(queries.opportunity ?? AsyncResult.initial())
    );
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
      props.flow._tag === "Enter" &&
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
    if (yieldDto === null) {
      return PageContainer(h, { testId: "yield-review" }).children(
        AsyncResult.isFailure(opportunity) && !opportunity.waiting
          ? ErrorState(h, {
              title: t("shared.something_went_wrong"),
              action: {
                label: t("shared.retry"),
                onPress: ReviewMessage.PressedRetry(),
              },
              fill: true,
            })
          : ListSkeleton(h, {
              rows: 4,
              label: t("transaction_steps.page_title.review"),
            })
      );
    }
    const kyc = yieldKycGate({
      enabled: kycApplies(flow, yieldDto),
      result: h.queries.kycStatus,
      yieldDto,
    });
    const validators = (h.queries.validators ?? []).flatMap(({ result }) =>
      Option.getOrElse(AsyncResult.value(result), () => [])
    );
    const gasBalances = h.queries.gasBalances;
    const view = reviewView({
      flow,
      yieldDto,
      validators,
      provider: optionProvider(
        flow._tag === "Enter" ? flow.intake.selectedProviderOption : null,
        providers
      ),
      preview: model.preview,
      conversion: reviewConversion(
        confidentialPreparationOf(flow, yieldDto),
        model.conversion
      ),
      kyc,
      gasBalances:
        gasBalances === undefined
          ? []
          : Option.getOrNull(AsyncResult.value(gasBalances)),
      prices: Option.getOrNull(
        AsyncResult.value(h.queries.prices ?? AsyncResult.initial())
      ),
      campaign:
        flow._tag === "Enter"
          ? yieldCampaignView(
              loadedCampaignsByYield(campaigns),
              yieldDto.id,
              model.now
            )
          : null,
      hideGasFee: configuration.hideGasFee,
      locale: translator.language,
      t,
      tokenLogo: (token) => tokenLogo(configuration, token, { badge: "none" }),
    });
    const verification = view.kyc ? kycVerification(view.kyc.gate) : null;
    const gasWarning = Notice(h, {
      tone: "warning",
      body: t("review.gas_warning"),
    });
    return PageContainer(h, { testId: "yield-review" }).children(
      Stack(h, { gap: 24 }).children(
        ReviewSummary(h, {
          title: view.title,
          as: "h1",
          amount: view.amount,
          amountFiat: view.amountFiat ?? undefined,
          destination: view.destination,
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
        notice: view.gasWarning ? gasWarning : undefined,
      })
    );
  },
});

/** The Commands a Review runs besides its preview (`PreviewYieldAction`). */
export const reviewPageLayers = [
  CheckKycStatus.layer,
  OpenKycVerification.layer,
  PresentReviewYieldError.layer,
  RetryReviewYield.layer,
] as const;
