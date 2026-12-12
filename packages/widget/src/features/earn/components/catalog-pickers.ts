import { DateTime, Schema } from "effect";
import type { Html } from "effect/ui/html";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { type YieldSort, yieldSorts } from "../../../domain/earn/yield-sort.ts";
import {
  getYieldOutputToken,
  getYieldRiskDisplay,
} from "../../../domain/earn/yield.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { tokenString } from "../../../domain/token/token.ts";
import type { loadedCampaignsByYield } from "../../../queries/project-campaigns/project-campaigns.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import { capitalizeFirstLetters } from "../../../shared/lib/formatters.ts";
import {
  formatTokenAmount,
  formatUsd,
  unavailableFigure,
} from "../../../shared/lib/number-format.ts";
import { PickerTrigger, Select, SelectSheet } from "../../../ui/index.ts";
import {
  getCampaignBadge,
  getCampaignSelectorNote,
  yieldCampaignView,
} from "../../campaigns/index.ts";
import {
  tokenLogo,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import {
  getRiskRatingTone,
  getYieldFigures,
  getYieldRiskSourceLabel,
  getYieldTypeLabels,
} from "../../yield-presentation/index.ts";
import { earnTokenSelection, earnYieldSelection } from "../model/earn-page.ts";
import type {
  EarnSelectionView,
  EarnTokenOption,
} from "../model/earn-selection/types.ts";
import { EarnPageMessage as Msg, type Sheet } from "./earn-message.ts";

export const CatalogState = Schema.Struct({
  tokenSearch: Schema.String,
  yieldSearch: Schema.String,
  sort: Schema.Literals(yieldSorts),
  sortOpen: Schema.Boolean,
});
export const initialCatalog: typeof CatalogState.Type = {
  tokenSearch: "",
  yieldSearch: "",
  sort: "recommended",
  sortOpen: false,
};

export const changeCatalog = (
  message: Extract<
    typeof Msg.Type,
    {
      readonly _tag:
        | "SearchedToken"
        | "SearchedYield"
        | "ChangedSortOpen"
        | "ChangedSort";
    }
  >
) => {
  switch (message._tag) {
    case "SearchedToken":
      return { tokenSearch: message.value };
    case "SearchedYield":
      return { yieldSearch: message.value };
    case "ChangedSortOpen":
      return { sortOpen: message.open };
    case "ChangedSort":
      return { sort: message.sort, sortOpen: false };
  }
};
/**
 * A token sheet row: the token, its funded balance and its yields. Each
 * token draws its row once, so neither typing an amount nor a search formats
 * a row again.
 */
const tokenSheetOption = identityMemo(
  (
    item: EarnTokenOption,
    configuration: WidgetInstanceShare["configuration"],
    { t, language: locale }: WidgetInstanceShare["translator"]
  ) => {
    const yieldsCount = t("select_token.yields_count", {
      count: item.availableYields.length,
    });
    return {
      id: tokenString(item.token),
      title: item.token.symbol,
      subtitle: item.token.name,
      logo: tokenLogo(configuration, item.token),
      // Only a funded balance shows, with its value once priced.
      value:
        item.funded && item.amount
          ? formatTokenAmount(item.amount, locale, "down")
          : undefined,
      subvalue:
        item.funded && item.valueUsd
          ? `${formatUsd(item.valueUsd, locale)} · ${yieldsCount}`
          : yieldsCount,
    };
  }
);

/** The token sheet's rows; the same tokens give the same list. */
const tokenSheetOptions = identityMemo(
  (
    items: ReadonlyArray<EarnTokenOption>,
    configuration: WidgetInstanceShare["configuration"],
    translator: WidgetInstanceShare["translator"]
  ) => items.map((item) => tokenSheetOption(item, configuration, translator))
);

const sheetTestIds = {
  container: "select-modal__container",
  title: "select-modal__title",
  search: "select-modal__search-input",
};

/** The token sheet over its rows; `h.lazy` keys it by `_key`. */
const tokenSheetView = (
  h: Html.H<typeof Msg.Type>,
  _key: "token-sheet",
  open: boolean,
  search: string,
  options: ReturnType<typeof tokenSheetOptions>,
  selectedId: string | undefined,
  t: WidgetInstanceShare["translator"]["t"]
) =>
  SelectSheet(h, {
    key: "token-sheet",
    title: t("select_token.title"),
    closeLabel: t("shared.close"),
    listLabel: t("select_token.title"),
    open,
    onClose: Msg.ClosedSheet(),
    search: {
      value: search,
      onChange: (value) => Msg.SearchedToken({ value }),
      label: t("shared.search"),
      placeholder: t("shared.search_tokens"),
      clearLabel: t("shared.clear_search"),
    },
    empty: { title: t("select_token.no_results") },
    options,
    selectedId,
    onSelect: (id) => Msg.SelectedToken({ id }),
    testIds: sheetTestIds,
  });

/**
 * The yield sheet's rows: each yield's rate, TVL, risk rating and campaign.
 * In the recommended order each run of yields of one type is a group;
 * another sort lists them as one run, in its order. The same yields, order
 * and campaigns give the same rows.
 */
const yieldSheetOptions = identityMemo(
  (
    filtered: ReadonlyArray<EarnYieldWithProvider>,
    sort: YieldSort,
    campaignsByYield: ReturnType<typeof loadedCampaignsByYield>,
    now: DateTime.Utc | null,
    configuration: WidgetInstanceShare["configuration"],
    { t, language: locale }: WidgetInstanceShare["translator"]
  ) => {
    const optionOf = (
      item: EarnYieldWithProvider,
      index: number,
      figures: ReturnType<typeof getYieldFigures>,
      sharedRateLabel: string | undefined
    ) => {
      const { rate, tvl } = figures;
      const risk = getYieldRiskDisplay(item);
      const campaign = yieldCampaignView(campaignsByYield, item.id, now);
      const campaignBadge = campaign
        ? getCampaignBadge(campaign.lifecycle, t)
        : null;
      const campaignNote = campaign
        ? getCampaignSelectorNote(campaign, item, t, locale)
        : null;
      // A campaign yield's note stands under its rate, as the campaign is
      // why it leads its group; other rows keep their rate type, and a
      // campaign row without a group's shared type puts its own first.
      const rateLabel = sharedRateLabel ? undefined : rate?.label;
      const via = item.provider?.name
        ? t("details.opportunity_item_subtitle_no_network", {
            provider: item.provider.name,
          })
        : capitalizeFirstLetters(item.token.network);
      return {
        id: item.id,
        testId: `select-opportunity__item_${item.id}-${index}`,
        title: item.metadata.name,
        subtitle: tvl
          ? `${via} · ${t("details.opportunity_item_tvl", { amount: tvl.usd })}`
          : via,
        value: rate?.value ?? unavailableFigure,
        ...(campaignNote
          ? {
              subvalue: rateLabel
                ? `${rateLabel} · ${campaignNote}`
                : campaignNote,
              subvalueTone: "accent" as const,
            }
          : { subvalue: rateLabel }),
        badges:
          campaignBadge || risk
            ? [
                ...(campaignBadge ? [campaignBadge] : []),
                ...(risk
                  ? [
                      {
                        label: t("details.risk.badge", {
                          rating: risk.rating,
                        }),
                        tone: getRiskRatingTone(risk),
                        // Read with the row, and shown over the badge on
                        // hover and while the keys reach the row.
                        hint: t("details.risk.rated_by", {
                          source: getYieldRiskSourceLabel(risk.source, t),
                        }),
                      },
                    ]
                  : []),
              ]
            : undefined,
        logo: tokenLogo(configuration, item.token, {
          badge: "provider",
          metadata: {
            logoURI: item.metadata.logoURI,
            name: item.metadata.name,
            provider: item.provider,
          },
        }),
      };
    };
    const runs = filtered.reduce<
      Array<{
        key: string;
        label: string;
        items: Array<{ item: EarnYieldWithProvider; index: number }>;
      }>
    >((acc, item, index) => {
      const label = getYieldTypeLabels(item, t).title;
      const run = acc.at(-1);
      if (run?.label === label) run.items.push({ item, index });
      else
        acc.push({
          key: `${label}-${index}`,
          label,
          items: [{ item, index }],
        });
      return acc;
    }, []);
    const figuresOf = (item: EarnYieldWithProvider) =>
      getYieldFigures({ yieldDto: item, locale, t });
    return sort === "recommended"
      ? {
          groups: runs.map((run) => {
            const figures = run.items.map(({ item }) => figuresOf(item));
            const rateLabels = new Set(
              figures.flatMap((figure) =>
                figure.rate ? [figure.rate.label] : []
              )
            );
            // A rate label every row shares heads the group.
            const [sharedRateLabel] =
              rateLabels.size === 1 ? [...rateLabels] : [];
            return {
              key: run.key,
              label: run.label,
              caption: sharedRateLabel,
              options: run.items.map(({ item, index }, position) =>
                optionOf(
                  item,
                  index,
                  figures[position] ?? { rate: null, tvl: null },
                  sharedRateLabel
                )
              ),
            };
          }),
        }
      : {
          options: filtered.map((item, index) =>
            optionOf(item, index, figuresOf(item), undefined)
          ),
        };
  }
);

/** The yield sheet with its sort; `h.lazy` keys it by `_key`. */
const yieldSheetView = (
  h: Html.H<typeof Msg.Type>,
  _key: "yield-sheet",
  open: boolean,
  search: string,
  sort: YieldSort,
  sortOpen: boolean,
  list: ReturnType<typeof yieldSheetOptions>,
  selectedId: YieldId,
  t: WidgetInstanceShare["translator"]["t"]
) => {
  const sortLabels = {
    recommended: t("details.yield_sort.recommended"),
    rewardRate: t("details.yield_sort.reward_rate"),
    tvl: t("details.yield_sort.tvl"),
    risk: t("details.yield_sort.risk"),
  } satisfies Record<YieldSort, string>;
  return SelectSheet(h, {
    key: "yield-sheet",
    title: t("details.opportunity_search_title"),
    closeLabel: t("shared.close"),
    listLabel: t("details.opportunity_search_title"),
    open,
    onClose: Msg.ClosedSheet(),
    search: {
      value: search,
      onChange: (value) => Msg.SearchedYield({ value }),
      label: t("shared.search"),
      placeholder: t("shared.search_yields"),
      clearLabel: t("shared.clear_search"),
      action: Select(h, {
        key: "yield-sort",
        label: t("details.yield_sort.label"),
        iconTrigger: {
          icon: "SortIcon",
          marked: sort !== "recommended",
        },
        options: yieldSorts.map((sort) => ({
          value: sort,
          label: sortLabels[sort],
        })),
        value: sort,
        open: sortOpen,
        onOpenChange: (open) => Msg.ChangedSortOpen({ open }),
        onValueChange: (sort) => Msg.ChangedSort({ sort }),
      }),
    },
    empty: { title: t("details.opportunities_no_results") },
    ...list,
    selectedId,
    onSelect: (id) => Msg.SelectedYield({ id }),
    testIds: sheetTestIds,
  });
};

/** Filtering and sorting belong to the pickers. Changing an amount preserves every lazy input. */
export const catalogPickers = (
  h: Html.H<typeof Msg.Type>,
  view: EarnSelectionView,
  token: EarnTokenOption["token"] | null,
  {
    configuration,
    translator,
  }: Pick<WidgetInstanceShare, "configuration" | "translator">,
  campaignsByYield: ReturnType<typeof loadedCampaignsByYield>,
  model: typeof CatalogState.Type &
    Readonly<{
      sheet: typeof Sheet.Type | null;
      now: DateTime.Utc | null;
    }>
) => {
  const { t } = translator;
  const tokenSelection = earnTokenSelection({
    search: model.tokenSearch,
    view,
  });
  const campaignYieldIds = campaignYieldIdsOf(campaignsByYield, model.now);
  const yieldSelection = earnYieldSelection({
    campaignYieldIds,
    categoryGrouping: configuration.earnCategoryGrouping,
    search: model.yieldSearch,
    sort: model.sort,
    view,
  });
  /** The entry token beside the amount: it opens the token sheet. */
  const tokenTrigger = () => {
    if (!token) return null;
    const { name: _, ...logo } = tokenLogo(configuration, token);
    return PickerTrigger(h, {
      label: token.symbol,
      logo,
      testId: "select-token",
      pickerKey: "token-sheet",
      onPress: Msg.OpenedSheet({ sheet: "token" }),
    });
  };
  /** The chosen yield's pill: it opens the yield sheet. */
  const yieldTrigger = (selected: EarnYieldWithProvider) => {
    const displayToken = getYieldOutputToken(selected) ?? selected.token;
    const { name: _, ...logo } = tokenLogo(configuration, displayToken, {
      badge: "provider",
      metadata: {
        logoURI: selected.metadata.logoURI,
        name: selected.metadata.name,
        provider: selected.provider,
      },
    });
    return PickerTrigger(h, {
      label: displayToken.symbol,
      logo,
      testId: "select-opportunity",
      pickerKey: "yield-sheet",
      onPress: Msg.OpenedSheet({ sheet: "yield" }),
    });
  };
  const tokenSheet = () =>
    h.lazy(
      tokenSheetView,
      "token-sheet",
      model.sheet === "token",
      model.tokenSearch,
      tokenSheetOptions(tokenSelection.filtered, configuration, translator),
      token ? tokenString(token) : undefined,
      t
    );
  const yieldSheet = (selected: EarnYieldWithProvider) =>
    h.lazy(
      yieldSheetView,
      "yield-sheet",
      model.sheet === "yield",
      model.yieldSearch,
      model.sort,
      model.sortOpen,
      yieldSheetOptions(
        yieldSelection.filtered,
        model.sort,
        campaignsByYield,
        model.now,
        configuration,
        translator
      ),
      selected.id,
      t
    );
  return {
    tokenSelection,
    yieldSelection,
    tokenTrigger,
    yieldTrigger,
    tokenSheet,
    yieldSheet,
  };
};
/** The yields that show a campaign at `now`; the same for the same reads. */
const campaignYieldIdsOf = identityMemo(
  (
    campaignsByYield: ReturnType<typeof loadedCampaignsByYield>,
    now: DateTime.Utc | null
  ): ReadonlySet<YieldId> =>
    new Set(
      [...campaignsByYield.keys()].filter(
        (id) => yieldCampaignView(campaignsByYield, id, now) !== null
      )
    )
);
