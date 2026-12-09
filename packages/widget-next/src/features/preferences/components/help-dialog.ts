import { Effect, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { formatCountryCode } from "#legacy/shared/lib/formatters.ts";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  Button,
  ExternalLink,
  Icon,
  InlineIcon,
  Modal,
  RichText,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { trackEvent } from "../../tracking/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { geoBlockNotice } from "../model/geo-block.ts";

const siteUrl = "https://yield.xyz/";
const faqUrl = "https://docs.yield.xyz/docs/faqs";
const xUrl = "https://x.com/yield_xyz";

const helpTopics = ["getInTouch", "whatIsStakeKit"] as const;

/** Where the API refused the user's region, as its geo block names it. */
const GeoBlock = Schema.Struct({
  countryCode: Schema.String,
  regionCode: Schema.String,
  tags: Schema.Array(Schema.String),
});

/** What the dialog shows: help on a topic, or the geo-block notice. */
export const HelpContent = Schema.Union([
  Schema.TaggedStruct("Help", { topic: Schema.Literals(helpTopics) }),
  Schema.TaggedStruct("GeoBlock", { geoBlock: GeoBlock }),
]);
export type HelpContent = typeof HelpContent.Type;

const HelpDialogMessage = UiSchema.TaggedEnum({
  /** The region's name arrived, or `null` when it has none. */
  ResolvedRegion: { name: Schema.NullOr(Schema.String) },
  RequestedClose: {},
});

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
      const { geoBlock } = content;
      const notice = geoBlockNotice(new Set(geoBlock.tags));
      // The place the copy names: the region under litigation, otherwise
      // the country.
      const place =
        notice.key === "pending_litigation"
          ? regionName
          : formatCountryCode({ language, countryCode: geoBlock.countryCode });
      const genericTitle = t("help_modals.geo_block.title");
      return {
        title:
          place === null || place === undefined || place === ""
            ? genericTitle
            : t("help_modals.geo_block.title_in", { place }),
        trackedTitle: genericTitle,
      };
    }
  }
};

/** The region code's subdivision name, from the lazily loaded ISO list. */
const regionName = (regionCode: string) =>
  Effect.tryPromise(() => import("../model/region-iso-3166-codes.ts")).pipe(
    Effect.map(({ countries }): string | null => {
      const regions: Readonly<
        Record<string, Readonly<{ subdivisionName: string }>>
      > = countries;
      return Object.hasOwn(regions, regionCode)
        ? (regions[regionCode]?.subdivisionName ?? null)
        : null;
    }),
    Effect.orElseSucceed(() => null)
  );

type H = Html.H<typeof HelpDialogMessage.Type>;

const linkAction = (
  h: H,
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

const geoBlockCopy = (
  h: H,
  translator: Translator,
  geoBlock: typeof GeoBlock.Type,
  region: string | null
) => {
  const { t, language } = translator;
  const notice = geoBlockNotice(new Set(geoBlock.tags));
  const text = t(`help_modals.geo_block.${notice.key}`, {
    countryName: formatCountryCode({
      language,
      countryCode: geoBlock.countryCode,
    }),
    nameOfRegion: region ?? "",
  });
  const link = (href: string) => (content: ReadonlyArray<unknown>) =>
    ExternalLink(h, {
      href,
      // RichText draws the tag's content; it is plain text here.
      label: content.filter((part) => typeof part === "string").join(""),
      newTabLabel: t("shared.opens_in_new_tab"),
    });
  return Text(h, { as: "p" }).children(
    ...RichText(h, {
      text,
      parts: Object.fromEntries(
        Object.entries(notice.links).map(([tag, href]) => [tag, link(href)])
      ),
    })
  );
};

/**
 * The help dialog (spec §2): what Yield.xyz is, where to get help, or why the
 * user's region is blocked, opened by its owner (`open`). Mounted open, it
 * records "Help modal opened" with its title, so an owner keys it by the
 * request that opened it. It asks its owner to close on Escape,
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
          trackEvent("helpModalOpened", { modal: $.props.trackedTitle })
        )
      : started;
  },
  update: {
    ResolvedRegion: ($, { name }) => $.evolve({ regionName: name }),
    RequestedClose: ($) => $.emit(HelpDialogEvents.Closed()),
  },
  subscriptions: ({ props }) =>
    props.content._tag === "GeoBlock" &&
    props.content.geoBlock.regionCode !== ""
      ? [
          Subscription.make(
            "region-name",
            props.content.geoBlock.regionCode,
            (regionCode) =>
              Stream.fromEffect(regionName(regionCode)).pipe(
                Stream.map((name) => HelpDialogMessage.ResolvedRegion({ name }))
              )
          ),
        ]
      : [],
  view: (h, { regionName: region }) => {
    const { translator } = h.reads.instance;
    const { t } = translator;
    const { content, open } = h.props;
    const { title } = helpTitles(translator, content, region);
    const close = HelpDialogMessage.RequestedClose();
    const slots = (() => {
      switch (content._tag) {
        case "GeoBlock":
          return {
            body: geoBlockCopy(h, translator, content.geoBlock, region),
            footer: Button(h, {
              label: t("help_modals.geo_block.dismiss"),
              variant: "secondary",
              size: "cta",
              onPress: close,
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
      props: {
        open,
        title,
        ...(description === undefined ? {} : { description }),
        closeLabel: t("help_modals.close"),
        initialFocus: "dialog",
      },
      onEmit: { RequestedClose: () => close, PressedBack: () => undefined },
      slots,
    });
  },
});
