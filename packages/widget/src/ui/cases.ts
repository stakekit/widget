import * as stylex from "@stylexjs/stylex";
import type { Case } from "effect/ui/testing";

import {
  LogoCases,
  MorphoMarkCases,
  SpotCases,
} from "./artwork/artwork.cases.ts";
/**
 * Every Design System Case (spec §6), for the browser test that mounts each
 * one in every color scheme and Appearance Preset, and for the playground's
 * `?gallery` page. A part's Cases sit beside it, in `*.cases.ts`; a new
 * Cases file joins `designSystemCases`.
 *
 * Test and gallery only: no entry imports it.
 */
import { AlertDialogCases } from "./components/alert-dialog.cases.ts";
import { AmountInputCases } from "./components/amount-input.cases.ts";
import { AnimatedNumberCases } from "./components/animated-number.cases.ts";
import {
  AvatarCases,
  IconAvatarCases,
  TokenAvatarCases,
} from "./components/avatar.cases.ts";
import { BadgeCases } from "./components/badge.cases.ts";
import {
  ButtonCases,
  IconButtonCases,
  SkeletonCases,
  SpinnerCases,
} from "./components/button.cases.ts";
import { CardCases } from "./components/card.cases.ts";
import { ChipCases } from "./components/chip.cases.ts";
import { CheckboxCases, SwitchCases } from "./components/choices.cases.ts";
import { CopyButtonCases } from "./components/copy-button.cases.ts";
import { DetailListCases } from "./components/detail-list.cases.ts";
import { DisclosureCases } from "./components/disclosure.cases.ts";
import { DividerCases } from "./components/divider.cases.ts";
import { EmbeddedPageCases } from "./components/embedded-page.cases.ts";
import { ExternalLinkCases } from "./components/external-link.cases.ts";
import { FieldCases, SearchInputCases } from "./components/field.cases.ts";
import { InfoTipCases } from "./components/info-tip.cases.ts";
import { ListRowCases } from "./components/list-row.cases.ts";
import { MeterCases } from "./components/meter.cases.ts";
import { MetricCases } from "./components/metric.cases.ts";
import { ModalCases } from "./components/modal.cases.ts";
import { NoticeCases } from "./components/notice.cases.ts";
import { ScrollAreaCases } from "./components/scroll-area.cases.ts";
import { SearchHighlightCases } from "./components/search-highlight.cases.ts";
import { SelectCases } from "./components/select.cases.ts";
import { StepsCases } from "./components/steps.cases.ts";
import { TabsCases } from "./components/tabs.cases.ts";
import { TimeSeriesChartCases } from "./components/time-series-chart.cases.ts";
import {
  ChipGroupCases,
  SegmentedControlCases,
} from "./components/toggles.cases.ts";
import { TooltipCases } from "./components/tooltip.cases.ts";
import { VirtualListCases } from "./components/virtual-list.cases.ts";
import { ActionCardCases } from "./patterns/action-card.cases.ts";
import { AmountPanelCases } from "./patterns/amount-panel.cases.ts";
import { AssetHeaderCases } from "./patterns/asset-header.cases.ts";
import { EntranceCases } from "./patterns/entrance.cases.ts";
import { ListSkeletonCases } from "./patterns/list-skeleton.cases.ts";
import { LoadingRegionCases } from "./patterns/loading-region.cases.ts";
import {
  PageHeaderBackCases,
  PageHeaderCases,
} from "./patterns/page-header.cases.ts";
import {
  PageTransitionCases,
  PaneTransitionCases,
} from "./patterns/page-transition.cases.ts";
import {
  PickerTriggerCases,
  PickerTriggerPressCases,
} from "./patterns/picker-trigger.cases.ts";
import { SelectSheetCases } from "./patterns/select-sheet.cases.ts";
import { SplitViewCases } from "./patterns/split-view.cases.ts";
import { StandInCases } from "./patterns/stand-in.cases.ts";
import {
  EmptyStateActionCases,
  EmptyStateCases,
  ErrorStateCases,
} from "./patterns/state-message.cases.ts";
import {
  CompleteSummaryCases,
  CompleteSummaryOpenCases,
  FlowStepsCases,
  PositionSummaryCases,
  ReviewSummaryCases,
} from "./patterns/summaries.cases.ts";
import {
  WidgetFrameCases,
  WidgetFrameMotionCases,
} from "./patterns/widget-frame.cases.ts";
import { BoxCases } from "./primitives/box.cases.ts";
import { GridCases } from "./primitives/grid.cases.ts";
import { IconCases } from "./primitives/icon.cases.ts";
import { InlineIconCases } from "./primitives/inline-icon.cases.ts";
import { RichTextCases } from "./primitives/rich-text.cases.ts";
import { StackCases } from "./primitives/stack.cases.ts";
import { TextCases } from "./primitives/text.cases.ts";
import { VisuallyHiddenCases } from "./primitives/visually-hidden.cases.ts";
import { type ThemeSettings, themeRootAttributes } from "./theme/theme-root.ts";
import { color } from "./tokens/color.stylex.ts";
import { space } from "./tokens/space.stylex.ts";

