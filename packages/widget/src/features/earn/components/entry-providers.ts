import { Option, Predicate } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { type EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getYieldProviderOptions,
  isYieldActionArgRequired,
  isYieldValidatorSelectionRequired,
} from "../../../domain/earn/yield.ts";
import { ProviderId } from "../../../domain/identity/identifiers.ts";
import {
  formatCompactNumber,
  formatRoundedPercent,
  formatUsd,
  unavailableFigure,
} from "../../../shared/lib/number-format.ts";
import {
  Badge,
  Button,
  Card,
  Divider,
  ExternalLink,
  IconButton,
  Notice,
  PickerTrigger,
  SelectSheet,
  Stack,
  Text,
  TokenAvatar,
} from "../../../ui/index.ts";
import { SelectValidator } from "../../validator-selection/views.ts";
import { type WidgetInstanceShare } from "../../widget-instance/index.ts";
import {
  formatProviderWebsite,
  formatProviderWebsiteHref,
} from "../../yield-presentation/index.ts";
import type { earnEntry } from "../model/earn-page.ts";
import { EarnPageMessage as Msg, type Sheet } from "./earn-message.ts";
import type { EarnQueryResults } from "./earn-reads.ts";
import type { validatorSheetOf } from "./earn-reconciliation.ts";
import {
  providerCard,
  providerCardItems,
  providerOptionCardItem,
  validatorCards,
} from "./provider-cards.ts";

type Selection = ReturnType<typeof earnEntry>["form"];
export const providerOptions = (
  selectedYield: EarnYieldWithProvider | null,
  result: EarnQueryResults["providers"] | undefined,
  selected: Selection["selectedProviderOption"]
) => {
  const providers = result && Option.getOrUndefined(AsyncResult.value(result));
  const items = (
    selectedYield ? getYieldProviderOptions(selectedYield) : []
  ).map((value) => ({
    value,
    provider: providers?.get(ProviderId.make(value)) ?? null,
  }));
  return {
    items,
    canSelect: items.length > 1,
    selected,
  };
};

