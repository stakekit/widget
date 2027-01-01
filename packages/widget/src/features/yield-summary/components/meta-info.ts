import type { DateTime } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  ExternalLink,
  type FixedIconName,
  Icon,
  RichText,
  Skeleton,
  Stack,
  Text,
} from "../../../ui/index.ts";
import {
  emptyYieldMetaInfo,
  getYieldMetaInfo,
  type YieldMetaInfo,
  type YieldMetaLinkedCopy,
} from "../model/yield-meta-info.ts";

/** A note of the list: its copy and the icon before it. */
export type MetaInfoNote<M> = Readonly<{
  text: View.Input<M>;
  icon: FixedIconName;
}>;

/** Copy whose `link0` slot reads "Learn more" and links to `href`. */
const linkedCopy = <M>(
  h: Html.H<M>,
  { t }: Translator,
  copy: YieldMetaLinkedCopy
) =>
  RichText(h, {
    text: t(copy.i18nKey),
    parts: {
      link0: () =>
        ExternalLink(h, {
          href: copy.href,
          label: t("shared.learn_more"),
          newTabLabel: t("shared.opens_in_new_tab"),
        }),
    },
  });

/** Meta info already projected, as a list of notes after the caller's own. */
export const MetaInfoNotes = <M>(
  h: Html.H<M>,
  {
    info,
    notes = [],
    textSize,
    translator,
  }: Readonly<{
    info: YieldMetaInfo;
    notes?: ReadonlyArray<MetaInfoNote<M>>;
    /** `small` sets the notes in the caption role. */
    textSize?: "small" | "medium" | undefined;
    translator: Translator;
  }>
) => {
  const items = [
    ...notes,
    ...([
      { text: info.description, icon: "ArrowsLeftRightIcon" },
      { text: info.earnPeriod, icon: "HistoryIcon" },
      { text: info.earnRewards, icon: "GiftIcon" },
      { text: info.lockupPeriod, icon: "InfoIcon" },
      { text: info.withdrawal, icon: "InfoIcon" },
      { text: info.extra, icon: "InfoIcon" },
      {
        text:
          info.confidentialIncentives &&
          linkedCopy(h, translator, info.confidentialIncentives),
        icon: "InfoIcon",
      },
    ] satisfies ReadonlyArray<MetaInfoNote<M>>),
  ].filter((item) => !!item.text);
  return Stack(h, { as: "footer", gap: 12 }).children(
    ...items.map((item, index) =>
      Stack(h, { direction: "row", align: "center", gap: 16 })
        .key(`note-${index}`)
        .children(
          Icon(h, { name: item.icon, size: "sm", tone: "muted" }),
          Text(h, {
            variant: textSize === "small" ? "caption" : "body",
            tone: "muted",
          }).children(item.text)
        )
    )
  );
};

/**
 * What entering the yield means for its holder, as a list of notes: how it
 * is described, when it earns, how rewards arrive and when it can be
 * withdrawn, after the caller's `notes`, such as its campaign's.
 */
export const MetaInfo = <M>(
  h: Html.H<M>,
  {
    loading = false,
    now,
    notes = [],
    selectedStake,
    selectedToken,
    selectedValidators,
    textSize,
    translator,
  }: Readonly<{
    loading?: boolean;
    /** The presentation clock: a vault's batch notes name the next batch. */
    now: DateTime.Utc | null;
    notes?: ReadonlyArray<MetaInfoNote<M>>;
    selectedStake: EarnYieldWithProvider | null;
    selectedToken: Token | null;
    selectedValidators: ReadonlyArray<EarnValidator>;
    /** `small` sets the notes in the caption role. */
    textSize?: "small" | "medium" | undefined;
    translator: Translator;
  }>
) => {
  if (loading) {
    return Stack(h, { gap: 12 })
      .attr("aria-busy", "true")
      .children(
        Skeleton(h, { shape: "line" }),
        Skeleton(h, { shape: "line", width: "threeQuarters" }),
        Skeleton(h, { shape: "line", width: "half" })
      );
  }
  const info =
    selectedStake && selectedToken
      ? getYieldMetaInfo({
          now,
          t: translator.t,
          token: selectedToken,
          validators: selectedValidators,
          yieldDto: selectedStake,
        })
      : emptyYieldMetaInfo;
  return MetaInfoNotes(h, { info, notes, textSize, translator });
};
