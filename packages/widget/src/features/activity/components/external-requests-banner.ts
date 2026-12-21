/**
 * The count of the wallet's External Requests, over the shell's tab pages:
 * those the host still holds and those ready to continue. Viewing them
 * opens Activity's Pending filter. Nothing shows while there are none, or
 * while that filter already shows them.
 */
import { Schema } from "effect";
import { Command, Route, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { Box, Button, Notice } from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { countExternalRequests } from "../model/external-requests.ts";
import {
  ActivityFilterKey,
  SelectedActivityFilter,
} from "./activity-filter-key.ts";
import {
  ExternalRequestsSnapshotSchema,
  externalRequestsSubscription,
} from "./external-requests-source.ts";

const navigation = Router.navigable(
  Route.union({ Activity: yieldRoutes.Activity })
);

const Msg = UiSchema.TaggedEnum({
  ChangedExternalRequests: {
    snapshot: ExternalRequestsSnapshotSchema,
    now: Schema.DateTimeUtc,
  },
  PressedView: {},
});

export const ExternalRequestsBanner = Html.component({
  name: "ExternalRequestsBanner",
  props: Schema.Struct({
    /** The Activity tab shows, where the Pending filter may already show. */
    onActivity: Schema.Boolean,
  }),
  model: Schema.Struct({
    now: Schema.NullOr(Schema.DateTimeUtc),
    external: Schema.NullOr(ExternalRequestsSnapshotSchema),
  }),
  message: Msg,
  reads: { instance: WidgetInstanceKey, filter: ActivityFilterKey },
}).make({
  init: () => ({ now: null, external: null }),
  update: {
    ChangedExternalRequests: ($, { snapshot, now }) =>
      $.evolve({ external: snapshot, now }),
    PressedView: ($) =>
      $.send(
        ActivityFilterKey,
        SelectedActivityFilter.make({ filter: "pending" })
      ).run(navigation.Activity.push().pipe(Command.asNoop)),
  },
  subscriptions: () => [
    externalRequestsSubscription((snapshot, now) =>
      Msg.ChangedExternalRequests({ snapshot, now })
    ),
  ],
  view: (h, { external, now }) => {
    const { t } = h.reads.instance.translator;
    // It shows nothing, as a component must still render a node.
    const none = () => Box(h);
    if (external === null || now === null) return none();
    if (h.props.onActivity && h.reads.filter === "pending") return none();
    const { pending, ready, total } = countExternalRequests(external, now);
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