/** The same choices are offered under the amount and beside it. */
export const entryProviders = (
  h: Html.H<typeof Msg.Type>,
  {
    entry,
    translator,
    model,
    optionsOf,
    choices,
  }: Readonly<{
    entry: Pick<
      Selection,
      "appLoading" | "selectedStake" | "selectedValidators" | "providers"
    >;
    translator: WidgetInstanceShare["translator"];
    model: Readonly<{
      sheet: typeof Sheet.Type | null;
      validatorSearch: string;
      validatorsViewMore: boolean;
    }>;
    optionsOf: () => ReturnType<typeof providerOptions>;
    choices: () => ReturnType<typeof validatorSheetOf>;
  }>
) => {
  const { t, language: locale } = translator;
  /**
   * The yield's provider option: its logo, name, TVL and website, with a
   * change control and a sheet when there are several.
   */
  const providerSummary = () => {
    const options = optionsOf();
    const title = t("details.provider_search_title");
    const chosen =
      options.items.find((option) => option.value === options.selected) ?? null;
    const name = chosen ? (chosen.provider?.name ?? chosen.value) : null;
    const tvl = chosen?.provider?.tvlUsd
      ? formatUsd(chosen.provider.tvlUsd, locale)
      : unavailableFigure;
    const website = chosen?.provider?.website;
    const summary =
      name === null
        ? Text(h, { weight: "semibold", truncate: true }).children(title)
        : Stack(h, {
            direction: "row",
            align: "center",
            gap: 12,
            grow: true,
          }).children(
            TokenAvatar(h, {
              key: "provider",
              name,
              src: chosen?.provider?.logoURI,
              decorative: true,
            }),
            Stack(h, { gap: 2, grow: true }).children(
              Text(h, { weight: "semibold", truncate: true }).children(name),
              tvl !== unavailableFigure &&
                Text(h, {
                  variant: "caption",
                  tone: "muted",
                  numeric: true,
                }).children(`TVL ${tvl}`),
              website &&
                Text(h, { variant: "caption", tone: "muted" }).children(
                  ExternalLink(h, {
                    href: formatProviderWebsiteHref(website),
                    label: formatProviderWebsite(website),
                    newTabLabel: t("shared.opens_in_new_tab"),
                  })
                )
            )
          );
    return Stack(h, { gap: 0 }).children(
      Card(h, { variant: "outline", padding: 12 }).children(
        Stack(h, {
          direction: "row",
          align: "center",
          justify: "between",
          gap: 12,
        }).children(
          summary,
          options.canSelect &&
            PickerTrigger(h, {
              label: t("shared.change"),
              pickerKey: "provider-sheet",
              onPress: Msg.OpenedSheet({ sheet: "provider" }),
            })
        )
      ),
      options.canSelect && providerSheet(title, options)
    );
  };

  /** The provider options to choose from, once opened. */
  const providerSheet = (
    title: string,
    options: ReturnType<typeof providerOptions>
  ) =>
    SelectSheet(h, {
      key: "provider-sheet",
      title,
      closeLabel: t("shared.close"),
      listLabel: title,
      open: model.sheet === "provider",
      onClose: Msg.ClosedSheet(),
      options: options.items.map((option) => {
        const optionName = option.provider?.name ?? option.value;
        return {
          id: option.value,
          testId: `select-provider-option-${option.value}`,
          title: optionName,
          logo: { name: optionName, src: option.provider?.logoURI },
        };
      }),
      selectedId: options.selected ?? undefined,
      onSelect: (id) => Msg.SelectedProvider({ id }),
    });

  /** A validator's facts on one line, such as "0% commission · 76M POL staked". */
  const validatorMeta = (
    validator: EarnValidator,
    selected: EarnYieldWithProvider
  ) => {
    const commission =
      typeof validator.commission === "number"
        ? t("details.validator_meta.commission", {
            value: formatRoundedPercent(validator.commission, locale),
          })
        : null;
    const stakedFigure = validator.tvl
      ? formatCompactNumber(validator.tvl, locale)
      : unavailableFigure;
    const staked =
      stakedFigure === unavailableFigure
        ? null
        : t("details.validator_meta.staked", {
            amount: `${stakedFigure} ${selected.token.symbol}`,
          });
    return [commission, staked].filter(Predicate.isNotNull).join(" · ");
  };

  const changeValidators = () =>
    PickerTrigger(h, {
      pickerKey: "validator-sheet",
      label: t("shared.change"),
      onPress: Msg.OpenedSheet({ sheet: "validator" }),
    });

  /** The chosen validator, filled like the cards above it. */
  const validatorCard = (
    validator: EarnValidator,
    selected: EarnYieldWithProvider
  ) => {
    const name = validator.name ?? validator.address;
    const meta = validatorMeta(validator, selected);
    const statusBadge = (() => {
      if (validator.status === "jailed") {
        return Badge(h, {
          label: t("details.validators_jailed"),
          tone: "warning",
        });
      }
      if (validator.status && validator.status !== "active") {
        return Badge(h, {
          label: t("details.validators_inactive"),
          tone: "warning",
        });
      }
      return null;
    })();
    return Card(h, { padding: 16 })
      .key(validator.key)
      .children(
        Stack(h, {
          direction: "row",
          align: "center",
          justify: "between",
          gap: 12,
        }).children(
          Stack(h, {
            direction: "row",
            align: "center",
            gap: 12,
            grow: true,
          }).children(
            TokenAvatar(h, {
              key: `validator:${validator.key}`,
              name,
              src: validator.logoURI,
              shape: "square",
              decorative: true,
            }),
            Stack(h, { gap: 2, grow: true }).children(
              Stack(h, {
                direction: "row",
                align: "center",
                gap: 8,
              }).children(
                Text(h, { weight: "semibold", truncate: true }).children(name),
                validator.preferred &&
                  Badge(h, {
                    label: t("details.validators_preferred"),
                    tone: "accent",
                    icon: "PreferredIcon",
                    collapse: "belowSm",
                  }),
                statusBadge
              ),
              meta &&
                Text(h, {
                  variant: "caption",
                  tone: "muted",
                  numeric: true,
                }).children(meta)
            )
          ),
          changeValidators()
        )
      );
  };

  /**
   * The validator selection, when the yield needs one: the chosen
   * validators with the controls to change them, and the sheet.
   */
  const validatorSection = () => {
    const selected = entry.selectedStake;
    if (!selected || !isYieldValidatorSelectionRequired(selected)) {
      return null;
    }
    const chosen = [...entry.selectedValidators.values()];
    const multiSelect = isYieldActionArgRequired(
      selected,
      "enter",
      "validatorAddresses"
    );
    const trigger = (() => {
      if (multiSelect) {
        return Stack(h, { gap: 12 }).children(
          Stack(h, {
            direction: "row",
            align: "center",
            gap: 8,
            wrap: true,
          }).children(
            Text(h, { weight: "semibold" }).children(t("details.earn_with")),
            ...chosen.map((validator) => {
              const name = validator.name ?? validator.address;
              return Card(h, { padding: 4 })
                .key(validator.key)
                .children(
                  Stack(h, {
                    direction: "row",
                    align: "center",
                    gap: 6,
                  }).children(
                    TokenAvatar(h, {
                      key: `chosen:${validator.key}`,
                      name,
                      src: validator.logoURI,
                      size: "xs",
                      shape: "square",
                      decorative: true,
                    }),
                    Text(h, { weight: "semibold", truncate: true }).children(
                      name
                    ),
                    validator.preferred &&
                      Badge(h, {
                        label: t("details.validators_preferred"),
                        tone: "accent",
                        icon: "PreferredIcon",
                        collapse: "belowSm",
                      }),
                    chosen.length > 1 &&
                      IconButton(h, {
                        icon: "XIcon",
                        size: "xs",
                        label: t("details.validators_remove", { name }),
                        onPress: Msg.RemovedValidator({ id: validator.key }),
                      })
                  )
                );
            }),
            IconButton(h, {
              icon: "PlusIcon",
              variant: "secondary",
              label: t("shared.manage_validators"),
              testId: "select-validator-plus",
              pickerKey: "validator-sheet",
              onPress: Msg.OpenedSheet({ sheet: "validator" }),
            })
          ),
          Divider(h)
        );
      }
      if (chosen.length === 0) {
        return Card(h, { padding: 16 }).children(
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 12,
          }).children(
            Text(h, { tone: "muted" }).children(
              t("details.validator_search_title_one")
            ),
            changeValidators()
          )
        );
      }
      return Stack(h, { gap: 8 }).children(
        ...chosen.map((validator) => validatorCard(validator, selected))
      );
    })();
    const sheet = choices();
    return Stack(h, { gap: 0 }).children(
      Stack(h, { gap: 8 }).children(trigger, linkedFailureNotice(sheet)),
      validatorSheet(sheet, selected, chosen, multiSelect)
    );
  };

  /** Why the validator a link names isn't chosen, when it couldn't be read. */
  const linkedFailureNotice = ({
    linkedFailure,
  }: ReturnType<typeof validatorSheetOf>) =>
    linkedFailure &&
    Notice(h, {
      tone: "warning",
      testId: "linked-validator-failed",
      body: t("details.linked_validator_failed"),
      actions: [
        Button(h, {
          size: "sm",
          label: t("shared.retry"),
          loading: linkedFailure.retrying,
          onPress: Msg.PressedRetryValidators(),
        }),
      ],
    });

  /** The validators to choose from, once opened. */
  const validatorSheet = (
    sheet: ReturnType<typeof validatorSheetOf>,
    selected: EarnYieldWithProvider,
    chosen: ReadonlyArray<EarnValidator>,
    multiSelect: boolean
  ) =>
    SelectValidator(h, {
      key: "validator-sheet",
      open: model.sheet === "validator",
      onClose: Msg.ClosedSheet(),
      loading: sheet.loading,
      selectedValidators: chosen.map((validator) => validator.key),
      onSelect: (id) => Msg.SelectedValidator({ id }),
      viewMore: model.validatorsViewMore,
      onViewMore: Msg.PressedViewAllValidators(),
      onLoadMore: Msg.ReachedValidatorsEnd(),
      onRetry: sheet.failed ? Msg.PressedRetryValidators() : undefined,
      hasMore: sheet.hasMore,
      loadingMore: sheet.loadingMore,
      validators: sheet.items,
      multiSelect,
      selectedStake: selected,
      search: {
        value: model.validatorSearch,
        onChange: (value) => Msg.SearchedValidator({ value }),
      },
      translator,
    });

  /**
   * Split, the details' provider and validators, with what changes them:
   * the provider option, when the yield advertises some, and the chosen
   * validators, when it needs them.
   */
  const detailsProviders = () => {
    const selected = entry.selectedStake;
    if (entry.appLoading || !selected) return null;
    const options = optionsOf();

    const title = t("details.provider_search_title");
    const chosenOption =
      options.items.find((option) => option.value === options.selected) ?? null;
    const validators = isYieldValidatorSelectionRequired(selected)
      ? [...entry.selectedValidators.values()]
      : null;
    const multiSelect = isYieldActionArgRequired(
      selected,
      "enter",
      "validatorAddresses"
    );
    const sheet = validators && choices();
    return Stack(h, { gap: 8 }).children(
      options.items.length > 0 &&
        providerCard(h, {
          item: providerOptionCardItem(chosenOption, title),
          meta: null,
          action:
            options.canSelect &&
            PickerTrigger(h, {
              label: t("shared.change"),
              pickerKey: "provider-sheet",
              onPress: Msg.OpenedSheet({ sheet: "provider" }),
            }),
          translator,
        }),
      options.canSelect && providerSheet(title, options),
      validators !== null &&
        validatorCards(h, {
          items: providerCardItems({
            providers: entry.providers ?? [],
            validators,
            yieldDto: selected,
          }),
          multiSelect,
          tokenSymbol: selected.token.symbol,
          onOpen: Msg.OpenedSheet({ sheet: "validator" }),
          onRemove: (validator) => Msg.RemovedValidator({ id: validator.key }),
          translator,
        }),
      sheet && linkedFailureNotice(sheet),
      validators !== null &&
        sheet &&
        validatorSheet(sheet, selected, validators, multiSelect)
    );
  };
  return { providerSummary, validatorSection, detailsProviders };
};