/** One Case, under the part it shows. */
export type GalleryCase = Readonly<{
  part: string;
  name: string;
  case: Case.Case<Case.AnyComponent>;
}>;

const partCases = (
  part: string,
  cases: Readonly<Record<string, Case.Case<Case.AnyComponent>>>
): ReadonlyArray<GalleryCase> =>
  Object.entries(cases).map(([name, c]) => ({ part, name, case: c }));

export const designSystemCases: ReadonlyArray<GalleryCase> = [
  ...partCases("Box", BoxCases),
  ...partCases("Stack", StackCases),
  ...partCases("Grid", GridCases),
  ...partCases("Text", TextCases),
  ...partCases("Icon", IconCases),
  ...partCases("InlineIcon", InlineIconCases),
  ...partCases("VisuallyHidden", VisuallyHiddenCases),
  ...partCases("Logo", LogoCases),
  ...partCases("MorphoMark", MorphoMarkCases),
  ...partCases("Spot", SpotCases),
  ...partCases("Button", ButtonCases),
  ...partCases("IconButton", IconButtonCases),
  ...partCases("Spinner", SpinnerCases),
  ...partCases("Skeleton", SkeletonCases),
  ...partCases("Avatar", AvatarCases),
  ...partCases("TokenAvatar", TokenAvatarCases),
  ...partCases("IconAvatar", IconAvatarCases),
  ...partCases("Badge", BadgeCases),
  ...partCases("Card", CardCases),
  ...partCases("Chip", ChipCases),
  ...partCases("CopyButton", CopyButtonCases),
  ...partCases("Divider", DividerCases),
  ...partCases("ExternalLink", ExternalLinkCases),
  ...partCases("Notice", NoticeCases),
  ...partCases("ListRow", ListRowCases),
  ...partCases("Meter", MeterCases),
  ...partCases("Metric", MetricCases),
  ...partCases("DetailList", DetailListCases),
  ...partCases("SearchHighlight", SearchHighlightCases),
  ...partCases("Checkbox", CheckboxCases),
  ...partCases("Switch", SwitchCases),
  ...partCases("Field", FieldCases),
  ...partCases("SearchInput", SearchInputCases),
  ...partCases("SegmentedControl", SegmentedControlCases),
  ...partCases("ChipGroup", ChipGroupCases),
  ...partCases("Disclosure", DisclosureCases),
  ...partCases("Steps", StepsCases),
  ...partCases("Tabs", TabsCases),
  ...partCases("Tooltip", TooltipCases),
  ...partCases("Select", SelectCases),
  ...partCases("Modal", ModalCases),
  ...partCases("AlertDialog", AlertDialogCases),
  ...partCases("InfoTip", InfoTipCases),
  ...partCases("ScrollArea", ScrollAreaCases),
  ...partCases("VirtualList", VirtualListCases),
  ...partCases("TimeSeriesChart", TimeSeriesChartCases),
  ...partCases("AmountInput", AmountInputCases),
  ...partCases("AnimatedNumber", AnimatedNumberCases),
  ...partCases("RichText", RichTextCases),
  ...partCases("EmbeddedPage", EmbeddedPageCases),
  ...partCases("WidgetFrame", WidgetFrameCases),
  ...partCases("WidgetFrame", WidgetFrameMotionCases),
  ...partCases("PageTransition", PageTransitionCases),
  ...partCases("PaneTransition", PaneTransitionCases),
  ...partCases("Entrance", EntranceCases),
  ...partCases("PageHeader", PageHeaderCases),
  ...partCases("PageHeader", PageHeaderBackCases),
  ...partCases("EmptyState", EmptyStateCases),
  ...partCases("EmptyState", EmptyStateActionCases),
  ...partCases("ErrorState", ErrorStateCases),
  ...partCases("ListSkeleton", ListSkeletonCases),
  ...partCases("LoadingRegion", LoadingRegionCases),
  ...partCases("StandIn", StandInCases),
  ...partCases("AmountPanel", AmountPanelCases),
  ...partCases("PickerTrigger", PickerTriggerCases),
  ...partCases("PickerTrigger", PickerTriggerPressCases),
  ...partCases("AssetHeader", AssetHeaderCases),
  ...partCases("ActionCard", ActionCardCases),
  ...partCases("PositionSummary", PositionSummaryCases),
  ...partCases("ReviewSummary", ReviewSummaryCases),
  ...partCases("FlowSteps", FlowStepsCases),
  ...partCases("CompleteSummary", CompleteSummaryCases),
  ...partCases("CompleteSummary", CompleteSummaryOpenCases),
  ...partCases("SplitView", SplitViewCases),
  ...partCases("SelectSheet", SelectSheetCases),
];

