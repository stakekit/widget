import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  Button,
  ExternalLink,
  Icon,
  InlineIcon,
  Modal,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { trackEvent } from "../../tracking/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  GeoBlock,
  geoBlockBody,
  geoBlockTitle,
  regionNameSubscription,
  ResolvedRegion,
} from "./geo-block-copy.ts";

const siteUrl = "https://yield.xyz/";
const faqUrl = "https://docs.yield.xyz/docs/faqs";
const xUrl = "https://x.com/yield_xyz";

const helpTopics = ["getInTouch", "whatIsStakeKit"] as const;

/** What the dialog shows: help on a topic, or the geo-block notice. */
export const HelpContent = Schema.Union([
  Schema.TaggedStruct("Help", { topic: Schema.Literals(helpTopics) }),
  Schema.TaggedStruct("GeoBlock", { geoBlock: GeoBlock }),
]);
export type HelpContent = typeof HelpContent.Type;

const RequestedClose = Schema.TaggedStruct("RequestedClose", {});
const Opened = Schema.TaggedStruct("Opened", {});
const HelpDialogMessage = Schema.Union([
  ResolvedRegion,
  RequestedClose,
  Opened,
]);

const HelpDialogEvents = UiSchema.TaggedEnum({
  /** The user closed it; its owner closes it. */
  Closed: {},
});

/** The help dialog's title, and the one analytics records for it. */
export const helpTitles = (
  { t, language }: Translator,
  content: HelpContent,
  regionName: string | null
): Readonly<{ title: string; trackedTitle: string }> => {
  switch (content._tag) {
    case "Help": {
      const title =
        content.topic === "getInTouch"
          ? t("help_modals.get_in_touch.title")
          : t("help_modals.what_is_stakekit.title");
      return { title, trackedTitle: title };
    }
    case "GeoBlock": {
      return {
        title: geoBlockTitle({ t, language }, content.geoBlock, regionName),
        trackedTitle: t("help_modals.geo_block.title"),
      };
    }
  }
};

const linkAction = <M>(
  h: Html.H<M>,
  t: Translator["t"],
  href: string,
  label: string,
  variant: "primary" | "secondary"
) =>
  ExternalLink(h, {
    href,
    label,
    newTabLabel: t("shared.opens_in_new_tab"),
    button: { variant, size: "cta" },
  });

/**
 * The help dialog as `HelpDialog` draws it, from the copy it is given: where
 * no Widget Instance shares its own, the root draws it itself.
 */
export const helpModal = <M>(
  h: Html.H<M>,
  {
    key,
    translator,
    content,
    region,
    open,
    onClose,
  }: Readonly<{
    key?: string;
    translator: Translator;
    content: HelpContent;
    /** The name of the region a geo block names, once known. */
    region: string | null;
    open: boolean;
    onClose: M;
  }>
) => {
  const { t } = translator;
  const { title } = helpTitles(translator, content, region);
  const slots = (() => {
    switch (content._tag) {
      case "GeoBlock":
        return {
          body: Text(h, { as: "p" }).children(
            geoBlockBody(h, translator, content.geoBlock, region)
          ),
          footer: Button(h, {
            label: t("help_modals.geo_block.dismiss"),
            variant: "secondary",
            size: "cta",
            onPress: onClose,
          }),
        };
      case "Help":
        return content.topic === "getInTouch"
          ? {
              footer: Stack(h, { gap: 8 }).children(
                linkAction(h, t, faqUrl, t("help_modals.faq"), "primary"),
                linkAction(
                  h,
                  t,
                  xUrl,
                  t("help_modals.get_in_touch.button"),
                  "secondary"
                )
              ),
            }
          : {
              // Facts that each carry an icon keep the icons in a column.
              body: Stack(h, { as: "ul", gap: 8 }).children(
                ...(["yields", "custody", "flow"] as const).map((point) =>
                  Stack(h, { as: "li", direction: "row" })
                    .key(point)
                    .children(
                      InlineIcon(h, { variant: "body", gap: 8 }).children(
                        Icon(h, { name: "CheckIcon", size: "sm" })
                      ),
                      Text(h).children(
                        t(`help_modals.what_is_stakekit.points.${point}`)
                      )
                    )
                )
              ),
              footer: Stack(h, { gap: 8 }).children(
                linkAction(
                  h,
                  t,
                  siteUrl,
                  t("help_modals.what_is_stakekit.visit"),
                  "primary"
                ),
                linkAction(h, t, faqUrl, t("help_modals.faq"), "secondary")
              ),
            };
    }
  })();
  const description = (() => {
    if (content._tag === "GeoBlock") return undefined;
    return content.topic === "getInTouch"
      ? t("help_modals.get_in_touch.description")
      : t("help_modals.what_is_stakekit.description");
  })();
  return Modal(h, {
    ...(key === undefined ? {} : { key }),
    props: {
      open,
      title,
      ...(description === undefined ? {} : { description }),
      closeLabel: t("help_modals.close"),
      initialFocus: "dialog",
    },
    onEmit: { RequestedClose: () => onClose, PressedBack: () => undefined },
    slots,
  });
};

/**
 * The help dialog (spec §2): what Yield.xyz is, where to get help, or why the
 * user's region is blocked, opened by its owner (`open`). Each time it opens,
 * or mounts open, it records "Help modal opened" with its title, so an owner
 * keys it by the request that opened it. It asks its owner to close on Escape,
 * the close button or "Got it".
 */
export const HelpDialog = Html.component({
  name: "HelpDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    content: HelpContent,
    /** The title analytics records as it opens (`helpTitles`). */
    trackedTitle: Schema.String,
  }),
  model: Schema.Struct({ regionName: Schema.NullOr(Schema.String) }),
  message: HelpDialogMessage,
  events: HelpDialogEvents,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: ($) => {
    const started = $.set({ regionName: null });
    return $.props.open
      ? started.run(
          trackEvent("Help modal opened", { modal: $.props.trackedTitle })
        )
      : started;
  },
  onPropsChange: ({ open }, previous) =>
    open && !previous.open ? Opened.make({}) : undefined,
  update: {
    ResolvedRegion: ($, { name }) => $.evolve({ regionName: name }),
    RequestedClose: ($) => $.emit(HelpDialogEvents.Closed()),
    Opened: ($) =>
      $.run(trackEvent("Help modal opened", { modal: $.props.trackedTitle })),
  },
  subscriptions: ({ props }) =>
    props.content._tag === "GeoBlock"
      ? [regionNameSubscription(props.content.geoBlock)]
      : [],
  view: (h, { regionName }) =>
    helpModal(h, {
      translator: h.reads.instance.translator,
      content: h.props.content,
      region: regionName,
      open: h.props.open,
      onClose: RequestedClose.make({}),
    }),
});
