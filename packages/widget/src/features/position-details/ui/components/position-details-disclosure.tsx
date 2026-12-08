import { useTranslation } from "react-i18next";

import { formatTokenAmount } from "../../../../shared/lib/number-format";
import { useWidgetPresentation } from "../../../../shared/react/widget-presentation";
import {
  Button,
  DetailList,
  DetailRow,
  Disclosure,
  Stack,
  Text,
} from "../../../../ui/index";
import { RewardRateBreakdown } from "../../../yield-summary/views";
import { usePositionDetails } from "../use-position-details";
import { usePositionOverview } from "../use-position-overview";

/**
 * Everything about the position itself the summary card does not show,
 * under one "Details" card, open at first: the balance breakdown (without a
 * lone balance the summary already shows), its Shares and rewards, and the
 * reward rate's composition. Nothing when it has none of these. The
 * validators sit in their own section before it; the yield's facts follow
 * in `PositionYieldFacts`.
 */
export const PositionDetailsDisclosure = () => {
  const { t } = useTranslation();
  const { locale } = useWidgetPresentation();
  const positionDetails = usePositionDetails();
  const overview = usePositionOverview();
  const { positionRate } = positionDetails;
  const personalized = positionRate?.personalized ?? false;

  if (positionDetails.page._tag === "Loading" || !overview) return null;

  const conversions = [...(positionDetails.shareToAmountConversions ?? [])];
  const hasRows =
    overview.breakdownRows.length > 0 || overview.detailRows.length > 0;
  // The rate's composition shows only for earning funds with one to split.
  const composition = overview.hasEarningBalances
    ? (positionRate?.composition ?? null)
    : null;

  if (
    !hasRows &&
    !positionDetails.hasHiddenBalances &&
    !positionDetails.hasRevealedBalances &&
    conversions.length === 0 &&
    composition === null
  ) {
    return null;
  }

  return (
    <Disclosure
      title={t("position_details.details")}
      testId="position-details-disclosure"
      defaultOpen
      framed
    >
      <Stack gap={16}>
        {hasRows ? (
          <DetailList>
            {overview.breakdownRows.map((row) => (
              <DetailRow
                key={row.id}
                label={row.label}
                value={row.value}
                tone={row.tone}
                {...(row.subValue ? { caption: row.subValue } : {})}
              />
            ))}
            {overview.detailRows.map((row) => (
              <DetailRow key={row.id} label={row.label} value={row.value} />
            ))}
          </DetailList>
        ) : null}

        {positionDetails.hasHiddenBalances ? (
          <Stack gap={4}>
            <Button
              size="sm"
              loading={positionDetails.revealing}
              onClick={positionDetails.onRevealBalances}
            >
              {t("shared.confidential.reveal")}
            </Button>
            {positionDetails.revealFailed ? (
              <Text tone="danger">
                {t("shared.confidential.reveal_failed")}
              </Text>
            ) : null}
          </Stack>
        ) : null}
        {positionDetails.hasRevealedBalances ? (
          <Button size="sm" onClick={positionDetails.onHideBalances}>
            {t("shared.confidential.hide")}
          </Button>
        ) : null}

        {conversions.length > 0 ? (
          <Stack gap={4}>
            {conversions.map(([tokenKey, conversion]) => (
              <Text tone="muted" numeric key={tokenKey}>
                {`1 ${conversion.symbol} = ${formatTokenAmount(conversion.rate, locale, "nearest")} ${conversion.shareSymbol}`}
              </Text>
            ))}
          </Stack>
        ) : null}

        {composition ? (
          <RewardRateBreakdown
            composition={composition}
            campaignUpTo={!personalized}
            title={t("details.apy_composition.title")}
            testId={
              personalized
                ? "personalized-reward-rate-breakdown"
                : "reward-rate-breakdown"
            }
          />
        ) : null}
      </Stack>
    </Disclosure>
  );
};
