import { Predicate } from "effect";
import type { Html } from "effect/ui/html";

import type {
  RateComposition,
  RatePart,
} from "../../../domain/earn/reward-rate.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatRewardRatePercent } from "../../../shared/lib/number-format.ts";
import { DetailList, DetailRow, Stack, Text } from "../../../ui/index.ts";
import { formatRatePartLabel } from "../../yield-presentation/index.ts";

/**
 * The campaign's row, as its owner words it: such as "Paused" or a planned
 * rate before the campaign is part of the yield's rate, and the total's label
 * when the campaign isn't in the total yet.
 */
export type RewardRateCampaignRow = Readonly<{
  value: string;
  rateType: string | null;
  totalLabel?: string;
}>;

type Row = Readonly<{
  id: "native" | "protocol-incentive" | "campaign";
  label: string;
  value: string;
}>;

/**
 * A rate's composition: the yield's own rate, its incentives and their total,
 * shown once there is more than the own rate to list.
 */
export const RewardRateBreakdown = <M>(
  h: Html.H<M>,
  {
    composition,
    campaignUpTo = false,
    campaign,
    title,
    testId,
    translator: { language, t },
  }: Readonly<{
    composition: RateComposition | null | undefined;
    /**
     * The caller knows the campaign part is a ceiling, the most a wallet
     * earns, not the wallet's own: "Up to" it and the total, while the total
     * has it (not a planned part).
     */
    campaignUpTo?: boolean;
    /** The yield's campaign, whose row it words; see `RewardRateCampaignRow`. */
    campaign?: RewardRateCampaignRow | undefined;
    title?: string;
    testId?: string;
    translator: Translator;
  }>
) => {
  if (!composition) return null;
  const upTo =
    campaignUpTo &&
    composition.campaign !== null &&
    composition.campaign.source !== "planned";
  const format = (part: RatePart, withUpTo: boolean) => {
    const value = formatRewardRatePercent(part.rate, language);
    return withUpTo ? t("details.apy_composition.up_to", { value }) : value;
  };
  const campaignValue =
    campaign?.value ??
    (composition.campaign ? format(composition.campaign, upTo) : null);
  const rows = [
    {
      id: "native",
      label: formatRatePartLabel("native", composition.native.rateType, t),
      value: format(composition.native, false),
    },
    composition.protocolIncentive && {
      id: "protocol-incentive",
      label: formatRatePartLabel(
        "protocol_incentive",
        composition.protocolIncentive.rateType,
        t
      ),
      value: format(composition.protocolIncentive, false),
    },
    campaignValue !== null && {
      id: "campaign",
      label: formatRatePartLabel(
        "campaign",
        composition.campaign?.rateType ?? campaign?.rateType,
        t
      ),
      value: campaignValue,
    },
  ].filter((row): row is Row => Predicate.isObjectOrArray(row));
  if (rows.length < 2) return null;
  const rowTestId = (id: string) =>
    testId === undefined ? undefined : `${testId}__${id}`;
  return Stack(h, { gap: 8 })
    .attr("data-testid", testId)
    .children(
      title !== undefined && Text(h, { tone: "muted" }).children(title),
      DetailList(h).children(
        ...rows.map((row) =>
          DetailRow(h, {
            label: row.label,
            value: row.value,
            testId: rowTestId(row.id),
          }).key(row.id)
        ),
        DetailRow(h, {
          label:
            campaign?.totalLabel ??
            formatRatePartLabel("total", composition.total.rateType, t),
          value: format(composition.total, upTo),
          testId: rowTestId("total"),
        }).key("total")
      )
    );
};
