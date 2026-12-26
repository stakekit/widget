/**
 * The count of the wallet's External Requests, over the shell's tab pages:
 * those the host still holds and those ready to continue. Viewing them
 * opens Activity's Pending filter. Nothing shows while there are none, or
 * while that filter already shows them.
 */
import { DateTime, Schedule, Schema, Stream } from "effect";
import { Command, Route, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { Box, Button, Notice } from "../../../ui/index.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { countExternalRequests } from "../model/external-requests.ts";
import { ActivityFilterKey } from "./activity-filter-key.ts";
import { type SourceReads, walletScope } from "./activity-source.ts";
import {
  pendingExternalOf,
  pendingExternalQuery,
} from "./external-requests-source.ts";

const navigation = Router.navigable(
  Route.union({ Activity: yieldRoutes.Activity })
);

/** How often the presentation clock ticks: a wait to continue runs out. */
const clockInterval = "1 minute";

const Msg = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  PressedView: {},
});

export const ExternalRequestsBanner = Html.component({
  name: "ExternalRequestsBanner",
  props: Schema.Struct({
    /** The Activity tab shows, where the Pending filter may already show. */
    onActivity: Schema.Boolean,
  }),
  model: Schema.Struct({
    /** The presentation clock; null until it first ticked. */
    now: Schema.NullOr(Schema.DateTimeUtc),
  }),
  message: Msg,
  reads: {
    wallet: WalletKey,
    instance: WidgetInstanceKey,
    filter: ActivityFilterKey,
  },
  queries: {
    external: pendingExternalQuery(({ reads }: SourceReads) =>
      walletScope(reads.wallet)
    ),
  },
}).make({
  init: () => ({ now: null }),
  update: {
    Ticked: ($, { now }) => $.evolve({ now }),
    // Steps may ask before leaving, so the route carries the filter.
    PressedView: ($) =>
      $.run(
        navigation.Activity.push({ search: { filter: "pending" } }).pipe(
          Command.asNoop
        )
      ),
  },
  subscriptions: () => [
    Subscription.make("clock", clockInterval, (interval) =>
      Stream.fromEffectSchedule(DateTime.now, Schedule.spaced(interval)).pipe(
        Stream.map((now) => Msg.Ticked({ now }))
      )
    ),
  ],
  view: (h, { now }) => {
    const { t } = h.reads.instance.translator;
    // It shows nothing, as a component must still render a node.
    const none = () => Box(h);
    const external = pendingExternalOf(h.queries.external);
    const owner = walletScope(h.reads.wallet);
    if (external === null || owner === null || now === null) return none();
    if (h.props.onActivity && h.reads.filter === "pending") return none();
    const { pending, ready, total } = countExternalRequests(
      external,
      owner,
      now
    );
    if (total === 0) return none();
    return Notice(h, {
      tone: "info",
      testId: "external-requests-banner",
      title: t("activity.external.banner_title", { count: total }),
      body: [
        pending > 0 &&
          t("activity.external.banner_pending", { count: pending }),
        ready > 0 && t("activity.external.banner_ready", { count: ready }),
      ]
        .filter((part) => part !== false)
        .join(" · "),
      actions: [
        Button(h, {
          size: "sm",
          label: t("activity.external.banner_view"),
          onPress: Msg.PressedView(),
        }),
      ],
    });
  },
});
