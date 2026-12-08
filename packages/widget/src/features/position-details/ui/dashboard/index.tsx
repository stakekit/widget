import { useTranslation } from "react-i18next";
import { Outlet } from "react-router";

import { widgetRoutes } from "../../../../services/navigation/widget-routes";
import { SplitView, Stack } from "../../../../ui/index";
import { useWidgetRoutePrefixMatch } from "../../../navigation/index";
import { WidgetNavigate } from "../../../navigation/views";
import { PositionPageHeader } from "../../../portfolio/views";
import { AnimationPage } from "../../../widget-shell/views";
import { resolvePositionDetailsPageLayout } from "../../model/hub";
import { PositionCampaignRewards } from "../components/position-campaign-rewards";
import { PositionDetailsDisclosure } from "../components/position-details-disclosure";
import { PositionDetailsLoadFailed } from "../components/position-details-load-failed";
import { PositionHeader } from "../components/position-header";
import { PositionSummaryCard } from "../components/position-summary-card";
import { PositionValidators } from "../components/position-validators";
import { PositionYieldFacts } from "../components/position-yield-facts";
import { usePositionDetails } from "../use-position-details";
import { PositionDetailsPane } from "./components/position-details-layout";

/**
 * A position's own page, laid out as the Earn tab is: its actions on the
 * left, and on the right the position as cards: its summary, its
 * validators, its Campaign rewards, its Details and the yield's facts. A
 * flow started from an action runs its Review, Steps and
 * Complete in the left column while the right keeps the position. The trail
 * back to the positions list always leads the page.
 */
const PositionDetailsPageComponent = () => {
  const { t } = useTranslation();
  const positionDetails = usePositionDetails();
  const enterFlow = useWidgetRoutePrefixMatch(widgetRoutes.positionStake);
  const exitFlow = useWidgetRoutePrefixMatch(widgetRoutes.positionUnstake);
  const pendingActionFlow = useWidgetRoutePrefixMatch(
    widgetRoutes.positionPendingAction
  );
  const flowActive =
    enterFlow !== null || exitFlow !== null || pendingActionFlow !== null;
  const layout = resolvePositionDetailsPageLayout({
    flowActive,
    page: positionDetails.page,
  });

  if (layout === "PositionLost") {
    return <WidgetNavigate replace to={widgetRoutes.positions.build()} />;
  }

  const shouldShowActions = layout === "Actions";
  // Off a flow the header names the position, so the trail stops at its root.
  // Off a flow, back returns to the positions list however the page was
  // reached; in a flow, it steps back through it to the position.
  const head = (
    <>
      <PositionPageHeader
        back={flowActive ? "History" : "PositionsList"}
        title={
          flowActive
            ? (positionDetails.integrationData?.metadata.name ?? null)
            : null
        }
      />
      {flowActive ? null : <PositionHeader />}
    </>
  );

  return (
    <AnimationPage>
      <SplitView
        secondaryLabel={t("split_view.details")}
        primary={
          shouldShowActions ? (
            <PositionDetailsPane>
              {head}

              <Stack grow gap={32} justify="between">
                <Outlet />
              </Stack>
            </PositionDetailsPane>
          ) : null
        }
        secondary={
          <PositionDetailsPane>
            {shouldShowActions ? null : head}

            {positionDetails.page._tag === "Failed" ? (
              <PositionDetailsLoadFailed onRetry={positionDetails.onRetry} />
            ) : (
              <>
                <PositionSummaryCard />
                <PositionValidators />
                <PositionCampaignRewards />
                <PositionDetailsDisclosure />
                <PositionYieldFacts />
              </>
            )}
          </PositionDetailsPane>
        }
      />
    </AnimationPage>
  );
};

export const PositionDetailsPage = () => <PositionDetailsPageComponent />;
