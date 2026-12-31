import { DateTime, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { isYieldValidatorSelectionRequired } from "../../../domain/earn/yield.ts";
import { ProviderId } from "../../../domain/identity/identifiers.ts";
import {
  commandValidators,
  resolveActionValidators,
} from "../../../domain/yield-flow/action-validators.ts";
import { EnterReviewIntake } from "../../../domain/yield-flow/enter-review-intake.ts";
import {
  earningCampaigns,
  liveCampaignRate,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  ValidatorsAtAddresses,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import { Stack } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { EarnDetails, EarnDetailsProps } from "./earn-details.ts";
import {
  providerCard,
  providerCardItems,
  providerMetaLine,
  providerOptionCardItem,
} from "./provider-cards.ts";

const Msg = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  ChangedIntake: { preview: Schema.NullOr(EarnDetailsProps) },
});

/**
 * One details pane for the entry and its flow. Capture the matching selection
 * on the way into Review, before the entry owner can reset it. The flow's
 * own reads can refresh it but never substitute a different selection.
 */
export const EarnPaneDetails = Html.component({
  name: "EarnPaneDetails",
  props: Schema.Struct({
    entry: Schema.optionalKey(EarnDetailsProps),
    intake: Schema.NullOr(Schema.toType(EnterReviewIntake)),
  }),
  slots: ["providers"],
  model: Schema.Struct({
    now: Schema.NullOr(Schema.DateTimeUtc),
    preview: Schema.NullOr(EarnDetailsProps),
  }),
  message: Msg,
  reads: { instance: WidgetInstanceKey },
  queries: {
    opportunity: {
      query: YieldOpportunity,
      dropPrevious: true,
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
        const { addresses } = commandValidators(props.intake.request);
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
  init: () => ({ now: null, preview: null }),
  onPropsChange: ({ intake }, previous) => {
    if (intake === previous.intake) return undefined;
    const { entry } = previous;
    const preview =
      intake !== null && entry?.yieldDto?.id === intake.request.yieldId
        ? entry
        : null;
    return Msg.ChangedIntake({ preview });
  },
  update: {
    ChangedIntake: ($, { preview }) => $.evolve({ preview }),
    Ticked: ($, { now }) => $.evolve({ now }),
  },
  subscriptions: ({ props }) => [
    props.intake !== null &&
      Subscription.make(
        "presentation-clock",
        Stream.fromEffectSchedule(
          DateTime.now,
          Schedule.spaced("1 minute")
        ).pipe(Stream.map((now) => Msg.Ticked({ now })))
      ),
  ],
  view: (h, model) => {
    const { translator } = h.reads.instance;
    const { entry, intake } = h.props;
    if (entry !== undefined) {
      return EarnDetails(h, {
        key: "details",
        props: entry,
        slots: { providers: h.slots.providers },
      });
    }
    const providers = h.queries.providers ?? AsyncResult.initial(true);
    const campaigns = h.queries.campaigns ?? AsyncResult.initial(true);
    const refreshed =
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
    const yieldDto = refreshed ?? model.preview?.yieldDto ?? null;
    const lookups = h.queries.validators ?? [];
    // Opened on a link, there is nothing to show of them until they are read.
    const unread =
      model.preview === null &&
      lookups.some(({ result }) => AsyncResult.isInitial(result));
    const validators =
      intake === null || unread
        ? []
        : resolveActionValidators(commandValidators(intake.request), [
            ...lookups.flatMap(({ result }) =>
              Option.getOrElse(AsyncResult.value(result), () => [])
            ),
            ...(model.preview?.selectedValidators ?? []),
          ]);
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
        // The captured entry's key: the details it showed stay mounted.
        selectionKey:
          model.preview?.selectionKey ?? intake?.request.yieldId ?? "no-intake",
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
