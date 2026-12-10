import type { DateTime } from "effect";
import type { Html } from "effect/ui/html";

import type { SelectedValidators } from "../../../domain/earn/reward-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatAddress } from "../../../shared/lib/general.ts";
import {
  DetailList,
  DetailRow,
  Disclosure,
  ExternalLink,
  InfoTip,
  Stack,
  Text,
} from "../../../ui/index.ts";
import {
  tokenLogo,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import {
  getYieldContracts,
  getYieldFacts,
  type YieldFactId,
  type YieldFactValue as YieldFactValueModel,
} from "../../yield-presentation/index.ts";
import { YieldRiskRatingActions } from "./yield-risk.ts";

/**
 * Which of the section's info tips is open, by the fact it explains (the
 * risk rating's is `risk`), and what asks to open or close one.
 */
export type YieldFactTips<M> = Readonly<{
  open: string | null;
  onOpenChange: (id: YieldFactId, open: boolean) => M;
}>;

/** A yield fact's value: text, the risk rating with its explainer, or a link. */
export const YieldFactValue = <M>(
  h: Html.H<M>,
  {
    value,
    tips,
    translator,
  }: Readonly<{
    value: YieldFactValueModel;
    tips: YieldFactTips<M>;
    translator: Translator;
  }>
) => {
  if (typeof value === "string") return value;
  if (value._tag === "Risk") {
    return YieldRiskRatingActions(h, {
      risk: value.risk,
      tip: {
        open: tips.open === "risk",
        onOpenChange: (open) => tips.onOpenChange("risk", open),
      },
      translator,
    });
  }
  return ExternalLink(h, {
    href: value.href,
    label: value.label,
    newTabLabel: translator.t("shared.opens_in_new_tab"),
  });
};

/**
 * What a yield is, wherever it is shown: its description and documentation,
 * then its facts and its contracts, under one "About" its owner opens. A
 * page that already shows a fact elsewhere, such as a figure its summary
 * leads with, passes it in `omit` so no fact appears twice.
 */
export const YieldFactsSection = <M>(
  h: Html.H<M>,
  {
    now = null,
    omit = [],
    selectedValidators = null,
    yieldDto,
    open,
    onOpenChange,
    tips,
    configuration,
    translator,
  }: Readonly<{
    /** Presentation time: a batched vault's cooldown reads as its next batch. */
    now?: DateTime.Utc | null;
    omit?: ReadonlyArray<YieldFactId>;
    selectedValidators?: SelectedValidators | null;
    yieldDto: EarnYieldWithProvider;
    open: boolean;
    onOpenChange: (open: boolean) => M;
    tips: YieldFactTips<M>;
    /** The host's icon preferences, for the logos of the tokens facts name. */
    configuration: WidgetInstanceShare["configuration"];
    translator: Translator;
  }>
) => {
  const { t, language: locale } = translator;
  const facts = getYieldFacts({
    locale,
    now,
    selectedValidators,
    t,
    yieldDto,
  }).filter((fact) => !omit.includes(fact.id));
  const contracts = getYieldContracts(yieldDto, t);
  const { description, documentation } = yieldDto.metadata;

  return Disclosure(h, {
    key: "yield-facts",
    title: t("earn_details.about"),
    testId: "yield-facts",
    framed: true,
    open,
    onOpenChange,
    content: Stack(h, { gap: 16 }).children(
      (description || documentation) &&
        Stack(h, { gap: 4 }).children(
          description && Text(h, { tone: "muted" }).children(description),
          documentation &&
            ExternalLink(h, {
              href: documentation,
              label: t("earn_details.read_docs"),
              newTabLabel: t("shared.opens_in_new_tab"),
            })
        ),
      DetailList(h).children(
        ...facts.map((fact) => {
          const value = YieldFactValue(h, {
            value: fact.value,
            tips,
            translator,
          });
          return DetailRow(h, {
            label: fact.label,
            caption: fact.caption,
            logo:
              fact.token === undefined
                ? undefined
                : tokenLogo(configuration, fact.token, { badge: "none" }),
            value:
              fact.info === undefined
                ? value
                : Stack(h, {
                    as: "span",
                    direction: "row",
                    align: "center",
                    gap: 4,
                  }).children(
                    value,
                    InfoTip(h, {
                      key: `fact:${fact.id}`,
                      label: fact.info.label,
                      content: fact.info.text,
                      open: tips.open === fact.id,
                      onOpenChange: (next) => tips.onOpenChange(fact.id, next),
                    })
                  ),
          }).key(fact.id);
        }),
        ...contracts.map((contract) =>
          DetailRow(h, {
            label: contract.label,
            value: formatAddress(contract.address),
            copyable: {
              value: contract.address,
              label: t("position_details.copy_address", {
                label: contract.label,
              }),
              copiedLabel: t("position_details.copied"),
            },
          }).key(`${contract.label}-${contract.address}`)
        )
      )
    ),
  });
};
