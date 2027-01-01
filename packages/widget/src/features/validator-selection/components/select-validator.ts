import type { Html } from "effect/ui/html";

import type { EligibleValidator } from "../../../domain/earn/validator-policy.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { getRewardTypeFormatted } from "../../../shared/lib/formatters.ts";
import { formatRewardRatePercent } from "../../../shared/lib/number-format.ts";
import { Button, Notice, SelectSheet } from "../../../ui/index.ts";
import { getValidatorMetaInfo } from "../../yield-entry/index.ts";

/** A button under the validator list, such as confirming several choices. */
type SelectValidatorAction<M> = Readonly<{
  label: string;
  onPress: NoInfer<M>;
  onIntent?: NoInfer<M> | undefined;
  disabled?: boolean;
  loading?: boolean;
}>;

/** A validator as a select sheet option, with its facts. */
const validatorOption = (
  { language: locale, t }: Translator,
  selectedStake: EarnYieldWithProvider,
  validator: EarnValidator
) => {
  const rateType = getRewardTypeFormatted(validator.rewardRate?.rateType);
  const meta = getValidatorMetaInfo(
    {
      address: validator.address,
      commission: validator.commission,
      stakedBalance: validator.tvl,
      votingPower: validator.votingPower,
      nominatorCount: validator.nominatorCount,
      subnetName: validator.subnet?.name,
      marketCap: validator.subnet?.tvl,
      tokenSymbol: validator.subnet?.tokenSymbol,
      rewardRate: undefined,
      rewardType: undefined,
      stakedBalanceToken: selectedStake.token,
      website: undefined,
    },
    t,
    locale
  );
  const details = Object.values(meta).flatMap((entry) => {
    if (!entry) return [];
    const detail = { label: entry.title, value: entry.val };
    return entry.copyValue === undefined
      ? [detail]
      : [
          {
            ...detail,
            copy: {
              value: entry.copyValue,
              label: t("position_details.copy_address", { label: entry.title }),
              copiedLabel: t("position_details.copied"),
            },
          },
        ];
  });
  const statusBadge = (() => {
    if (validator.status === "jailed") {
      return {
        label: t("details.validators_jailed"),
        tone: "warning",
      } as const;
    }
    if (validator.status && validator.status !== "active") {
      return {
        label: t("details.validators_inactive"),
        tone: "warning",
      } as const;
    }
    return null;
  })();
  const name = validator.name ?? validator.address;
  return {
    id: validator.key,
    testId: validator.key,
    title: name,
    value: formatRewardRatePercent(validator.rewardRate?.total, locale),
    subvalue: rateType || undefined,
    logo: { name, shape: "square" as const, src: validator.logoURI },
    // Preferred validators sit under their own "Preferred" header, so only a
    // status worth noticing marks a row.
    badges: statusBadge ? [statusBadge] : [],
    details,
  };
};

/**
 * The validators of a yield to choose from, preferred ones first. Validators
 * past the preferred ones show after "View all" (`viewMore`, which the
 * caller keeps and resets as the sheet closes), then load page by page. With
 * `multiSelect` each choice toggles one and the caller keeps the sheet open.
 */
