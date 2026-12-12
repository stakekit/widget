import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { getRewardTypeFormatted } from "../../../shared/lib/formatters.ts";
import {
  earnPositionRow,
  type PositionRowPresentation,
} from "../model/position-row.ts";
import type { PositionsAnchor } from "../model/positions-list.ts";
import type { PositionItem } from "../model/positions.ts";
import { EarnPositionListItem } from "./position-rows.ts";
import { PositionsPageMessage } from "./positions-page.ts";
import type { PositionsSources } from "./positions-source.ts";

/** An Earn position's row on the Manage page, as its Layout presents it. */
export const positionRowView = (
  h: Html.H<typeof PositionsPageMessage.Type>,
  {
    item,
    anchor,
    yields,
    sources,
    configuration,
    t,
    locale,
    presentation,
  }: Readonly<{
    item: PositionItem;
    anchor: PositionsAnchor;
    yields: ReadonlyMap<YieldId, EarnYieldWithProvider>;
    sources: PositionsSources;
    configuration: WidgetConfig;
    t: TFunction;
    locale: string;
    presentation: PositionRowPresentation;
  }>
) => {
  const integrationData = yields.get(item.integrationId) ?? null;
  return EarnPositionListItem(h, {
    item,
    integrationData,
    configuration,
    row: earnPositionRow({
      item,
      integrationData,
      shownCampaign: sources.shownCampaignOf(item.integrationId),
      campaignRow: sources.campaignRowOf(item.integrationId),
      presentation,
      rateTypeLabel: (rateType) =>
        getRewardTypeFormatted(rateType.toLowerCase()) || t("earn_details.apy"),
      t,
      locale,
    }),
    onIntent: PositionsPageMessage.ApproachedPage({ page: "PositionDetails" }),
    onOpen: PositionsPageMessage.PressedPosition({
      anchor,
      integrationId: item.integrationId,
      balanceId: item.balanceId,
    }),
  });
};
