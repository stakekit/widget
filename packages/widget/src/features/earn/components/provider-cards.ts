import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ExternalLink,
  IconButton,
  PickerTrigger,
  Stack,
  Text,
} from "../../../ui/index.ts";
import {
  formatCommission,
  formatProviderStatus,
  formatProviderTvl,
  formatProviderWebsite,
  formatProviderWebsiteHref,
} from "../../yield-presentation/index.ts";
import type { YieldSummaryProvider } from "../../yield-summary/index.ts";
import type { EarnProviderOption } from "../model/earn-selection/types.ts";

/** A provider or validator as its card shows it. */
export type ProviderCardItem = Readonly<{
  key: string;
  commission: YieldSummaryProvider["commission"];
  logo: string | undefined;
  name: string;
  preferred: boolean | undefined;
  stakedBalance: YieldSummaryProvider["stakedBalance"];
  status: YieldSummaryProvider["status"];
  validator: EarnValidator | undefined;
  website: string | undefined;
}>;

/** A provider option's card, or the placeholder naming the choice. */
export const providerOptionCardItem = (
  option: EarnProviderOption | null,
  placeholder: string
): ProviderCardItem => ({
  key: option?.value ?? placeholder,
  commission: undefined,
  logo: option?.provider?.logoURI ?? undefined,
  name: option?.provider?.name ?? option?.value ?? placeholder,
  preferred: undefined,
  stakedBalance: undefined,
  status: undefined,
  validator: undefined,
  website: option?.provider?.website ?? undefined,
});

/**
 * The cards of the chosen validators, each with its provider's details when
 * the summary has them; without validators, the yield's provider.
 */
export const providerCardItems = ({
  providers,
  validators,
  yieldDto,
}: Readonly<{
  providers: ReadonlyArray<YieldSummaryProvider>;
  validators: ReadonlyArray<EarnValidator>;
  yieldDto: EarnYieldWithProvider;
}>): ReadonlyArray<ProviderCardItem> => {
  if (validators.length > 0) {
    return validators.map((validator, index) => {
      const details = providers[index];
      return {
        key: validator.key,
        commission: details?.commission ?? validator.commission,
        logo: details?.logo ?? validator.logoURI,
        name: details?.name ?? validator.name ?? validator.address,
        preferred: details?.preferred ?? validator.preferred,
        stakedBalance: details?.stakedBalance ?? validator.tvl,
        status: details?.status ?? validator.status,
        validator,
        website: details?.website ?? validator.website,
      };
    });
  }
  const [details] = providers;
  return [
    {
      key: yieldDto.provider?.id ?? yieldDto.providerId ?? yieldDto.id,
      commission: details?.commission,
      logo: details?.logo ?? yieldDto.provider?.logoURI ?? undefined,
      name:
        details?.name ??
        yieldDto.provider?.name ??
        yieldDto.providerId ??
        yieldDto.metadata.name,
      preferred: details?.preferred,
      stakedBalance: details?.stakedBalance,
      status: details?.status,
      validator: undefined,
      website: details?.website ?? yieldDto.provider?.website ?? undefined,
    },
  ];
};

/** A validator's commission, stake and status, on one line. */
export const providerMetaLine = <M>(
  h: Html.H<M>,
  item: ProviderCardItem,
  tokenSymbol: string,
  { t, language: locale }: Translator
) => {
  const details = [
    formatCommission(item.commission, locale),
    formatProviderTvl(item.stakedBalance, tokenSymbol, locale),
    formatProviderStatus(item.status, t),
  ].filter((detail): detail is string => !!detail);
  return details.length === 0
    ? null
    : Text(h, { variant: "caption", tone: "muted" }).children(
        details.join(" • ")
      );
};

/**
 * A provider's or validator's card: its logo and name, a preferred badge,
 * what `meta` says of it, its website, and `action`, such as Change.
 */
export const providerCard = <M>(
  h: Html.H<M>,
  {
    item,
    meta,
    action,
    translator: { t },
  }: Readonly<{
    item: ProviderCardItem;
    meta: View.Input<M>;
    action: View.Input<M>;
    translator: Translator;
  }>
) =>
  Card(h, { padding: 12 })
    .key(item.key)
    .children(
      Stack(h, { gap: 8 }).children(
        Stack(h, { direction: "row", align: "center", gap: 12 }).children(
          Avatar(h, {
            key: `provider:${item.key}`,
            src: item.logo,
            fallback: item.name,
            shape: item.validator ? "square" : "round",
          }),
          Stack(h, { gap: 2, grow: true }).children(
            // The name keeps priority: below `sm` the badge shrinks to its icon.
            Stack(h, { direction: "row", align: "center", gap: 6 }).children(
              Text(h, { weight: "semibold", truncate: true }).children(
                item.name
              ),
              item.preferred === true &&
                Badge(h, {
                  label: t("details.validators_preferred"),
                  tone: "accent",
                  icon: "PreferredIcon",
                  collapse: "belowSm",
                })
            ),
            meta
          ),
          action
        ),
        item.website &&
          Text(h, { variant: "caption" }).children(
            ExternalLink(h, {
              href: formatProviderWebsiteHref(item.website),
              label: formatProviderWebsite(item.website),
              newTabLabel: t("shared.opens_in_new_tab"),
            })
          )
      )
    );

/**
 * The chosen validators' cards with what changes them: each removable while
 * several are chosen, or a Change control for one; with several to choose,
 * a control to manage them.
 */
export const validatorCards = <M>(
  h: Html.H<M>,
  {
    items,
    multiSelect,
    tokenSymbol,
    onOpen,
    onRemove,
    translator,
  }: Readonly<{
    items: ReadonlyArray<ProviderCardItem>;
    multiSelect: boolean;
    tokenSymbol: string;
    onOpen: M;
    onRemove: (validator: EarnValidator) => M;
    translator: Translator;
  }>
) => {
  const { t } = translator;
  const actionOf = (item: ProviderCardItem) => {
    if (multiSelect && items.length > 1 && item.validator) {
      return IconButton(h, {
        icon: "XIcon",
        label: t("details.validators_remove", { name: item.name }),
        onPress: onRemove(item.validator),
      });
    }
    if (multiSelect) return null;
    return PickerTrigger(h, {
      label: t("shared.change"),
      pickerKey: "validator-sheet",
      onPress: onOpen,
    });
  };
  return Stack(h, { gap: 8 }).children(
    ...items.map((item) =>
      providerCard(h, {
        item,
        meta: providerMetaLine(h, item, tokenSymbol, translator),
        action: actionOf(item),
        translator,
      })
    ),
    multiSelect &&
      Button(h, {
        label: t("shared.manage_validators"),
        pickerKey: "validator-sheet",
        variant: "secondary",
        size: "sm",
        iconStart: "PlusIcon",
        onPress: onOpen,
      })
  );
};