export const SelectValidator = <M>(
  h: Html.H<M>,
  {
    key = "select-validator",
    open,
    onClose,
    loading = false,
    selectedValidators,
    onSelect,
    viewMore,
    onViewMore,
    onLoadMore,
    onRetry,
    hasMore = false,
    loadingMore = false,
    validators: eligible,
    kept = [],
    multiSelect,
    selectedStake,
    confirm,
    search,
    translator,
  }: Readonly<{
    key?: string;
    open: boolean;
    onClose: NoInfer<M>;
    loading?: boolean;
    selectedValidators: ReadonlyArray<string>;
    /** Sent with the chosen validator's key. */
    onSelect: (key: string) => M;
    /** Whether the user asked to see every validator. */
    viewMore: boolean;
    onViewMore: NoInfer<M>;
    onLoadMore?: NoInfer<M> | undefined;
    /** Set when validators failed to load: reads them again. */
    onRetry?: NoInfer<M> | undefined;
    hasMore?: boolean;
    loadingMore?: boolean;
    validators: ReadonlyArray<EligibleValidator>;
    /**
     * Validators already chosen that are not among the eligible ones, listed
     * first so they can be dropped.
     */
    kept?: ReadonlyArray<EarnValidator>;
    selectedStake: EarnYieldWithProvider;
    multiSelect: boolean;
    /** Confirms several choices, under the list. */
    confirm?: SelectValidatorAction<M> | undefined;
    search?:
      | Readonly<{ value: string; onChange: (value: string) => M }>
      | undefined;
    translator: Translator;
  }>
) => {
  const { t } = translator;
  const hasRequestedMore = viewMore || !!search?.value;
  const showsOthers = multiSelect || hasRequestedMore;
  const validators = [...kept, ...eligible];
  const preferred = validators.filter((validator) => validator.preferred);
  const others = validators.filter((validator) => !validator.preferred);
  const otherGroup = (items: ReadonlyArray<EarnValidator>) => ({
    key: "other",
    label: t("details.validators_other"),
    items,
  });
  // Without preferred validators every validator shows.
  const groups = preferred.length
    ? [
        {
          key: "preferred",
          label: t("details.validators_preferred"),
          items: preferred,
        },
        ...(showsOthers ? [otherGroup(others)] : []),
      ]
    : [otherGroup(validators)];
  const hiddenOthers =
    !showsOthers && preferred.length > 0 && others.length > 0;
  const canViewMore = !hasRequestedMore && (hasMore || hiddenOthers);
  const loadsPages = hasRequestedMore && onLoadMore !== undefined;
  const title = t("details.validator_search_title", {
    count: multiSelect ? 2 : 1,
  });
  const footer = [
    ...(canViewMore
      ? [{ label: t("details.validators_view_all"), onPress: onViewMore }]
      : []),
    ...(confirm ? [{ ...confirm, variant: "primary" as const }] : []),
  ];
  const failed = onRetry !== undefined && !loading;
  return SelectSheet(h, {
    key,
    title,
    closeLabel: t("shared.close"),
    listLabel: title,
    open,
    onClose,
    groups: groups
      .filter((group) => group.items.length > 0)
      .map((group) => ({
        key: group.key,
        label: group.label,
        options: group.items.map((validator) =>
          validatorOption(translator, selectedStake, validator)
        ),
      })),
    ...(multiSelect
      ? { multiple: { selectedIds: selectedValidators } }
      : { selectedId: selectedValidators[0] }),
    onSelect,
    search:
      search === undefined
        ? undefined
        : {
            value: search.value,
            onChange: search.onChange,
            label: t("positions.search_for_validators"),
            placeholder: t("positions.search_for_validators"),
            clearLabel: t("shared.clear_search"),
          },
    empty:
      canViewMore && validators.length === 0
        ? undefined
        : {
            title: search?.value.trim().length
              ? t("details.validators_no_results")
              : t("details.validators_empty"),
          },
    ...(failed && validators.length > 0
      ? {
          notice: Notice(h, {
            tone: "warning",
            role: "alert",
            body: t("details.validators_load_more_failed"),
            actions: [
              Button(h, {
                size: "sm",
                label: t("shared.retry"),
                onPress: onRetry,
              }),
            ],
          }),
        }
      : {}),
    error:
      failed && validators.length === 0
        ? {
            title: t("details.validators_load_failed"),
            body: t("shared.load_failed_description"),
            action: { label: t("shared.retry"), onPress: onRetry },
          }
        : undefined,
    footer,
    loading,
    loadingLabel: t("details.validators_loading"),
    hasMore: loadsPages && hasMore,
    loadingMore: loadsPages && loadingMore,
    onEndReached: loadsPages ? onLoadMore : undefined,
    testIds: {
      container: "select-modal__container",
      title: "select-modal__title",
      search: "select-modal__search-input",
    },
  });
};