/** A theme the Cases are checked in. */
export type CaseTheme = Readonly<{
  name: string;
  settings: ThemeSettings;
  /**
   * Utila ships its own palette, whose secondary text and accent chips read
   * below WCAG AA by the product's choice: its contrast is not checked.
   */
  contrastExempt: boolean;
}>;

const presentation: ThemeSettings["presentation"] = {
  callToActionSize: "lg",
  gutter: "md",
  surfaceStyle: "filled",
  tabsIndicator: "underline",
};

/** Every color scheme each Appearance Preset presents. */
export const caseThemes: ReadonlyArray<CaseTheme> = (
  [
    ["default", "light"],
    ["default", "dark"],
    ["finery", "light"],
    ["finery", "dark"],
    ["porto", "dark"],
    ["utila", "light"],
  ] as const
).map(([appearancePreset, colorScheme]) => ({
  name: `${appearancePreset} ${colorScheme}`,
  settings: { appearance: {}, appearancePreset, colorScheme, presentation },
  contrastExempt: appearancePreset === "utila",
}));

// Cases sit on the theme's canvas, as parts do in the widget's frame.
const caseStyles = stylex.create({
  canvas: { padding: space[16], backgroundColor: color.background },
});

/**
 * A theme root for Cases, appended to `parent` (a shadow root that has
 * adopted the element's shadow sheet) and painted with the theme's canvas:
 * the element a Case mounts into.
 */
export const caseThemeRoot = (
  parent: ShadowRoot,
  settings: ThemeSettings
): HTMLElement => {
  const root = parent.ownerDocument.createElement("div");
  const { class: themeClass, ...attributes } = themeRootAttributes(settings);
  const { className = "" } = stylex.props(caseStyles.canvas);
  root.setAttribute("data-sk-root", "");
  root.setAttribute("class", `${themeClass} ${className}`);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== "") root.setAttribute(name, value);
  }
  parent.append(root);
  return root;
};
