import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { EmptyState } from "../../../ui/index.ts";
import { trackPage } from "../../tracking/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  GeoBlock,
  geoBlockBody,
  geoBlockTitle,
  regionNameSubscription,
  ResolvedRegion,
} from "./geo-block-copy.ts";

/**
 * A tab's page, or, once `blocked`, the geo-block notice's title and body in
 * its place: without a wallet the page would wait for one for good. A page
 * drawn first reported its own page view; one never drawn has it reported
 * here.
 */
export const RegionGate = Html.component({
  name: "RegionGate",
  props: Schema.Struct({
    /** The block that left the Widget without a wallet; null without one. */
    blocked: Schema.NullOr(GeoBlock),
    page: Schema.Literals(["Earn", "Positions", "Activity", "Borrow"]),
  }),
  slots: ["page"],
  model: Schema.Struct({
    regionName: Schema.NullOr(Schema.String),
    neverDrawn: Schema.Boolean,
  }),
  message: ResolvedRegion,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: ($) => ({ regionName: null, neverDrawn: $.props.blocked !== null }),
  update: ($, { name }) => $.evolve({ regionName: name }),
  subscriptions: ({ props, model }) => [
    props.blocked !== null && model.neverDrawn && trackPage(props.page),
    regionNameSubscription(props.blocked),
  ],
  view: (h, { regionName }) => {
    const { translator } = h.reads.instance;
    const { blocked } = h.props;
    if (blocked === null) return h.slots.page;
    return EmptyState(h, {
      testId: "region-unavailable",
      icon: "InfoIcon",
      size: "lg",
      fill: true,
      as: "h2",
      title: geoBlockTitle(translator, blocked, regionName),
      body: geoBlockBody(h, translator, blocked, regionName),
    });
  },
});
