import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Translator } from "../../../../services/translation/widget-translation.ts";
import { Tabs } from "../../../../ui/index.ts";
import type { DetailsTab } from "../../../navigation/index.ts";

/**
 * The Compact Layout's tabs, Earn, Manage and Activity, over the selected
 * tab's page. Manage counts the positions with an action to take.
 */
export const CompactTabs = <M, R = never>(
  h: Html.H<M>,
  {
    translator: { t },
    selected,
    pendingActionsCount,
    onSelect,
    onIntent,
    page,
  }: Readonly<{
    translator: Translator;
    selected: DetailsTab;
    pendingActionsCount: number;
    onSelect: (tab: DetailsTab) => M;
    onIntent: (tab: DetailsTab) => M | undefined;
    page: View.Input<M, R>;
  }>
) =>
  Tabs(h, {
    tabs: [
      { value: "earn", label: t("details.tabs.earn") },
      {
        value: "positions",
        label: t("details.tabs.positions"),
        count: pendingActionsCount,
        countLabel: t("positions.attention_count", {
          count: pendingActionsCount,
        }),
      },
      { value: "activity", label: t("details.tabs.activity") },
    ],
    value: selected,
    onChange: onSelect,
    onIntent,
    label: t("shared.widget_sections"),
    content: page,
  });
