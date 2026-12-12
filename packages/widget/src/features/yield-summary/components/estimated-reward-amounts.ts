import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { unavailableFigure } from "../../../shared/lib/number-format.ts";
import { Stack, Text } from "../../../ui/index.ts";

/** An estimated reward in the reward token and, when priced, in USD. */
type RewardFigure = Readonly<{ token: string; usd: string | null }>;

/**
 * The token figure, then its USD value after a separator: an estimate of
 * what the amount earns, in `success`, or a muted "—" while unknown.
 */
const rewardValue = <M>(h: Html.H<M>, figure: RewardFigure | null) =>
  Stack(h, { direction: "row", align: "center", gap: 4 }).children(
    Text(h, { numeric: true, tone: figure ? "success" : "muted" }).children(
      figure?.token ?? unavailableFigure
    ),
    figure?.usd != null &&
      Text(h, { tone: "muted", numeric: true }).children(`· ${figure.usd}`)
  );

/**
 * The estimated yearly and monthly rewards. Before an amount is entered each
 * row says "—", so the rows hold their place as the amount changes. Zerion
 * words the yearly row as rewards.
 */
export const EstimatedRewardAmounts = <M>(
  h: Html.H<M>,
  {
    figures,
    rewardsWording,
    translator: { t },
  }: Readonly<{
    figures: Readonly<{ yearly: RewardFigure; monthly: RewardFigure }> | null;
    rewardsWording: boolean;
    translator: Translator;
  }>
) =>
  Stack(h, { gap: 8 }).children(
    Text(h, { variant: "caption", tone: "muted" }).children(
      t("details.rewards.on_amount")
    ),
    Stack(h, { direction: "row", align: "center", justify: "between", gap: 8 })
      .attr("data-testid", "estimated-reward__yearly")
      .children(
        Text(h, { tone: "muted" }).children(
          t(rewardsWording ? "details.rewards.yearly" : "shared.yearly")
        ),
        rewardValue(h, figures?.yearly ?? null)
      ),
    Stack(h, { direction: "row", align: "center", justify: "between", gap: 8 })
      .attr("data-testid", "estimated-reward__monthly")
      .children(
        Text(h, { tone: "muted" }).children(t("shared.monthly")),
        rewardValue(h, figures?.monthly ?? null)
      )
  );
