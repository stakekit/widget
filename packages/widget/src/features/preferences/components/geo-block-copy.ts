import { Effect, Schema, Stream } from "effect";
import { Subscription, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatCountryCode } from "../../../shared/lib/formatters.ts";
import { ExternalLink, RichText } from "../../../ui/index.ts";
import type { WidgetInstanceShare } from "../../widget-instance/index.ts";
import { geoBlockNotice } from "../model/geo-block.ts";
import { regionName } from "../model/region-names.ts";

/** Where the API refused the user's region, as its geo block names it. */
export const GeoBlock = Schema.Struct({
  countryCode: Schema.NullOr(Schema.String),
  regionCode: Schema.NullOr(Schema.String),
  tags: Schema.Array(Schema.String),
});

export type GeoBlock = typeof GeoBlock.Type;

/** The instance's geo block as its copy takes it; null while none. */
export const geoBlockOf = (
  geoBlock: WidgetInstanceShare["geoBlock"]
): GeoBlock | null =>
  geoBlock === false
    ? null
    : {
        countryCode: geoBlock.countryCode,
        regionCode: geoBlock.regionCode,
        tags: [...geoBlock.tags],
      };

/** The region's name arrived, or `null` when it has none. */
export const ResolvedRegion = Schema.TaggedStruct("ResolvedRegion", {
  name: Schema.NullOr(Schema.String),
});

/** Looks up the name of the region a geo block gives the code of. */
export const regionNameSubscription = (geoBlock: GeoBlock | null) =>
  geoBlock !== null &&
  geoBlock.regionCode !== null &&
  Subscription.make("region-name", geoBlock.regionCode, (regionCode) =>
    Stream.fromEffect(
      regionName(regionCode).pipe(Effect.orElseSucceed(() => null))
    ).pipe(Stream.map((name) => ResolvedRegion.make({ name })))
  );

/**
 * The place a geo block's copy names: the region under litigation, otherwise
 * the country; null while or when it is unknown.
 */
const blockedPlace = (
  language: Translator["language"],
  { countryCode, tags }: GeoBlock,
  regionName: string | null
) => {
  if (geoBlockNotice(new Set(tags)).key === "pending_litigation") {
    return regionName;
  }
  return countryCode === null
    ? null
    : formatCountryCode({ language, countryCode });
};

/** The notice's title, which names the place once it is known. */
export const geoBlockTitle = (
  { t, language }: Translator,
  geoBlock: GeoBlock,
  regionName: string | null
) => {
  const place = blockedPlace(language, geoBlock, regionName);
  return place === null
    ? t("help_modals.geo_block.title")
    : t("help_modals.geo_block.title_in", { place });
};

/** The notice's text, with links to the sources it names. */
export const geoBlockBody = <M>(
  h: Html.H<M>,
  translator: Translator,
  geoBlock: GeoBlock,
  region: string | null
): ReadonlyArray<View.Content<M> | string> => {
  const { t, language } = translator;
  const place = blockedPlace(language, geoBlock, region);
  // Every notice names the place, so without one only the refusal is said.
  if (place === null) {
    return [t("help_modals.geo_block.unknown_place")];
  }
  const notice = geoBlockNotice(new Set(geoBlock.tags));
  const text = t(`help_modals.geo_block.${notice.key}`, {
    countryName: place,
    nameOfRegion: place,
  });
  const link = (href: string) => (content: ReadonlyArray<unknown>) =>
    ExternalLink(h, {
      href,
      // RichText draws the tag's content; it is plain text here.
      label: content.filter((part) => typeof part === "string").join(""),
      newTabLabel: t("shared.opens_in_new_tab"),
    });
  return RichText(h, {
    text,
    parts: Object.fromEntries(
      Object.entries(notice.links).map(([tag, href]) => [tag, link(href)])
    ),
  });
};
