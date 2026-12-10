import { DateTime, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { EarnValidator } from "../../../../domain/earn/validator.ts";
import { isYieldValidatorSelectionRequired } from "../../../../domain/earn/yield.ts";
import { ProviderId } from "../../../../domain/identity/identifiers.ts";
import { EnterReviewIntake } from "../../../../domain/yield-flow/enter-review-intake.ts";
import {
  earningCampaigns,
  liveCampaignRate,
  ProjectCampaigns,
} from "../../../../queries/project-campaigns/project-campaigns.ts";
import {
  ValidatorsAtAddresses,
  validatorsAtAddressesArgs,
} from "../../../../queries/validator-directory/validator-directory.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../../queries/yield-provider/yield-provider.ts";
import { Stack } from "../../../../ui/index.ts";
import { WidgetInstanceKey } from "../../../widget-instance/index.ts";
import { EarnDetails } from "../earn-details.ts";
import {
  providerCard,
  providerCardItems,
  providerMetaLine,
  providerOptionCardItem,
} from "../provider-cards.ts";

const EarnFlowDetailsMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
});

/** The validators an entry's request names. */
const requestValidators = (intake: EnterReviewIntake) => {
  const args = intake.request.arguments;
  return [
    ...(args?.validatorAddress ? [args.validatorAddress] : []),
    ...(args?.validatorAddresses ?? []),
  ];
};

/**
 * Beside a started Earn flow, the details of what it executes against: the
 * Yield, provider option and validators its intake names, read for
 * themselves. It never follows the Earn form's live selection, and nothing
 * here can change them. Before an intake (a reload of the flow) it shows
 * none.
 */
export const EarnFlowDetails = Html.component({
  name: "EarnFlowDetails",
  props: Schema.Struct({
    intake: Schema.NullOr(Schema.toType(EnterReviewIntake)),
  }),
  model: Schema.Struct({ now: Schema.NullOr(Schema.DateTimeUtc) }),
  message: EarnFlowDetailsMessage,
  reads: { instance: WidgetInstanceKey },
  queries: {
    opportunity: {
      query: YieldOpportunity,
      args: ({ props }) =>
        props.intake === null
          ? undefined
          : { yieldId: props.intake.request.yieldId },
    },
    providers: { query: YieldProviders, args: () => ({}) },
    campaigns: { query: ProjectCampaigns, args: () => ({}) },
    validators: {
      queryMany: ValidatorsAtAddresses,
      args: ({ props }) => {
        if (props.intake === null) return [];
        const addresses = requestValidators(props.intake);
        return addresses.length === 0
          ? []
          : validatorsAtAddressesArgs({
              addresses,
              status: null,
              yieldId: props.intake.request.yieldId,
            });
      },
    },
  },
}).make({
  init: () => ({ now: null }),
  update: { Ticked: ($, { now }) => $.evolve({ now }) },
  subscriptions: () => [
    Subscription.make(
      "presentation-clock",
      Stream.fromEffectSchedule(DateTime.now, Schedule.spaced("1 minute")).pipe(
        Stream.map((now) => EarnFlowDetailsMessage.Ticked({ now }))
      )
    ),
  ],
  view: (h, model) => {
    const { translator } = h.reads.instance;
    const { intake } = h.props;
    const providers = h.queries.providers ?? AsyncResult.initial(true);
    const campaigns = h.queries.campaigns ?? AsyncResult.initial(true);
    const yieldDto =
      intake === null
        ? null
        : Option.getOrNull(
            AsyncResult.value(
              enrichedYieldOpportunity(
                h.queries.opportunity ?? AsyncResult.initial(true),
                providers,
                liveCampaignRate(
                  model.now === null
                    ? new Map()
                    : earningCampaigns(campaigns, model.now)
                )
              )
            )
          );
    const validators: ReadonlyArray<EarnValidator> = (
      h.queries.validators ?? []
    ).flatMap(({ result }) =>
      Option.getOrElse(
        AsyncResult.value(result),
        (): ReadonlyArray<EarnValidator> => []
      )
    );
    const option = intake?.selectedProviderOption ?? null;
    const optionProvider =
      option === null
        ? null
        : Option.getOrNull(
            Option.flatMapNullishOr(AsyncResult.value(providers), (byId) =>
              byId.get(ProviderId.make(option))
            )
          );
    return EarnDetails(h, {
      key: "details",
      props: {
        yieldDto,
        selectedValidators: validators,
        loading: intake !== null && yieldDto === null,
      },
      slots: {
        providers:
          yieldDto &&
          Stack(h, { gap: 8 }).children(
            option !== null &&
              providerCard(h, {
                item: providerOptionCardItem(
                  { value: option, provider: optionProvider },
                  translator.t("details.provider_search_title")
                ),
                meta: null,
                action: null,
                translator,
              }),
            // What the flow captured executes, whatever the live Yield now
            // says about choosing validators.
            (validators.length > 0 ||
              isYieldValidatorSelectionRequired(yieldDto)) &&
              Stack(h, { gap: 8 }).children(
                ...providerCardItems({
                  providers: [],
                  validators,
                  yieldDto,
                }).map((item) =>
                  providerCard(h, {
                    item,
                    meta: providerMetaLine(
                      h,
                      item,
                      yieldDto.token.symbol,
                      translator
                    ),
                    action: null,
                    translator,
                  })
                )
              )
          ),
      },
    });
  },
});
